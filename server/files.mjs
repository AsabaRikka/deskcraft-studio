import fs from 'node:fs/promises';
import { existsSync, createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { loadState, saveState, makeId } from './store.mjs';
import { store as curioStore } from './curio/store.js';

const execFileAsync = promisify(execFile);

const IGNORED_NAMES = new Set([
  'desktop.ini',
  'thumbs.db',
  '.ds_store',
  '$recycle.bin',
  'ntuser.dat',
]);

const SEARCH_SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  'dist',
  'build',
  '.next',
  '.venv',
  'venv',
  '__pycache__',
  '$recycle.bin',
  'system volume information',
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
    exts: new Set(['.mp4', '.mov', '.mkv', '.avi', '.webm', '.flv', '.wmv', '.mp3', '.wav', '.flac', '.aac', '.ogg', '.m4a', '.aep', '.prproj', '.blend', '.c4d']),
  },
  archives: {
    label: '压缩与安装包',
    folderName: '04_压缩与安装包',
    exts: new Set(['.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz', '.exe', '.msi', '.msix', '.dmg', '.iso', '.apk', '.cab', '.deb']),
  },
  code: {
    label: '代码与配置',
    folderName: '05_代码工程',
    exts: new Set(['.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.go', '.rs', '.c', '.cpp', '.h', '.cs', '.php', '.rb', '.html', '.css', '.scss', '.json', '.yaml', '.yml', '.toml', '.xml', '.sql', '.sh', '.ps1', '.bat', '.cmd', '.vue', '.svelte', '.env', '.jsxinc']),
  },
  shortcuts: {
    label: '快捷方式',
    folderName: '06_快捷方式',
    exts: new Set(['.lnk', '.url', '.appref-ms']),
  },
};

export const SMART_TOPICS = {
  scripts_docs: { id: 'topic_scripts_docs', label: '文案与文档', folderName: '01_文案与文档', accent: '#2563EB' },
  video_assets: { id: 'topic_video_assets', label: '视频与买量素材', folderName: '02_视频与素材', accent: '#EA580C' },
  design_ae: { id: 'topic_design_ae', label: 'AE 工程与视觉设计', folderName: '03_工程与设计', accent: '#E11D48' },
  code_dev: { id: 'topic_code_dev', label: '代码与开发工程', folderName: '04_代码与开发', accent: '#059669' },
  packages_archive: { id: 'topic_packages_archive', label: '安装包与归档', folderName: '05_安装包与归档', accent: '#0D9488' },
  shortcuts_tools: { id: 'topic_shortcuts_tools', label: '快捷方式与工具', folderName: '06_快捷方式', accent: '#0284C7' },
  general: { id: 'topic_general', label: '通用资料与其他', folderName: '07_通用资料', accent: '#64748B' },
};

const TEXT_PREVIEW_EXTS = new Set([
  '.txt', '.md', '.markdown', '.json', '.js', '.jsx', '.ts', '.tsx', '.css', '.scss', '.html', '.htm',
  '.xml', '.yml', '.yaml', '.toml', '.py', '.go', '.rs', '.java', '.c', '.cpp',
  '.h', '.cs', '.sql', '.csv', '.tsv', '.log', '.ini', '.conf', '.sh', '.ps1', '.bat', '.cmd', '.vbs',
  '.env', '.srt', '.vtt', '.vue', '.svelte', '.php', '.rb', '.lua', '.jsxinc', '.reg', '.properties',
]);

const IMAGE_PREVIEW_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp', '.ico', '.avif']);
const VIDEO_PREVIEW_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogg']);
const AUDIO_PREVIEW_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg']);
const PDF_PREVIEW_EXTS = new Set(['.pdf']);
const DESIGN_PROJECT_EXTS = new Set(['.aep', '.prproj', '.psd', '.ai', '.fig', '.sketch', '.blend', '.c4d']);

const MIME_BY_EXT = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
};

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
    drives: ['C:\\'],
  };

  try {
    const out = await runPowerShell(`
      $drives = @(Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Root -match '^[A-Z]:\\\\$' } | ForEach-Object { $_.Root })
      $obj = @{
        desktop = [Environment]::GetFolderPath('Desktop')
        documents = [Environment]::GetFolderPath('MyDocuments')
        pictures = [Environment]::GetFolderPath('MyPictures')
        downloads = (Join-Path $env:USERPROFILE 'Downloads')
        drives = $drives
      }
      $obj | ConvertTo-Json -Compress
    `);
    const parsed = JSON.parse(out);
    resolvedKnownPaths = {
      desktop: parsed.desktop && existsSync(parsed.desktop) ? parsed.desktop : fallback.desktop,
      downloads: parsed.downloads && existsSync(parsed.downloads) ? parsed.downloads : fallback.downloads,
      documents: parsed.documents && existsSync(parsed.documents) ? parsed.documents : fallback.documents,
      pictures: parsed.pictures && existsSync(parsed.pictures) ? parsed.pictures : fallback.pictures,
      drives: Array.isArray(parsed.drives) && parsed.drives.length > 0 ? parsed.drives : fallback.drives,
    };
  } catch {
    resolvedKnownPaths = fallback;
  }
  return resolvedKnownPaths;
}

export async function browseLocalDirectories(targetPath = '') {
  const known = await getKnownWindowsPaths();
  if (!targetPath) {
    return {
      currentPath: '',
      parentPath: '',
      folders: (known.drives || ['C:\\']).map((d) => ({
        name: `本地磁盘 (${d.replace('\\', '')})`,
        path: d,
        isDrive: true,
      })),
    };
  }

  const resolved = path.resolve(targetPath);
  const entries = await fs.readdir(resolved, { withFileTypes: true });
  const folders = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const lower = e.name.toLowerCase();
    if (IGNORED_NAMES.has(lower) || lower.startsWith('$') || lower === 'system volume information') {
      continue;
    }
    folders.push({
      name: e.name,
      path: path.join(resolved, e.name),
      isDrive: false,
    });
  }
  folders.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  const parent = path.dirname(resolved);
  return {
    currentPath: resolved,
    parentPath: parent !== resolved ? parent : '',
    folders,
  };
}

export function classifyFile(name, isDirectory) {
  if (isDirectory) return 'folders';
  const ext = path.extname(name).toLowerCase();
  for (const [key, cfg] of Object.entries(CATEGORY_MAP)) {
    if (cfg.exts.has(ext)) return key;
  }
  return 'others';
}

export function inferSmartTopic(name, isDirectory, ext, innerSummary = null) {
  const lower = name.toLowerCase();

  // 1. Check specific file extensions first for non-directories
  if (!isDirectory) {
    if (DESIGN_PROJECT_EXTS.has(ext)) return 'design_ae';
    if (CATEGORY_MAP.shortcuts.exts.has(ext)) return 'shortcuts_tools';
    if (CATEGORY_MAP.code.exts.has(ext)) return 'code_dev';
    if (CATEGORY_MAP.archives.exts.has(ext)) return 'packages_archive';
    if (CATEGORY_MAP.documents.exts.has(ext)) return 'scripts_docs';
    if (CATEGORY_MAP.images.exts.has(ext)) return 'design_ae';
    if (CATEGORY_MAP.media.exts.has(ext)) return 'video_assets';
  }

  // 2. Semantic name rules (especially powerful for Chinese folders & projects!)
  if (/(ae|after\s*effects|pr工程|工程文件|工程|特效|模板|收纳.*图|九图|海报|封面|设计|视觉|ui|fig|psd|blender|3d|建模|插画|立绘|角色图|分镜图|图片)/i.test(lower)) {
    return 'design_ae';
  }
  if (/(文案|脚本|口播|文档|笔记|大纲|剧本|分镜|方案|报告|合同|资料|文章|小说|书|汇总|清单|表|ppt|word|pdf|doc)/i.test(lower)) {
    return 'scripts_docs';
  }
  if (/(爆量|买量|素材|视频|剪辑|成片|录屏|抖音|快手|小红书|投放|音频|配音|音乐|bgm|video|movie|clip|media|footage)/i.test(lower)) {
    return 'video_assets';
  }
  if (/(code|project|repo|src|dev|github|git|web|app|api|mcp|skill|plugin|script|python|node|前端|后端|代码|程序|开发|工具|脚本工具)/i.test(lower)) {
    return 'code_dev';
  }
  if (/(download|下载|安装|setup|installer|软件|压缩|归档|备份|backup|archive|待清理|临时|temp|zip|rar)/i.test(lower)) {
    return 'packages_archive';
  }

  // 3. Fallback to inspecting actual inner file distribution inside a folder!
  if (isDirectory && innerSummary) {
    if (innerSummary.hasDesignProject) return 'design_ae';
    if (innerSummary.hasCodeProject) return 'code_dev';
    const counts = innerSummary.counts;
    const dominant = Object.entries(counts)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])[0];
    if (dominant) {
      const [domCat] = dominant;
      if (domCat === 'documents') return 'scripts_docs';
      if (domCat === 'images') return 'design_ae';
      if (domCat === 'media') return 'video_assets';
      if (domCat === 'code') return 'code_dev';
      if (domCat === 'archives') return 'packages_archive';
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
  const labelMap = {
    documents: '文档',
    images: '图片',
    media: '音视频',
    code: '代码',
    archives: '压缩/安装包',
    folders: '子目录',
  };
  const top = Object.entries(innerSummary.counts)
    .filter(([, c]) => c > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);
  for (const [k, c] of top) {
    if (labelMap[k]) parts.push(`${c} ${labelMap[k]}`);
  }
  return parts.length > 0 ? parts.slice(0, 2).join(' · ') : `${childCount} 项`;
}

export async function getAllWorkspacesWithPaths() {
  const known = await getKnownWindowsPaths();
  const state = await loadState();
  return [
    { id: 'desktop', name: '我的桌面', path: known.desktop, accent: '#2563EB' },
    ...state.folders.map((f) => ({
      id: f.id,
      name: f.name,
      path: f.path,
      accent: f.accent || '#0D9488',
    })),
  ];
}

export async function resolveWorkspaceRoot(workspaceId) {
  const known = await getKnownWindowsPaths();
  if (workspaceId === 'desktop') return known.desktop;
  const state = await loadState();
  return state.folders.find((f) => f.id === workspaceId)?.path || null;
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

function buildFileFlags(isDirectory, ext, size) {
  return {
    canPreviewImage: !isDirectory && IMAGE_PREVIEW_EXTS.has(ext) && size < 25 * 1024 * 1024,
    canPreviewText: !isDirectory && TEXT_PREVIEW_EXTS.has(ext) && size < 2 * 1024 * 1024,
    canPreviewVideo: !isDirectory && VIDEO_PREVIEW_EXTS.has(ext),
    canPreviewAudio: !isDirectory && AUDIO_PREVIEW_EXTS.has(ext),
    canPreviewPdf: !isDirectory && PDF_PREVIEW_EXTS.has(ext),
  };
}

const scanResultCache = new Map();
const SCAN_CACHE_TTL_MS = 20000;

async function mapWithConcurrency(list, concurrency, fn) {
  const results = new Array(list.length);
  let idx = 0;
  const worker = async () => {
    while (idx < list.length) {
      const i = idx++;
      results[i] = await fn(list[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
  return results;
}

export async function scanWorkspace(workspaceId, rootDir, subPath = '') {
  const resolvedRoot = path.resolve(rootDir);
  const cleanSub = String(subPath || '').replace(/^[/\\]+/, '');
  const resolvedDir = cleanSub ? path.resolve(resolvedRoot, cleanSub) : resolvedRoot;

  // Ensure subfolder stays inside workspace root
  if (
    resolvedDir.toLowerCase() !== resolvedRoot.toLowerCase() &&
    !resolvedDir.toLowerCase().startsWith(resolvedRoot.toLowerCase() + path.sep)
  ) {
    throw new Error('目标子目录超出工作区范围');
  }

  const statDir = await fs.stat(resolvedDir);
  if (!statDir.isDirectory()) {
    throw new Error('目标路径不是有效文件夹');
  }

  const state = await loadState();
  const shelfScopeKey = cleanSub ? `${workspaceId}::${cleanSub.toLowerCase()}` : workspaceId;
  const shelfConfig = state.customShelves[shelfScopeKey] || { shelves: [], assignments: {} };

  const cacheKey = `${workspaceId}::${resolvedDir.toLowerCase()}`;
  const shelfSig = JSON.stringify(shelfConfig);
  const cached = scanResultCache.get(cacheKey);
  if (
    cached &&
    cached.dirMtimeMs === statDir.mtimeMs &&
    cached.shelfSig === shelfSig &&
    Date.now() - cached.ts < SCAN_CACHE_TTL_MS
  ) {
    return {
      ...cached.result,
      history: state.history.filter(
        (h) => path.resolve(h.workspacePath).toLowerCase() === resolvedDir.toLowerCase()
      ),
    };
  }

  const entries = await fs.readdir(resolvedDir, { withFileTypes: true });
  const visibleEntries = entries.filter((entry) => {
    const lower = entry.name.toLowerCase();
    return !IGNORED_NAMES.has(lower) && !entry.name.startsWith('~$');
  });
  const now = Date.now();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  const rawItems = await mapWithConcurrency(visibleEntries, 24, async (entry) => {
    const fullPath = path.join(resolvedDir, entry.name);
    let stats;
    try {
      stats = await fs.stat(fullPath);
    } catch {
      return null;
    }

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
        const sample = sub.slice(0, 24);
        const fileStatsPromises = [];
        for (const s of sample) {
          if (s.isDirectory()) {
            counts.folders += 1;
            if (s.name === '.git' || s.name === 'src') hasCodeProject = true;
          } else {
            const sExt = path.extname(s.name).toLowerCase();
            if (DESIGN_PROJECT_EXTS.has(sExt)) hasDesignProject = true;
            if (s.name === 'package.json' || s.name === 'pyproject.toml' || s.name === 'Cargo.toml') {
              hasCodeProject = true;
            }
            const sc = classifyFile(s.name, false);
            if (sc in counts) counts[sc] += 1;
            fileStatsPromises.push(
              fs.stat(path.join(fullPath, s.name)).then((ss) => ss.size).catch(() => 0)
            );
          }
        }
        if (fileStatsPromises.length > 0) {
          const sizes = await Promise.all(fileStatsPromises);
          for (const sz of sizes) folderSize += sz;
        }
        innerSummary = { counts, hasDesignProject, hasCodeProject };
      } catch {
        childCount = 0;
      }
    }

    const size = isDirectory ? folderSize : stats.size;
    const mtimeMs = stats.mtimeMs;
    const isStale = now - mtimeMs > thirtyDaysMs;
    const smartTopic = inferSmartTopic(entry.name, isDirectory, ext, innerSummary);
    const customShelfId = shelfConfig.assignments?.[entry.name] || null;
    const relPath = path.relative(resolvedRoot, fullPath).replace(/\\/g, '/');

    return {
      id: `${workspaceId}::${relPath}`,
      name: entry.name,
      path: fullPath,
      relativePath: relPath,
      ext,
      isDirectory,
      category,
      smartTopic,
      summaryHint: isDirectory ? buildFolderSummaryHint(childCount, innerSummary) : '',
      shelfId: customShelfId || smartTopic,
      size,
      childCount,
      mtimeMs,
      birthtimeMs: stats.birthtimeMs,
      isStale,
      ...buildFileFlags(isDirectory, ext, size),
    };
  });
  const items = rawItems.filter(Boolean);

  // Breadcrumbs
  const relSegments = cleanSub ? cleanSub.split(/[\\/]+/).filter(Boolean) : [];
  const breadcrumbs = [{ label: '', subPath: '' }];
  let acc = '';
  for (const seg of relSegments) {
    acc = acc ? `${acc}/${seg}` : seg;
    breadcrumbs.push({ label: seg, subPath: acc });
  }

  const totalFiles = items.filter((i) => !i.isDirectory).length;
  const totalFolders = items.filter((i) => i.isDirectory).length;
  const totalSize = items.reduce((acc2, i) => acc2 + i.size, 0);
  const staleCount = items.filter((i) => !i.isDirectory && i.isStale).length;
  const installerCount = items.filter((i) => i.category === 'archives').length;
  const categoryBreakdown = {};
  const topicBreakdown = {};
  for (const item of items) {
    if (!categoryBreakdown[item.category]) categoryBreakdown[item.category] = { count: 0, size: 0 };
    categoryBreakdown[item.category].count += 1;
    categoryBreakdown[item.category].size += item.size;

    if (!topicBreakdown[item.smartTopic]) topicBreakdown[item.smartTopic] = { count: 0, size: 0 };
    topicBreakdown[item.smartTopic].count += 1;
    topicBreakdown[item.smartTopic].size += item.size;
  }

  const loosePenalty = Math.min(48, Math.max(0, totalFiles - 6) * 2.2);
  const stalePenalty = Math.min(24, staleCount * 2.5);
  const installerPenalty = Math.min(18, installerCount * 4.5);
  const cleanlinessScore = Math.max(12, Math.round(100 - loosePenalty - stalePenalty - installerPenalty));

  const workspaceHistory = state.history
    .filter((h) => path.resolve(h.workspacePath).toLowerCase() === resolvedDir.toLowerCase())
    .slice(0, 12);

  const result = {
    workspaceId,
    shelfScopeKey,
    rootPath: resolvedRoot,
    path: resolvedDir,
    subPath: relSegments.join('/'),
    breadcrumbs,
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
      topicBreakdown,
    },
    history: workspaceHistory,
  };

  if (scanResultCache.size > 40) {
    const oldestKey = scanResultCache.keys().next().value;
    if (oldestKey) scanResultCache.delete(oldestKey);
  }
  scanResultCache.set(cacheKey, {
    ts: Date.now(),
    dirMtimeMs: statDir.mtimeMs,
    shelfSig,
    result,
  });
  return result;
}

// Smart AI + Semantic Auto-Classify for current directory (folders + files!)
export async function smartClassifyDirectory(workspaceId, rootDir, subPath = '') {
  const scan = await scanWorkspace(workspaceId, rootDir, subPath);
  const items = scan.items;
  if (items.length === 0) {
    return { usedAi: false, shelfCount: 0, classifiedCount: 0 };
  }

  const curioSettings = curioStore.getSettings?.() || {};
  const canUseAi = Boolean(
    curioSettings.aiEnabled && curioSettings.apiKey && curioSettings.apiBaseUrl && curioSettings.model
  );

  let aiGroups = null;
  if (canUseAi) {
    try {
      const compactList = items.slice(0, 80).map((it) => ({
        name: it.name,
        type: it.isDirectory ? 'folder' : it.ext || 'file',
        hint: it.summaryHint || it.category,
      }));
      const endpoint = `${String(curioSettings.apiBaseUrl).replace(/\/+$/, '')}/chat/completions`;
      const prompt = `你是一个专业的文件与桌面空间整理专家。请将以下桌面/目录中的文件夹和文件，按业务主题智能归纳成 3~6 个清晰简短的中文分组（例如：文案与口播脚本、买量视频素材、AE与设计工程、项目与代码、常用工具与归档等）。
要求：
1. 每个文件/文件夹必须归入且仅归入一个分组；
2. 分组名简洁直观（2~7个中文字），不要出现笼统的"文件夹"分组；
3. 严格返回 JSON：{"groups":[{"name":"分组名","accent":"#2563EB","items":["准确原名1","准确原名2"]}]}
accent 仅从 ["#2563EB","#EA580C","#E11D48","#059669","#0D9488","#D97706","#0284C7"] 中挑选且尽量不重复。

待分类列表：
${JSON.stringify(compactList)}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 18000);
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${curioSettings.apiKey}`,
        },
        body: JSON.stringify({
          model: curioSettings.model,
          temperature: 0.2,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const rawText = data?.choices?.[0]?.message?.content || '';
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (Array.isArray(parsed.groups) && parsed.groups.length > 0) {
            aiGroups = parsed.groups;
          }
        }
      }
    } catch {
      aiGroups = null;
    }
  }

  const state = await loadState();
  const nextShelves = [];
  const nextAssignments = {};
  const knownNames = new Set(items.map((i) => i.name));

  if (aiGroups) {
    const assigned = new Set();
    for (const g of aiGroups) {
      if (!g?.name || !Array.isArray(g.items)) continue;
      const validItems = g.items.filter((n) => knownNames.has(n) && !assigned.has(n));
      if (validItems.length === 0) continue;
      const shelfId = makeId('smart');
      nextShelves.push({
        id: shelfId,
        name: String(g.name).trim().slice(0, 18),
        accent: /^#[0-9a-fA-F]{6}$/.test(g.accent || '') ? g.accent : '#2563EB',
      });
      for (const fileName of validItems) {
        nextAssignments[fileName] = shelfId;
        assigned.add(fileName);
      }
    }
    // Put any leftovers into semantic topic buckets
    for (const item of items) {
      if (!assigned.has(item.name)) {
        nextAssignments[item.name] = item.smartTopic;
      }
    }
  } else {
    // Instant local semantic clustering (folders + files grouped by real topic!)
    const byTopic = new Map();
    for (const item of items) {
      const t = item.smartTopic || 'general';
      if (!byTopic.has(t)) byTopic.set(t, []);
      byTopic.get(t).push(item.name);
    }
    for (const [topicKey, names] of byTopic.entries()) {
      const meta = SMART_TOPICS[topicKey] || SMART_TOPICS.general;
      const shelfId = makeId('smart');
      nextShelves.push({ id: shelfId, name: meta.label, accent: meta.accent });
      for (const n of names) nextAssignments[n] = shelfId;
    }
  }

  state.customShelves[scan.shelfScopeKey] = {
    shelves: nextShelves,
    assignments: nextAssignments,
  };
  await saveState(state);

  return {
    usedAi: Boolean(aiGroups),
    shelfCount: nextShelves.length,
    classifiedCount: Object.keys(nextAssignments).length,
  };
}

export async function resetWorkspaceShelves(shelfScopeKey) {
  const state = await loadState();
  delete state.customShelves[shelfScopeKey];
  await saveState(state);
}

// Fast recursive deep search across subfolders or ALL mounted workspaces!
export async function deepSearchFiles({
  query = '',
  scope = 'all',
  category = 'all',
  searchContent = false,
  limit = 100,
}) {
  const q = String(query || '').trim().toLowerCase();
  const allWorkspaces = await getAllWorkspacesWithPaths();
  const targets =
    scope === 'all'
      ? allWorkspaces
      : allWorkspaces.filter((w) => w.id === scope);

  const results = [];
  const maxDepth = 6;

  async function walk(ws, rootDir, currentDir, depth) {
    if (results.length >= limit || depth > maxDepth) return;
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (results.length >= limit) break;
      const lower = entry.name.toLowerCase();
      if (IGNORED_NAMES.has(lower) || entry.name.startsWith('~$')) continue;

      const isDirectory = entry.isDirectory();
      if (isDirectory && SEARCH_SKIP_DIRS.has(lower)) continue;

      const fullPath = path.join(currentDir, entry.name);
      const ext = isDirectory ? '' : path.extname(entry.name).toLowerCase();
      const cat = classifyFile(entry.name, isDirectory);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      const parentRel = path.dirname(relPath).replace(/\\/g, '/');
      const parentSubPath = parentRel === '.' ? '' : parentRel;

      const catOk = category === 'all' || cat === category;
      let matched = false;
      let matchSnippet = '';

      if (catOk) {
        if (!q || lower.includes(q) || relPath.toLowerCase().includes(q)) {
          matched = true;
        } else if (searchContent && !isDirectory && TEXT_PREVIEW_EXTS.has(ext)) {
          try {
            const st = await fs.stat(fullPath);
            if (st.size > 0 && st.size <= 300 * 1024) {
              const content = await fs.readFile(fullPath, 'utf8');
              const idx = content.toLowerCase().indexOf(q);
              if (idx !== -1) {
                matched = true;
                const start = Math.max(0, idx - 26);
                const end = Math.min(content.length, idx + q.length + 54);
                matchSnippet = content.slice(start, end).replace(/\s+/g, ' ').trim();
              }
            }
          } catch {
            // skip unreadable
          }
        }
      }

      if (matched) {
        try {
          const st = await fs.stat(fullPath);
          const size = isDirectory ? 0 : st.size;
          results.push({
            id: `${ws.id}::${relPath}`,
            workspaceId: ws.id,
            workspaceName: ws.name,
            workspaceAccent: ws.accent,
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
        } catch {
          // ignore
        }
      }

      if (isDirectory && depth < maxDepth) {
        await walk(ws, rootDir, fullPath, depth + 1);
      }
    }
  }

  for (const ws of targets) {
    if (!ws.path || !existsSync(ws.path)) continue;
    await walk(ws, path.resolve(ws.path), path.resolve(ws.path), 0);
  }

  // Sort: exact name matches first, then most recently modified
  results.sort((a, b) => {
    const aName = q && a.name.toLowerCase().includes(q) ? 1 : 0;
    const bName = q && b.name.toLowerCase().includes(q) ? 1 : 0;
    if (aName !== bName) return bName - aName;
    return b.mtimeMs - a.mtimeMs;
  });

  return { query, scope, total: results.length, results };
}

export async function readTextPreview(targetPath) {
  const allowed = await isPathAllowed(targetPath);
  if (!allowed) throw new Error('无权访问该路径');
  const MAX_BYTES = 2 * 1024 * 1024;
  const st = await fs.stat(targetPath);
  const readSize = Math.min(st.size, MAX_BYTES);
  const fd = await fs.open(targetPath, 'r');
  try {
    const buf = Buffer.alloc(readSize);
    const { bytesRead } = await fd.read(buf, 0, readSize, 0);
    return {
      content: buf.subarray(0, bytesRead).toString('utf8'),
      truncated: st.size > MAX_BYTES,
      size: st.size,
      mtimeMs: st.mtimeMs,
    };
  } finally {
    await fd.close();
  }
}

export async function writeTextFile(targetPath, content) {
  const allowed = await isPathAllowed(targetPath);
  if (!allowed) throw new Error('无权修改该路径下的文件');
  const ext = path.extname(targetPath).toLowerCase();
  if (ext && !TEXT_PREVIEW_EXTS.has(ext)) {
    throw new Error(`暂不支持在线保存 ${ext} 类型文件`);
  }
  await fs.writeFile(targetPath, String(content ?? ''), 'utf8');
  const st = await fs.stat(targetPath);
  return {
    ok: true,
    size: st.size,
    mtimeMs: st.mtimeMs,
  };
}

export async function createNewTextFile(parentDir, fileName, initialContent = '') {
  const allowed = await isPathAllowed(parentDir);
  if (!allowed) throw new Error('无权在此目录创建文件');
  let cleanName = String(fileName || '').replace(/[<>:"/\\|?*]/g, '').trim();
  if (!cleanName) throw new Error('文件名不能为空');
  if (!path.extname(cleanName)) cleanName = `${cleanName}.txt`;
  const fullPath = path.join(parentDir, cleanName);
  if (existsSync(fullPath)) throw new Error('同名文件已存在');
  await fs.writeFile(fullPath, String(initialContent || ''), 'utf8');
  const st = await fs.stat(fullPath);
  const ext = path.extname(cleanName).toLowerCase();
  return {
    path: fullPath,
    name: cleanName,
    ext,
    size: st.size,
    mtimeMs: st.mtimeMs,
  };
}

export function streamMediaFile(req, res, targetPath) {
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
    let safeStart;
    let safeEnd;
    if (m[1] === '' && m[2] !== '') {
      const suffix = parseInt(m[2], 10);
      safeStart = Math.max(0, fileSize - suffix);
      safeEnd = fileSize - 1;
    } else {
      safeStart = parseInt(m[1], 10);
      safeEnd = m[2] !== '' ? parseInt(m[2], 10) : Math.min(safeStart + 1024 * 1024 * 4 - 1, fileSize - 1);
    }
    if (Number.isNaN(safeStart) || Number.isNaN(safeEnd) || safeStart >= fileSize || safeStart > safeEnd) {
      res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      return res.end();
    }
    safeEnd = Math.min(safeEnd, fileSize - 1);
    const chunkSize = safeEnd - safeStart + 1;

    res.writeHead(206, {
      'Content-Range': `bytes ${safeStart}-${safeEnd}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=300',
    });
    const stream = createReadStream(resolved, { start: safeStart, end: safeEnd });
    res.on('close', () => stream.destroy());
    stream.on('error', () => res.end());
    stream.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=300',
    });
    const stream = createReadStream(resolved);
    res.on('close', () => stream.destroy());
    stream.on('error', () => res.end());
    stream.pipe(res);
  }
}

export async function pickNativeFolder(title = '选择要可视化整理的文件夹') {
  const safeTitle = title.replace(/"/g, '').replace(/'/g, "''");
  const out = await runPowerShell(`
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class ModernFolderPicker {
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [ComImport]
    [Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
    private class FileOpenDialogRCW {}

    [ComImport]
    [Guid("42f85136-db7e-439c-85f1-e4075d135fc8")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IFileOpenDialog {
        [PreserveSig] int Show(IntPtr parent);
        void SetFileTypes();
        void SetFileTypeIndex(uint iFileType);
        void GetFileTypeIndex(out uint piFileType);
        void Advise();
        void Unadvise();
        void SetOptions(uint fos);
        void GetOptions(out uint pfos);
        void SetDefaultFolder(IShellItem psi);
        void SetFolder(IShellItem psi);
        void GetFolder(out IShellItem ppsi);
        void GetCurrentSelection(out IShellItem ppsi);
        void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);
        void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);
        void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);
        void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);
        void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);
        void GetResult(out IShellItem ppsi);
    }

    [ComImport]
    [Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellItem {
        void BindToHandler();
        void GetParent();
        void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);
    }

    public static string Pick(string title) {
        var dialog = (IFileOpenDialog)new FileOpenDialogRCW();
        uint options;
        dialog.GetOptions(out options);
        // FOS_PICKFOLDERS (0x20) | FOS_FORCEFILESYSTEM (0x40) | FOS_PATHMUSTEXIST (0x800)
        dialog.SetOptions(options | 0x20 | 0x40 | 0x800);
        if (!string.IsNullOrEmpty(title)) dialog.SetTitle(title);
        IntPtr hwnd = GetForegroundWindow();
        int hr = dialog.Show(hwnd);
        if (hr != 0) return "";
        IShellItem item;
        dialog.GetResult(out item);
        string path;
        item.GetDisplayName(0x80058000, out path); // SIGDN_FILESYSPATH
        return path ?? "";
    }
}
"@
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    Write-Output ([ModernFolderPicker]::Pick('${safeTitle}'))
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

export async function previewOrganizePlan(workspaceId, rootDir, strategy = 'by-semantic', subPath = '') {
  const scan = await scanWorkspace(workspaceId, rootDir, subPath);
  const dirPath = scan.path;
  const state = await loadState();
  const customShelfList = state.customShelves[scan.shelfScopeKey]?.shelves || [];
  const customShelfMap = Object.fromEntries(customShelfList.map((s) => [s.id, s.name]));

  const groupMap = new Map();
  const candidates =
    strategy === 'by-semantic' || strategy === 'sync-shelves'
      ? scan.items.filter((i) => !Object.values(SMART_TOPICS).some((t) => t.folderName === i.name))
      : scan.items.filter((i) => !i.isDirectory);

  for (const item of candidates) {
    let targetFolder = null;
    let groupReason = '';

    if (strategy === 'by-semantic') {
      if (item.category === 'shortcuts') continue;
      const meta = SMART_TOPICS[item.smartTopic] || SMART_TOPICS.general;
      if (item.isDirectory && item.name === meta.folderName) continue;
      targetFolder = meta.folderName;
      groupReason = `智能主题 · ${meta.label}`;
    } else if (strategy === 'by-type') {
      if (item.category === 'shortcuts') continue;
      const cfg = CATEGORY_MAP[item.category];
      targetFolder = cfg ? cfg.folderName : '07_其他文件';
      groupReason = cfg ? cfg.label : '其他文件';
    } else if (strategy === 'by-type-all') {
      const cfg = CATEGORY_MAP[item.category];
      targetFolder = cfg ? cfg.folderName : '07_其他文件';
      groupReason = cfg ? cfg.label : '其他文件';
    } else if (strategy === 'by-month') {
      const d = new Date(item.mtimeMs);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      targetFolder = `按月归档_${ym}`;
      groupReason = `${d.getFullYear()}年${d.getMonth() + 1}月修改`;
    } else if (strategy === 'clean-clutter') {
      if (item.category === 'archives' || item.isStale) {
        targetFolder = item.category === 'archives' ? '待清理_安装包与压缩包' : '待清理_30天未改动';
        groupReason = item.category === 'archives' ? '安装包 / 压缩包' : '超过 30 天未访问';
      } else {
        continue;
      }
    } else if (strategy === 'sync-shelves') {
      const customName = customShelfMap[item.shelfId];
      if (customName) {
        if (item.isDirectory && item.name === customName) continue;
        targetFolder = customName;
        groupReason = `收纳盒 · ${customName}`;
      } else if (SMART_TOPICS[item.shelfId]) {
        targetFolder = SMART_TOPICS[item.shelfId].folderName;
        groupReason = SMART_TOPICS[item.shelfId].label;
      } else {
        continue;
      }
    }

    if (!targetFolder) continue;
    const destDir = path.join(dirPath, targetFolder);
    const destPath = path.join(destDir, item.name);
    if (path.resolve(item.path).toLowerCase() === path.resolve(destDir).toLowerCase()) continue;

    if (!groupMap.has(targetFolder)) {
      groupMap.set(targetFolder, {
        targetFolder,
        destDir,
        reason: groupReason,
        files: [],
      });
    }
    groupMap.get(targetFolder).files.push({
      name: item.name,
      from: item.path,
      to: destPath,
      size: item.size,
      ext: item.ext,
      category: item.category,
      isDirectory: item.isDirectory,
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

  for (const dir of batch.createdDirs || []) {
    try {
      const remaining = await fs.readdir(dir);
      if (remaining.length === 0) {
        await fs.rmdir(dir);
      }
    } catch {
      // ignore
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
  scanResultCache.clear();
  return { path: nextPath, name: cleanName };
}

async function resolveCopyDest(destDir, baseName) {
  let candidate = path.join(destDir, baseName);
  if (!existsSync(candidate)) return candidate;
  const ext = path.extname(baseName);
  const stem = ext ? baseName.slice(0, -ext.length) : baseName;
  for (let i = 1; i <= 999; i += 1) {
    const suffix = i === 1 ? ' - 副本' : ` - 副本 (${i})`;
    candidate = path.join(destDir, `${stem}${suffix}${ext}`);
    if (!existsSync(candidate)) return candidate;
  }
  return path.join(destDir, `${stem}_${Date.now()}${ext}`);
}

export async function copyItemsToDir(fromPaths, toDir) {
  const allowedTo = await isPathAllowed(toDir);
  if (!allowedTo) throw new Error('无权粘贴到工作区以外的目录');
  await fs.mkdir(toDir, { recursive: true });
  const resolvedTo = path.resolve(toDir);

  const copied = [];
  const errors = [];
  for (const rawFrom of fromPaths || []) {
    try {
      const from = path.resolve(String(rawFrom || ''));
      if (!(await isPathAllowed(from)) || !existsSync(from)) {
        errors.push({ path: rawFrom, reason: '源文件不存在或无权访问' });
        continue;
      }
      if (resolvedTo.toLowerCase().startsWith(from.toLowerCase() + path.sep)) {
        errors.push({ path: rawFrom, reason: '不能将文件夹复制到其自身子目录中' });
        continue;
      }
      const dest = await resolveCopyDest(resolvedTo, path.basename(from));
      await fs.cp(from, dest, { recursive: true, force: false, errorOnExist: true });
      copied.push({ from, to: dest });
    } catch (err) {
      errors.push({ path: rawFrom, reason: err.message });
    }
  }
  scanResultCache.clear();
  return { copiedCount: copied.length, copied, errors };
}

export async function moveItemsBatch(fromPaths, toDir) {
  const allowedTo = await isPathAllowed(toDir);
  if (!allowedTo) throw new Error('无权移动到工作区以外的目录');
  await fs.mkdir(toDir, { recursive: true });
  const resolvedTo = path.resolve(toDir);

  const completedMoves = [];
  const errors = [];
  for (const rawFrom of fromPaths || []) {
    try {
      const from = path.resolve(String(rawFrom || ''));
      if (!(await isPathAllowed(from)) || !existsSync(from)) {
        errors.push({ path: rawFrom, reason: '源文件不存在或无权访问' });
        continue;
      }
      if (path.dirname(from).toLowerCase() === resolvedTo.toLowerCase()) {
        continue; // Already in target directory
      }
      if (resolvedTo.toLowerCase() === from.toLowerCase() || resolvedTo.toLowerCase().startsWith(from.toLowerCase() + path.sep)) {
        errors.push({ path: rawFrom, reason: '不能将文件夹移动到其自身内部' });
        continue;
      }
      const dest = await resolveCollisionFreeDest(path.join(resolvedTo, path.basename(from)));
      try {
        await fs.rename(from, dest);
      } catch (err) {
        if (err && err.code === 'EXDEV') {
          await fs.cp(from, dest, { recursive: true });
          await fs.rm(from, { recursive: true, force: true });
        } else {
          throw err;
        }
      }
      completedMoves.push({ from, to: dest });
    } catch (err) {
      errors.push({ path: rawFrom, reason: err.message });
    }
  }

  let batch = null;
  if (completedMoves.length > 0) {
    const state = await loadState();
    batch = {
      id: makeId('mov'),
      workspacePath: path.dirname(completedMoves[0].from),
      label: completedMoves.length === 1
        ? `移动 ${path.basename(completedMoves[0].from)}`
        : `移动 ${completedMoves.length} 个项目`,
      createdAt: Date.now(),
      count: completedMoves.length,
      createdDirs: [],
      moves: completedMoves,
    };
    state.history.unshift(batch);
    state.history = state.history.slice(0, 30);
    await saveState(state);
  }
  scanResultCache.clear();
  return { batch, movedCount: completedMoves.length, errors };
}

export async function trashItemsToRecycleBin(targetPaths) {
  const valid = [];
  const errors = [];
  for (const raw of targetPaths || []) {
    const p = path.resolve(String(raw || ''));
    if (!(await isPathAllowed(p)) || !existsSync(p)) {
      errors.push({ path: raw, reason: '文件不存在或无权删除' });
      continue;
    }
    valid.push(p);
  }
  if (valid.length === 0) return { trashedCount: 0, errors };

  const jsonB64 = Buffer.from(JSON.stringify(valid), 'utf8').toString('base64');
  await runPowerShell(`
    Add-Type -AssemblyName Microsoft.VisualBasic
    $paths = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${jsonB64}')) | ConvertFrom-Json
    foreach ($p in $paths) {
      if (Test-Path -LiteralPath $p -PathType Container) {
        [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
      } elseif (Test-Path -LiteralPath $p -PathType Leaf) {
        [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
      }
    }
  `);
  scanResultCache.clear();
  return { trashedCount: valid.length, errors };
}
