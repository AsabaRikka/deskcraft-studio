import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { loadState, saveState, makeId } from './store.mjs';

const execFileAsync = promisify(execFile);

const IGNORED_NAMES = new Set([
  'desktop.ini',
  'thumbs.db',
  '.ds_store',
  '$recycle.bin',
  'ntuser.dat',
]);

export const CATEGORY_MAP = {
  documents: {
    label: '文档与资料',
    folderName: '01_文档资料',
    exts: new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.md', '.rtf', '.csv', '.epub', '.wps', '.pages', '.numbers', '.key', '.odt']),
  },
  images: {
    label: '图片与设计',
    folderName: '02_图片设计',
    exts: new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp', '.ico', '.tif', '.tiff', '.psd', '.ai', '.fig', '.sketch', '.xd', '.raw', '.heic', '.avif']),
  },
  media: {
    label: '影音与素材',
    folderName: '03_影音媒体',
    exts: new Set(['.mp4', '.mov', '.mkv', '.avi', '.webm', '.flv', '.wmv', '.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a', '.aep', '.prproj', '.blend']),
  },
  archives: {
    label: '压缩与安装包',
    folderName: '04_压缩与安装包',
    exts: new Set(['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz', '.exe', '.msi', '.msix', '.dmg', '.iso', '.apk', '.cab', '.deb']),
  },
  code: {
    label: '代码与配置',
    folderName: '05_代码工程',
    exts: new Set(['.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.go', '.rs', '.c', '.cpp', '.h', '.cs', '.php', '.rb', '.html', '.css', '.scss', '.json', '.yaml', '.yml', '.toml', '.xml', '.sql', '.sh', '.ps1', '.bat', '.cmd', '.vue', '.svelte', '.env']),
  },
  shortcuts: {
    label: '快捷方式',
    folderName: '06_快捷方式',
    exts: new Set(['.lnk', '.url', '.appref-ms']),
  },
};

const TEXT_PREVIEW_EXTS = new Set([
  '.txt', '.md', '.json', '.js', '.jsx', '.ts', '.tsx', '.css', '.scss', '.html',
  '.xml', '.yml', '.yaml', '.toml', '.py', '.go', '.rs', '.java', '.c', '.cpp',
  '.h', '.cs', '.sql', '.csv', '.log', '.ini', '.conf', '.sh', '.ps1', '.bat', '.env',
]);

const IMAGE_PREVIEW_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp', '.ico', '.avif']);

let resolvedKnownPaths = null;

async function runPowerShell(script) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', encoded],
    { maxBuffer: 1024 * 1024 * 8, timeout: 60000 }
  );
  return stdout.trim();
}

export async function getKnownWindowsPaths() {
  if (resolvedKnownPaths) return resolvedKnownPaths;
  const home = os.homedir();
  const fallback = {
    desktop: path.join(home, 'Desktop'),
    downloads: path.join(home, 'Downloads'),
    documents: path.join(home, 'Documents'),
    pictures: path.join(home, 'Pictures'),
  };

  try {
    const out = await runPowerShell(`
      $obj = @{
        desktop = [Environment]::GetFolderPath('Desktop')
        documents = [Environment]::GetFolderPath('MyDocuments')
        pictures = [Environment]::GetFolderPath('MyPictures')
        downloads = (Join-Path $env:USERPROFILE 'Downloads')
      }
      $obj | ConvertTo-Json -Compress
    `);
    const parsed = JSON.parse(out);
    resolvedKnownPaths = {
      desktop: parsed.desktop && existsSync(parsed.desktop) ? parsed.desktop : fallback.desktop,
      downloads: parsed.downloads && existsSync(parsed.downloads) ? parsed.downloads : fallback.downloads,
      documents: parsed.documents && existsSync(parsed.documents) ? parsed.documents : fallback.documents,
      pictures: parsed.pictures && existsSync(parsed.pictures) ? parsed.pictures : fallback.pictures,
    };
  } catch {
    resolvedKnownPaths = fallback;
  }
  return resolvedKnownPaths;
}

export function classifyFile(name, isDirectory) {
  if (isDirectory) return 'folders';
  const ext = path.extname(name).toLowerCase();
  for (const [key, cfg] of Object.entries(CATEGORY_MAP)) {
    if (cfg.exts.has(ext)) return key;
  }
  return 'others';
}

export async function getAllowedRoots() {
  const known = await getKnownWindowsPaths();
  const state = await loadState();
  const roots = [known.desktop, known.downloads, known.documents, known.pictures];
  for (const f of state.folders) {
    if (f.path) roots.push(f.path);
  }
  return roots.map((r) => path.resolve(r).toLowerCase());
}

export async function isPathAllowed(targetPath) {
  if (!targetPath) return false;
  const resolved = path.resolve(targetPath).toLowerCase();
  const roots = await getAllowedRoots();
  return roots.some((root) => resolved === root || resolved.startsWith(root + path.sep));
}

export async function scanWorkspace(workspaceId, targetDir) {
  const resolvedDir = path.resolve(targetDir);
  const statDir = await fs.stat(resolvedDir);
  if (!statDir.isDirectory()) {
    throw new Error('目标路径不是有效文件夹');
  }

  const state = await loadState();
  const shelfConfig = state.customShelves[workspaceId] || { shelves: [], assignments: {} };
  const entries = await fs.readdir(resolvedDir, { withFileTypes: true });
  const now = Date.now();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  const items = [];
  for (const entry of entries) {
    const lower = entry.name.toLowerCase();
    if (IGNORED_NAMES.has(lower) || entry.name.startsWith('~$')) continue;

    const fullPath = path.join(resolvedDir, entry.name);
    let stats;
    try {
      stats = await fs.stat(fullPath);
    } catch {
      continue;
    }

    const isDirectory = entry.isDirectory();
    const ext = isDirectory ? '' : path.extname(entry.name).toLowerCase();
    const category = classifyFile(entry.name, isDirectory);

    let childCount = 0;
    let folderSize = 0;
    if (isDirectory) {
      try {
        const sub = await fs.readdir(fullPath, { withFileTypes: true });
        childCount = sub.length;
        // Fast shallow size sample for visual treemap
        const sample = sub.slice(0, 40);
        for (const s of sample) {
          if (!s.isDirectory()) {
            try {
              const ss = await fs.stat(path.join(fullPath, s.name));
              folderSize += ss.size;
            } catch {
              // ignore unreadable
            }
          }
        }
      } catch {
        childCount = 0;
      }
    }

    const size = isDirectory ? folderSize : stats.size;
    const mtimeMs = stats.mtimeMs;
    const isStale = now - mtimeMs > thirtyDaysMs;
    const customShelfId = shelfConfig.assignments?.[entry.name] || null;

    items.push({
      id: `${workspaceId}::${entry.name}`,
      name: entry.name,
      path: fullPath,
      ext,
      isDirectory,
      category,
      shelfId: customShelfId || category,
      size,
      childCount,
      mtimeMs,
      birthtimeMs: stats.birthtimeMs,
      isStale,
      canPreviewImage: !isDirectory && IMAGE_PREVIEW_EXTS.has(ext) && size < 20 * 1024 * 1024,
      canPreviewText: !isDirectory && TEXT_PREVIEW_EXTS.has(ext) && size < 512 * 1024,
    });
  }

  // Compute stats & cleanliness score
  const totalFiles = items.filter((i) => !i.isDirectory).length;
  const totalFolders = items.filter((i) => i.isDirectory).length;
  const totalSize = items.reduce((acc, i) => acc + i.size, 0);
  const staleCount = items.filter((i) => !i.isDirectory && i.isStale).length;
  const installerCount = items.filter((i) => i.category === 'archives').length;
  const categoryBreakdown = {};
  for (const item of items) {
    if (!categoryBreakdown[item.category]) {
      categoryBreakdown[item.category] = { count: 0, size: 0 };
    }
    categoryBreakdown[item.category].count += 1;
    categoryBreakdown[item.category].size += item.size;
  }

  // Cleanliness score heuristic (0-100)
  const loosePenalty = Math.min(48, Math.max(0, totalFiles - 6) * 2.2);
  const stalePenalty = Math.min(24, staleCount * 2.5);
  const installerPenalty = Math.min(18, installerCount * 4.5);
  const cleanlinessScore = Math.max(12, Math.round(100 - loosePenalty - stalePenalty - installerPenalty));

  const workspaceHistory = state.history
    .filter((h) => path.resolve(h.workspacePath).toLowerCase() === resolvedDir.toLowerCase())
    .slice(0, 12);

  return {
    workspaceId,
    path: resolvedDir,
    scannedAt: Date.now(),
    items,
    customShelves: shelfConfig.shelves || [],
    stats: {
      totalItems: items.length,
      totalFiles,
      totalFolders,
      totalSize,
      staleCount,
      installerCount,
      cleanlinessScore,
      categoryBreakdown,
    },
    history: workspaceHistory,
  };
}

export async function readTextPreview(targetPath) {
  const allowed = await isPathAllowed(targetPath);
  if (!allowed) throw new Error('无权访问该路径');
  const fd = await fs.open(targetPath, 'r');
  try {
    const buf = Buffer.alloc(32768);
    const { bytesRead } = await fd.read(buf, 0, 32768, 0);
    return {
      content: buf.subarray(0, bytesRead).toString('utf8'),
      truncated: bytesRead === 32768,
    };
  } finally {
    await fd.close();
  }
}

export async function pickNativeFolder(title = '选择要可视化整理的文件夹') {
  const safeTitle = title.replace(/'/g, "''");
  const out = await runPowerShell(`
    Add-Type -AssemblyName System.Windows.Forms
    $owner = New-Object System.Windows.Forms.Form
    $owner.TopMost = $true
    $owner.StartPosition = 'CenterScreen'
    $owner.ShowInTaskbar = $false
    $owner.WindowState = 'Minimized'
    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $dialog.Description = '${safeTitle}'
    $dialog.UseDescriptionForTitle = $true
    $dialog.ShowNewFolderButton = $true
    $result = $dialog.ShowDialog($owner)
    $owner.Dispose()
    if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
      Write-Output $dialog.SelectedPath
    }
  `);
  return out || null;
}

export async function pickNativeExecutable() {
  const out = await runPowerShell(`
    Add-Type -AssemblyName System.Windows.Forms
    $owner = New-Object System.Windows.Forms.Form
    $owner.TopMost = $true
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Title = '选择本地软件可执行文件或快捷方式'
    $dialog.Filter = '应用程序 (*.exe;*.lnk;*.bat;*.cmd)|*.exe;*.lnk;*.bat;*.cmd|所有文件 (*.*)|*.*'
    $result = $dialog.ShowDialog($owner)
    $owner.Dispose()
    if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
      Write-Output $dialog.FileName
    }
  `);
  return out || null;
}

export function openInSystem(targetPath) {
  if (!existsSync(targetPath)) {
    throw new Error('目标文件或目录不存在');
  }
  const child = spawn('cmd.exe', ['/c', 'start', '""', targetPath], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
}

export function revealInExplorer(targetPath) {
  if (!existsSync(targetPath)) {
    throw new Error('目标路径不存在');
  }
  const child = spawn('explorer.exe', [`/select,${path.resolve(targetPath)}`], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}

async function resolveCollisionFreeDest(destPath) {
  if (!existsSync(destPath)) return destPath;
  const dir = path.dirname(destPath);
  const ext = path.extname(destPath);
  const base = path.basename(destPath, ext);
  let i = 1;
  while (i < 999) {
    const candidate = path.join(dir, `${base} (${i})${ext}`);
    if (!existsSync(candidate)) return candidate;
    i += 1;
  }
  return path.join(dir, `${base}_${Date.now()}${ext}`);
}

export async function previewOrganizePlan(workspaceId, dirPath, strategy = 'by-type') {
  const scan = await scanWorkspace(workspaceId, dirPath);
  const state = await loadState();
  const customShelfList = state.customShelves[workspaceId]?.shelves || [];
  const customShelfMap = Object.fromEntries(customShelfList.map((s) => [s.id, s.name]));

  const looseFiles = scan.items.filter((i) => !i.isDirectory);
  const groupMap = new Map();

  for (const file of looseFiles) {
    let targetFolder = null;
    let groupReason = '';

    if (strategy === 'by-type') {
      if (file.category === 'shortcuts') continue; // Keep desktop shortcuts untouched by default unless custom
      const cfg = CATEGORY_MAP[file.category];
      targetFolder = cfg ? cfg.folderName : '07_其他文件';
      groupReason = cfg ? cfg.label : '其他文件';
    } else if (strategy === 'by-type-all') {
      const cfg = CATEGORY_MAP[file.category];
      targetFolder = cfg ? cfg.folderName : '07_其他文件';
      groupReason = cfg ? cfg.label : '其他文件';
    } else if (strategy === 'by-month') {
      const d = new Date(file.mtimeMs);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      targetFolder = `按月归档_${ym}`;
      groupReason = `${d.getFullYear()}年${d.getMonth() + 1}月修改`;
    } else if (strategy === 'clean-clutter') {
      if (file.category === 'archives' || file.isStale) {
        targetFolder = file.category === 'archives' ? '待清理_安装包与压缩包' : '待清理_30天未改动';
        groupReason = file.category === 'archives' ? '安装包 / 压缩包' : '超过 30 天未访问';
      } else {
        continue;
      }
    } else if (strategy === 'sync-shelves') {
      const customName = customShelfMap[file.shelfId];
      if (customName) {
        targetFolder = customName;
        groupReason = `自定义收纳盒 · ${customName}`;
      } else if (CATEGORY_MAP[file.shelfId]) {
        targetFolder = CATEGORY_MAP[file.shelfId].folderName;
        groupReason = CATEGORY_MAP[file.shelfId].label;
      } else {
        targetFolder = '07_其他文件';
        groupReason = '其他文件';
      }
    }

    if (!targetFolder) continue;
    const destDir = path.join(dirPath, targetFolder);
    const destPath = path.join(destDir, file.name);

    if (!groupMap.has(targetFolder)) {
      groupMap.set(targetFolder, {
        targetFolder,
        destDir,
        reason: groupReason,
        files: [],
      });
    }
    groupMap.get(targetFolder).files.push({
      name: file.name,
      from: file.path,
      to: destPath,
      size: file.size,
      ext: file.ext,
      category: file.category,
    });
  }

  const groups = Array.from(groupMap.values()).sort((a, b) => b.files.length - a.files.length);
  const totalMoves = groups.reduce((acc, g) => acc + g.files.length, 0);
  const totalBytes = groups.reduce((acc, g) => acc + g.files.reduce((s, f) => s + f.size, 0), 0);

  return {
    strategy,
    workspacePath: dirPath,
    totalMoves,
    totalBytes,
    groups,
  };
}

export async function executeOrganizePlan(dirPath, moves, label = '智能整理') {
  const allowed = await isPathAllowed(dirPath);
  if (!allowed) throw new Error('目标目录不在允许管理的工作区中');

  const completedMoves = [];
  const createdDirs = new Set();
  const errors = [];

  for (const m of moves) {
    try {
      if (!existsSync(m.from)) {
        errors.push({ file: path.basename(m.from), reason: '源文件不存在' });
        continue;
      }
      const destDir = path.dirname(m.to);
      if (!existsSync(destDir)) {
        await fs.mkdir(destDir, { recursive: true });
        createdDirs.add(destDir);
      }
      const safeDest = await resolveCollisionFreeDest(m.to);
      await fs.rename(m.from, safeDest);
      completedMoves.push({ from: m.from, to: safeDest });
    } catch (err) {
      errors.push({ file: path.basename(m.from), reason: err.message });
    }
  }

  let batch = null;
  if (completedMoves.length > 0) {
    const state = await loadState();
    batch = {
      id: makeId('org'),
      workspacePath: path.resolve(dirPath),
      label,
      createdAt: Date.now(),
      count: completedMoves.length,
      createdDirs: Array.from(createdDirs),
      moves: completedMoves,
    };
    state.history.unshift(batch);
    state.history = state.history.slice(0, 30);
    await saveState(state);
  }

  return {
    batch,
    movedCount: completedMoves.length,
    errors,
  };
}

export async function undoOrganizeBatch(batchId) {
  const state = await loadState();
  const idx = state.history.findIndex((h) => h.id === batchId);
  if (idx === -1) throw new Error('未找到对应的整理记录');

  const batch = state.history[idx];
  let restoredCount = 0;
  const errors = [];

  for (let i = batch.moves.length - 1; i >= 0; i -= 1) {
    const m = batch.moves[i];
    try {
      if (!existsSync(m.to)) continue;
      const safeOriginal = await resolveCollisionFreeDest(m.from);
      await fs.mkdir(path.dirname(safeOriginal), { recursive: true });
      await fs.rename(m.to, safeOriginal);
      restoredCount += 1;
    } catch (err) {
      errors.push({ file: path.basename(m.to), reason: err.message });
    }
  }

  // Clean up empty folders that were created during that batch
  for (const dir of batch.createdDirs || []) {
    try {
      const remaining = await fs.readdir(dir);
      if (remaining.length === 0) {
        await fs.rmdir(dir);
      }
    } catch {
      // ignore non-empty or missing
    }
  }

  state.history.splice(idx, 1);
  await saveState(state);

  return { restoredCount, errors };
}

export async function moveSingleItem(fromPath, toDir) {
  const allowedFrom = await isPathAllowed(fromPath);
  const allowedTo = await isPathAllowed(toDir);
  if (!allowedFrom || !allowedTo) throw new Error('无权移动工作区以外的文件');

  await fs.mkdir(toDir, { recursive: true });
  const dest = await resolveCollisionFreeDest(path.join(toDir, path.basename(fromPath)));
  await fs.rename(fromPath, dest);

  const state = await loadState();
  const batch = {
    id: makeId('mov'),
    workspacePath: path.dirname(fromPath),
    label: `移动 ${path.basename(fromPath)}`,
    createdAt: Date.now(),
    count: 1,
    createdDirs: [],
    moves: [{ from: fromPath, to: dest }],
  };
  state.history.unshift(batch);
  state.history = state.history.slice(0, 30);
  await saveState(state);

  return { batch, dest };
}

export async function createSubFolder(parentDir, name) {
  const allowed = await isPathAllowed(parentDir);
  if (!allowed) throw new Error('无权在此目录创建文件夹');
  const cleanName = name.replace(/[<>:"/\\|?*]/g, '').trim();
  if (!cleanName) throw new Error('文件夹名称不能为空');
  const fullPath = path.join(parentDir, cleanName);
  await fs.mkdir(fullPath, { recursive: true });
  return { path: fullPath, name: cleanName };
}

export async function renameFileItem(itemPath, newName) {
  const allowed = await isPathAllowed(itemPath);
  if (!allowed) throw new Error('无权修改该路径');
  const cleanName = newName.replace(/[<>:"/\\|?*]/g, '').trim();
  if (!cleanName) throw new Error('新名称不能为空');
  const nextPath = path.join(path.dirname(itemPath), cleanName);
  if (existsSync(nextPath)) throw new Error('目标名称已存在');
  await fs.rename(itemPath, nextPath);
  return { path: nextPath, name: cleanName };
}
