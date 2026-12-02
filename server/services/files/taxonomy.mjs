import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { loadState } from '../../store.mjs';

const execFileAsync = promisify(execFile);

export const IGNORED_NAMES = new Set([
  'desktop.ini',
  'thumbs.db',
  '.ds_store',
  '$recycle.bin',
  'ntuser.dat',
]);

export const SEARCH_SKIP_DIRS = new Set([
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

export const TEXT_PREVIEW_EXTS = new Set([
  '.txt', '.md', '.markdown', '.json', '.js', '.jsx', '.ts', '.tsx', '.css', '.scss', '.html', '.htm',
  '.xml', '.yml', '.yaml', '.toml', '.py', '.go', '.rs', '.java', '.c', '.cpp',
  '.h', '.cs', '.sql', '.csv', '.tsv', '.log', '.ini', '.conf', '.sh', '.ps1', '.bat', '.cmd', '.vbs',
  '.env', '.srt', '.vtt', '.vue', '.svelte', '.php', '.rb', '.lua', '.jsxinc', '.reg', '.properties',
]);

export const IMAGE_PREVIEW_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp', '.ico', '.avif']);
export const VIDEO_PREVIEW_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogg']);
export const AUDIO_PREVIEW_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.flac', '.ogg']);
export const PDF_PREVIEW_EXTS = new Set(['.pdf']);
export const DESIGN_PROJECT_EXTS = new Set(['.aep', '.prproj', '.psd', '.ai', '.fig', '.sketch', '.blend', '.c4d']);

export const MIME_BY_EXT = {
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

export async function runPowerShell(script) {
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

  if (!isDirectory) {
    if (DESIGN_PROJECT_EXTS.has(ext)) return 'design_ae';
    if (CATEGORY_MAP.shortcuts.exts.has(ext)) return 'shortcuts_tools';
    if (CATEGORY_MAP.code.exts.has(ext)) return 'code_dev';
    if (CATEGORY_MAP.archives.exts.has(ext)) return 'packages_archive';
    if (CATEGORY_MAP.documents.exts.has(ext)) return 'scripts_docs';
    if (CATEGORY_MAP.images.exts.has(ext)) return 'design_ae';
    if (CATEGORY_MAP.media.exts.has(ext)) return 'video_assets';
  }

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

export function buildFolderSummaryHint(childCount, innerSummary) {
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

export function buildFileFlags(isDirectory, ext, size) {
  return {
    canPreviewImage: !isDirectory && IMAGE_PREVIEW_EXTS.has(ext) && size < 25 * 1024 * 1024,
    canPreviewText: !isDirectory && TEXT_PREVIEW_EXTS.has(ext) && size < 2 * 1024 * 1024,
    canPreviewVideo: !isDirectory && VIDEO_PREVIEW_EXTS.has(ext),
    canPreviewAudio: !isDirectory && AUDIO_PREVIEW_EXTS.has(ext),
    canPreviewPdf: !isDirectory && PDF_PREVIEW_EXTS.has(ext),
  };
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
