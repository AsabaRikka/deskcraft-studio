import fs from 'node:fs/promises';
import { existsSync, createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const IGNORED_NAMES = new Set(['desktop.ini', 'thumbs.db', '.ds_store', '$recycle.bin', 'ntuser.dat']);
const SEARCH_SKIP_DIRS = new Set([
  'node_modules', '.git', '.svn', 'dist', 'build', '.next', '.venv', 'venv',
  '__pycache__', '$recycle.bin', 'system volume information', 'windows', 'programdata',
]);

const CATEGORY_MAP = {
  documents: { exts: new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.md', '.rtf', '.csv', '.epub', '.wps', '.odt']) },
  images: { exts: new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp', '.ico', '.tif', '.tiff', '.psd', '.ai', '.fig', '.sketch', '.raw', '.heic', '.avif']) },
  media: { exts: new Set(['.mp4', '.mov', '.mkv', '.avi', '.webm', '.flv', '.wmv', '.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a', '.aep', '.prproj', '.blend', '.c4d']) },
  archives: { exts: new Set(['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz', '.exe', '.msi', '.msix', '.dmg', '.iso', '.apk']) },
  code: { exts: new Set(['.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.go', '.rs', '.c', '.cpp', '.h', '.cs', '.php', '.rb', '.html', '.css', '.scss', '.json', '.yaml', '.yml', '.toml', '.xml', '.sql', '.sh', '.ps1', '.bat', '.cmd', '.vue', '.svelte', '.env']) },
  shortcuts: { exts: new Set(['.lnk', '.url', '.appref-ms']) },
};

const TEXT_EXTS = new Set([
  '.txt', '.md', '.markdown', '.json', '.js', '.jsx', '.ts', '.tsx', '.css', '.scss', '.html',
  '.xml', '.yml', '.yaml', '.toml', '.py', '.go', '.rs', '.java', '.c', '.cpp', '.h', '.cs',
  '.sql', '.csv', '.log', '.ini', '.conf', '.sh', '.ps1', '.bat', '.env', '.srt', '.vtt',
]);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp', '.ico', '.avif']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogg']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg']);
const PDF_EXTS = new Set(['.pdf']);
const DESIGN_PROJECT_EXTS = new Set(['.aep', '.prproj', '.psd', '.ai', '.fig', '.sketch', '.blend', '.c4d']);

const MIME_BY_EXT = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
  '.aac': 'audio/aac', '.flac': 'audio/flac', '.pdf': 'application/pdf',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml', '.bmp': 'image/bmp', '.ico': 'image/x-icon', '.avif': 'image/avif',
};

export function runPowerShell(script, timeout = 15000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { maxBuffer: 1024 * 1024 * 4, timeout }
  );
}

let cachedSystemInfo = null;
export async function getSystemPathsAndDrives() {
  if (cachedSystemInfo) return cachedSystemInfo;
  const home = os.homedir();
  const fallback = {
    desktop: path.join(home, 'Desktop'),
    downloads: path.join(home, 'Downloads'),
    documents: path.join(home, 'Documents'),
    pictures: path.join(home, 'Pictures'),
    drives: ['C:\\'],
  };
  try {
    const { stdout } = await runPowerShell(`
      $drives = @([System.IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -eq 'Fixed' -and $_.IsReady } | ForEach-Object { $_.Name })
      @{
        desktop = [Environment]::GetFolderPath('Desktop')
        documents = [Environment]::GetFolderPath('MyDocuments')
        pictures = [Environment]::GetFolderPath('MyPictures')
        downloads = (Join-Path $env:USERPROFILE 'Downloads')
        drives = $drives
      } | ConvertTo-Json -Compress
    `);
    const parsed = JSON.parse(stdout.trim());
    cachedSystemInfo = {
      desktop: parsed.desktop && existsSync(parsed.desktop) ? parsed.desktop : fallback.desktop,
      downloads: parsed.downloads && existsSync(parsed.downloads) ? parsed.downloads : fallback.downloads,
      documents: parsed.documents && existsSync(parsed.documents) ? parsed.documents : fallback.documents,
      pictures: parsed.pictures && existsSync(parsed.pictures) ? parsed.pictures : fallback.pictures,
      drives: Array.isArray(parsed.drives) && parsed.drives.length > 0 ? parsed.drives : fallback.drives,
    };
  } catch {
    cachedSystemInfo = fallback;
  }
  return cachedSystemInfo;
}

export function getNetworkAddresses() {
  const ifaces = os.networkInterfaces();
  const tailscale = [];
  const lan = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address) || /tailscale/i.test(name)) {
        tailscale.push({ iface: name, ip: a.address });
      } else {
        lan.push({ iface: name, ip: a.address });
      }
    }
  }
  return { hostname: os.hostname(), tailscale, lan };
}

export async function getAutoStartStatus() {
  try {
    const { stdout } = await runPowerShell(`
      $v = (Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'DeskCraftRemoteAgent' -ErrorAction SilentlyContinue).DeskCraftRemoteAgent
      if ($v) { Write-Output 'ON' } else { Write-Output 'OFF' }
    `);
    return stdout.trim() === 'ON';
  } catch {
    return false;
  }
}

export async function setAutoStart(agentDir, enabled) {
  const vbsPath = path.join(agentDir, '静默启动（无黑框）.vbs');
  const cmdVal = `wscript.exe "${vbsPath}"`;
  const escCmd = cmdVal.replace(/'/g, "''");
  if (enabled) {
    await runPowerShell(`
      Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'DeskCraftRemoteAgent' -Value '${escCmd}'
    `);
  } else {
    await runPowerShell(`
      Remove-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'DeskCraftRemoteAgent' -ErrorAction SilentlyContinue
    `);
  }
  return getAutoStartStatus();
}

export function isLocalhostRequest(req) {
  const ip = String(req.socket?.remoteAddress || '');
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

export function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 10 * 1024 * 1024) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      if (!data.trim()) return resolve({});
      try { resolve(JSON.parse(data)); } catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

export function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Agent-Token',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  });
  res.end(JSON.stringify(payload));
}

function classifyFile(name, isDirectory) {
  if (isDirectory) return 'folders';
  const ext = path.extname(name).toLowerCase();
  for (const [k, v] of Object.entries(CATEGORY_MAP)) {
    if (v.exts.has(ext)) return k;
  }
  return 'others';
}

function inferSmartTopic(name, isDirectory, ext, innerSummary = null) {
  const lower = name.toLowerCase();
  if (!isDirectory) {
    if (DESIGN_PROJECT_EXTS.has(ext)) return 'design_ae';
    if (CATEGORY_MAP.shortcuts.exts.has(ext)) return 'shortcuts_tools';
    if (CATEGORY_MAP.code.exts.has(ext)) return 'code_dev';
    if (CATEGORY_MAP.archives.exts.has(ext)) return 'packages_archive';
    if (CATEGORY_MAP.documents.exts.has(ext)) return 'scripts_docs';
    if (CATEGORY_MAP.images.exts.has(ext)) return 'design_ae';
    if (CATEGORY_MAP.media.exts.has(ext)) return 'video_assets';
  }
  if (/(ae|after\s*effects|pr工程|工程文件|工程|特效|模板|九图|海报|封面|设计|视觉|ui|fig|psd|blender|3d|建模|插画|立绘|图片)/i.test(lower)) return 'design_ae';
  if (/(文案|脚本|口播|文档|笔记|大纲|剧本|分镜|方案|报告|合同|资料|文章|小说|汇总|清单|ppt|word|pdf|doc)/i.test(lower)) return 'scripts_docs';
  if (/(爆量|买量|素材|视频|剪辑|成片|录屏|抖音|快手|小红书|投放|音频|配音|音乐|bgm|video|movie|clip|media)/i.test(lower)) return 'video_assets';
  if (/(code|project|repo|src|dev|github|git|web|app|api|mcp|skill|plugin|script|python|node|前端|后端|代码|程序|开发|工具)/i.test(lower)) return 'code_dev';
  if (/(download|下载|安装|setup|installer|软件|压缩|归档|备份|backup|archive|待清理|临时|temp|zip|rar)/i.test(lower)) return 'packages_archive';
  if (isDirectory && innerSummary) {
    if (innerSummary.hasDesignProject) return 'design_ae';
    if (innerSummary.hasCodeProject) return 'code_dev';
    const dominant = Object.entries(innerSummary.counts).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])[0];
    if (dominant) {
      if (dominant[0] === 'documents') return 'scripts_docs';
      if (dominant[0] === 'images') return 'design_ae';
      if (dominant[0] === 'media') return 'video_assets';
      if (dominant[0] === 'code') return 'code_dev';
      if (dominant[0] === 'archives') return 'packages_archive';
    }
  }
  return 'general';
}

function buildFolderSummaryHint(childCount, innerSummary) {
  if (childCount === 0) return '空文件夹';
  if (!innerSummary) return `${childCount} 项`;
  const parts = [];
  if (innerSummary.hasDesignProject) parts.push('含 AE/设计工程');
  if (innerSummary.hasCodeProject) parts.push('代码工程');
  const labels = { documents: '文档', images: '图片', media: '音视频', code: '代码', archives: '压缩/安装包', folders: '子目录' };
  const top = Object.entries(innerSummary.counts).filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]).slice(0, 2);
  for (const [k, c] of top) {
    if (labels[k]) parts.push(`${c} ${labels[k]}`);
  }
  return parts.length > 0 ? parts.slice(0, 2).join(' · ') : `${childCount} 项`;
}

function buildFileFlags(isDirectory, ext, size) {
  return {
    canPreviewImage: !isDirectory && IMAGE_EXTS.has(ext) && size < 25 * 1024 * 1024,
    canPreviewText: !isDirectory && TEXT_EXTS.has(ext) && size < 2 * 1024 * 1024,
    canPreviewVideo: !isDirectory && VIDEO_EXTS.has(ext),
    canPreviewAudio: !isDirectory && AUDIO_EXTS.has(ext),
    canPreviewPdf: !isDirectory && PDF_EXTS.has(ext),
  };
}

export function createAgentFs({ getConfig }) {
  function isPathAllowed(targetPath) {
    if (!targetPath) return false;
    const cfg = getConfig();
    const resolved = path.resolve(targetPath);
    if (cfg.allowAllDrives) return true;
    if (!cfg.allowedRoots || cfg.allowedRoots.length === 0) return false;
    const lower = resolved.toLowerCase();
    return cfg.allowedRoots.some((root) => {
      const r = path.resolve(root).toLowerCase();
      return lower === r || lower.startsWith(r + path.sep);
    });
  }

  async function scanDirectory(rootDir, subPath = '') {
    const resolvedRoot = path.resolve(rootDir);
    const cleanSub = String(subPath || '').replace(/^[/\\]+/, '');
    const resolvedDir = cleanSub ? path.resolve(resolvedRoot, cleanSub) : resolvedRoot;
    if (!isPathAllowed(resolvedDir)) throw new Error('该目录不在远程节点允许访问的范围内');

    const stDir = await fs.stat(resolvedDir);
    if (!stDir.isDirectory()) throw new Error('目标路径不是有效目录');

    const entries = await fs.readdir(resolvedDir, { withFileTypes: true });
    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const items = [];

    for (const entry of entries) {
      const lower = entry.name.toLowerCase();
      if (IGNORED_NAMES.has(lower) || entry.name.startsWith('~$')) continue;
      const fullPath = path.join(resolvedDir, entry.name);
      let stats;
      try { stats = await fs.stat(fullPath); } catch { continue; }

      const isDirectory = entry.isDirectory();
      const ext = isDirectory ? '' : path.extname(entry.name).toLowerCase();
      const category = classifyFile(entry.name, isDirectory);
      let childCount = 0;
      let folderSize = 0;
      let innerSummary = null;

      if (isDirectory) {
        try {
          const sub = await fs.readdir(fullPath, { withFileTypes: true });
          childCount = sub.length;
          const counts = { documents: 0, images: 0, media: 0, code: 0, archives: 0, folders: 0 };
          let hasDesignProject = false;
          let hasCodeProject = false;
          for (const s of sub.slice(0, 40)) {
            if (s.isDirectory()) {
              counts.folders += 1;
              if (s.name === '.git' || s.name === 'src') hasCodeProject = true;
            } else {
              const sExt = path.extname(s.name).toLowerCase();
              if (DESIGN_PROJECT_EXTS.has(sExt)) hasDesignProject = true;
              if (s.name === 'package.json' || s.name === 'pyproject.toml') hasCodeProject = true;
              const sc = classifyFile(s.name, false);
              if (sc in counts) counts[sc] += 1;
              try { folderSize += (await fs.stat(path.join(fullPath, s.name))).size; } catch {}
            }
          }
          innerSummary = { counts, hasDesignProject, hasCodeProject };
        } catch { childCount = 0; }
      }

      const size = isDirectory ? folderSize : stats.size;
      const smartTopic = inferSmartTopic(entry.name, isDirectory, ext, innerSummary);
      const relPath = path.relative(resolvedRoot, fullPath).replace(/\\/g, '/');

      items.push({
        name: entry.name,
        path: fullPath,
        relativePath: relPath,
        ext,
        isDirectory,
        category,
        smartTopic,
        summaryHint: isDirectory ? buildFolderSummaryHint(childCount, innerSummary) : '',
        shelfId: smartTopic,
        size,
        childCount,
        mtimeMs: stats.mtimeMs,
        birthtimeMs: stats.birthtimeMs,
        isStale: now - stats.mtimeMs > thirtyDaysMs,
        ...buildFileFlags(isDirectory, ext, size),
      });
    }

    const relSegments = cleanSub ? cleanSub.split(/[\\/]+/).filter(Boolean) : [];
    const breadcrumbs = [{ label: '', subPath: '' }];
    let acc = '';
    for (const seg of relSegments) {
      acc = acc ? `${acc}/${seg}` : seg;
      breadcrumbs.push({ label: seg, subPath: acc });
    }

    const totalFiles = items.filter((i) => !i.isDirectory).length;
    const totalFolders = items.filter((i) => i.isDirectory).length;
    const totalSize = items.reduce((a, b) => a + b.size, 0);
    const staleCount = items.filter((i) => !i.isDirectory && i.isStale).length;
    const installerCount = items.filter((i) => i.category === 'archives').length;
    const categoryBreakdown = {};
    const topicBreakdown = {};
    for (const it of items) {
      if (!categoryBreakdown[it.category]) categoryBreakdown[it.category] = { count: 0, size: 0 };
      categoryBreakdown[it.category].count += 1;
      categoryBreakdown[it.category].size += it.size;
      if (!topicBreakdown[it.smartTopic]) topicBreakdown[it.smartTopic] = { count: 0, size: 0 };
      topicBreakdown[it.smartTopic].count += 1;
      topicBreakdown[it.smartTopic].size += it.size;
    }

    const loosePenalty = Math.min(48, Math.max(0, totalFiles - 6) * 2.2);
    const stalePenalty = Math.min(24, staleCount * 2.5);
    const installerPenalty = Math.min(18, installerCount * 4.5);
    const cleanlinessScore = Math.max(12, Math.round(100 - loosePenalty - stalePenalty - installerPenalty));

    return {
      rootPath: resolvedRoot,
      path: resolvedDir,
      subPath: relSegments.join('/'),
      breadcrumbs,
      scannedAt: Date.now(),
      items,
      stats: {
        totalItems: items.length,
        totalFiles,
        totalFolders,
        totalSize,
        staleCount,
        installerCount,
        cleanlinessScore,
        categoryBreakdown,
        topicBreakdown,
      },
    };
  }

  async function browseDirectories(targetPath) {
    const cfg = getConfig();
    const info = await getSystemPathsAndDrives();
    if (!targetPath) {
      const roots = cfg.allowAllDrives
        ? info.drives.map((d) => ({ name: `本地磁盘 (${d.replace('\\', '')})`, path: d, isDrive: true }))
        : cfg.allowedRoots.map((r) => ({ name: path.basename(r) || r, path: r, isDrive: false }));
      return {
        currentPath: '',
        parentPath: '',
        presets: [
          { name: `${cfg.nodeName} 的桌面`, path: info.desktop },
          { name: '下载目录', path: info.downloads },
          { name: '我的文档', path: info.documents },
          { name: '图片素材', path: info.pictures },
        ].filter((p) => p.path && existsSync(p.path) && isPathAllowed(p.path)),
        folders: roots,
      };
    }

    const resolved = path.resolve(targetPath);
    if (!isPathAllowed(resolved)) throw new Error('无权访问该目录');
    const entries = await fs.readdir(resolved, { withFileTypes: true });
    const folders = [];
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const lower = e.name.toLowerCase();
      if (IGNORED_NAMES.has(lower) || lower.startsWith('$')) continue;
      folders.push({ name: e.name, path: path.join(resolved, e.name), isDrive: false });
    }
    folders.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    const parent = path.dirname(resolved);
    return {
      currentPath: resolved,
      parentPath: parent !== resolved ? parent : '',
      presets: [],
      folders,
    };
  }

  async function deepSearchInRoot(rootDir, { q = '', category = 'all', searchContent = false, limit = 80 }) {
    const resolvedRoot = path.resolve(rootDir);
    if (!isPathAllowed(resolvedRoot) || !existsSync(resolvedRoot)) return [];
    const query = String(q || '').trim().toLowerCase();
    const results = [];
    const maxDepth = 6;

    async function walk(cur, depth) {
      if (results.length >= limit || depth > maxDepth) return;
      let entries;
      try { entries = await fs.readdir(cur, { withFileTypes: true }); } catch { return; }
      for (const entry of entries) {
        if (results.length >= limit) break;
        const lower = entry.name.toLowerCase();
        if (IGNORED_NAMES.has(lower) || entry.name.startsWith('~$')) continue;
        const isDirectory = entry.isDirectory();
        if (isDirectory && SEARCH_SKIP_DIRS.has(lower)) continue;

        const fullPath = path.join(cur, entry.name);
        const ext = isDirectory ? '' : path.extname(entry.name).toLowerCase();
        const cat = classifyFile(entry.name, isDirectory);
        const relPath = path.relative(resolvedRoot, fullPath).replace(/\\/g, '/');
        const parentRel = path.dirname(relPath).replace(/\\/g, '/');
        const parentSubPath = parentRel === '.' ? '' : parentRel;
        const catOk = category === 'all' || cat === category;

        let matched = false;
        let matchSnippet = '';
        if (catOk) {
          if (!query || lower.includes(query) || relPath.toLowerCase().includes(query)) {
            matched = true;
          } else if (searchContent && !isDirectory && TEXT_EXTS.has(ext)) {
            try {
              const st = await fs.stat(fullPath);
              if (st.size > 0 && st.size <= 300 * 1024) {
                const txt = await fs.readFile(fullPath, 'utf8');
                const idx = txt.toLowerCase().indexOf(query);
                if (idx !== -1) {
                  matched = true;
                  matchSnippet = txt.slice(Math.max(0, idx - 26), Math.min(txt.length, idx + query.length + 54)).replace(/\s+/g, ' ').trim();
                }
              }
            } catch {}
          }
        }

        if (matched) {
          try {
            const st = await fs.stat(fullPath);
            const size = isDirectory ? 0 : st.size;
            results.push({
              name: entry.name,
              path: fullPath,
              relativePath: relPath,
              parentSubPath,
              ext,
              isDirectory,
              category: cat,
              smartTopic: inferSmartTopic(entry.name, isDirectory, ext),
              summaryHint: '',
              shelfId: cat,
              size,
              childCount: 0,
              mtimeMs: st.mtimeMs,
              birthtimeMs: st.birthtimeMs,
              isStale: Date.now() - st.mtimeMs > 30 * 24 * 60 * 60 * 1000,
              matchSnippet,
              ...buildFileFlags(isDirectory, ext, size),
            });
          } catch {}
        }

        if (isDirectory && depth < maxDepth) await walk(fullPath, depth + 1);
      }
    }

    await walk(resolvedRoot, 0);
    return results;
  }

  function streamFile(req, res, targetPath) {
    const resolved = path.resolve(targetPath);
    const stat = statSync(resolved);
    const fileSize = stat.size;
    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
    const range = req.headers.range;

    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      if (!m) {
        res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
        return res.end();
      }
      const safeStart = m[1] === '' && m[2] !== '' ? Math.max(0, fileSize - parseInt(m[2], 10)) : parseInt(m[1], 10);
      const rawEnd = m[2] !== '' ? parseInt(m[2], 10) : Math.min(safeStart + 4 * 1024 * 1024 - 1, fileSize - 1);
      const safeEnd = Math.min(rawEnd, fileSize - 1);
      if (Number.isNaN(safeStart) || Number.isNaN(safeEnd) || safeStart >= fileSize || safeStart > safeEnd) {
        res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
        return res.end();
      }
      res.writeHead(206, {
        'Content-Range': `bytes ${safeStart}-${safeEnd}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': safeEnd - safeStart + 1,
        'Content-Type': contentType,
        'Access-Control-Allow-Origin': '*',
      });
      const s = createReadStream(resolved, { start: safeStart, end: safeEnd });
      res.on('close', () => s.destroy());
      s.pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
      });
      const s = createReadStream(resolved);
      res.on('close', () => s.destroy());
      s.pipe(res);
    }
  }

  return { isPathAllowed, scanDirectory, browseDirectories, deepSearchInRoot, streamFile };
}
