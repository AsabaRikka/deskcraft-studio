/**
 * DeskCraft Remote Agent (Zero Dependencies · 100% Portable)
 * Copy the entire `remote-agent` folder to any Windows PC (e.g. `harness`),
 * then run `启动远程节点（托盘后台）.bat` or `node deskcraft-agent.mjs`.
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync, createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { renderPanelHtml } from './panel-html.mjs';
import { createClipboardBridge } from './clipboard-sync.mjs';
import { execRemoteCommand, killRemoteCommand } from './terminal-engine.mjs';
import { createWebDavHandler, buildMountBatScript } from './webdav.mjs';
import {
  SMB_USERNAME,
  getLocalSmbShares,
  enableLocalSmbSharing,
  disableLocalSmbSharing,
  mountPeerSmbDrives,
} from './smb-mount.mjs';
import {
  isAllowedSyncFile,
  buildBundleManifest,
  renderBootstrapPs1,
  applySelfUpdate,
  scheduleSilentHotRestart,
  syncRemoteToMainDeskCraft,
  checkAndPullFromMaster,
  deployOrUpdateTarget,
} from './deploy-sync.mjs';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_FILE = path.join(__dirname, 'agent-config.json');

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

const recentLogs = [];
function addLog(method, route, status, clientIp = '') {
  recentLogs.unshift({
    time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    method,
    route,
    status,
    clientIp: String(clientIp || '').replace(/^::ffff:/, ''),
  });
  if (recentLogs.length > 60) recentLogs.length = 60;
}

async function loadConfig() {
  try {
    const raw = await fs.readFile(CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      nodeName: parsed.nodeName || os.hostname(),
      port: Number(parsed.port || 3848),
      bindHost: parsed.bindHost || '0.0.0.0',
      token: parsed.token || crypto.randomBytes(18).toString('base64url'),
      allowWrite: parsed.allowWrite !== false,
      allowTerminal: parsed.allowTerminal !== false,
      allowAllDrives: parsed.allowAllDrives !== false,
      webdavEnabled: parsed.webdavEnabled !== false,
      smbEnabled: Boolean(parsed.smbEnabled),
      smbUser: parsed.smbUser || SMB_USERNAME,
      smbPassword: parsed.smbPassword || '',
      allowedRoots: Array.isArray(parsed.allowedRoots) ? parsed.allowedRoots : [],
      clipboardSync: parsed.clipboardSync !== false,
      autoSyncFromMaster: parsed.autoSyncFromMaster !== false,
      updateSource: parsed.updateSource && parsed.updateSource.host ? parsed.updateSource : null,
      peers: Array.isArray(parsed.peers) ? parsed.peers : [],
    };
  } catch {
    const initial = {
      nodeName: os.hostname(),
      port: 3848,
      bindHost: '0.0.0.0',
      token: crypto.randomBytes(18).toString('base64url'),
      allowWrite: true,
      allowTerminal: true,
      allowAllDrives: true,
      webdavEnabled: true,
      smbEnabled: false,
      smbUser: SMB_USERNAME,
      smbPassword: '',
      allowedRoots: [],
      clipboardSync: true,
      autoSyncFromMaster: true,
      updateSource: null,
      peers: [],
    };
    await saveConfig(initial);
    return initial;
  }
}

async function saveConfig(cfg) {
  await fs.writeFile(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
  return cfg;
}

let config = await loadConfig();

const clipboardBridge = createClipboardBridge({
  getConfig: () => config,
  onLog: addLog,
});

let cachedSmbStatus = { ready: false, userExists: false, shares: [] };
let cachedSmbStatusAt = 0;
let smbRefreshPromise = null;
function refreshSmbStatusBackground() {
  if (smbRefreshPromise) return smbRefreshPromise;
  smbRefreshPromise = getLocalSmbShares()
    .then((res) => {
      cachedSmbStatus = res;
      cachedSmbStatusAt = Date.now();
      return res;
    })
    .catch(() => cachedSmbStatus)
    .finally(() => {
      smbRefreshPromise = null;
    });
  return smbRefreshPromise;
}
async function getCachedSmbStatus(force = false) {
  if (force) return refreshSmbStatusBackground();
  if (Date.now() - cachedSmbStatusAt > 30000) {
    refreshSmbStatusBackground(); // non-blocking background refresh!
  }
  return cachedSmbStatus;
}

let cachedAutoStart = null;
async function getCachedAutoStart(force = false) {
  if (!force && cachedAutoStart !== null) return cachedAutoStart;
  cachedAutoStart = await getAutoStartStatus();
  return cachedAutoStart;
}

const handleWebDav = createWebDavHandler({
  getConfig: () => config,
  getSystemInfo: getSystemPathsAndDrives,
  onLog: addLog,
});

function runPowerShell(script, timeout = 15000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { maxBuffer: 1024 * 1024 * 4, timeout }
  );
}

let cachedSystemInfo = null;
async function getSystemPathsAndDrives() {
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

function getNetworkAddresses() {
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

async function getAutoStartStatus() {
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

async function setAutoStart(enabled) {
  const vbsPath = path.join(__dirname, '静默启动（无黑框）.vbs');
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

function isLocalhostRequest(req) {
  const ip = String(req.socket?.remoteAddress || '');
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function checkRemoteAuth(req, urlObj) {
  const headerToken = req.headers['x-agent-token'] || '';
  const authHeader = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const queryToken = urlObj.searchParams.get('token') || '';
  const provided = String(headerToken || authHeader || queryToken).trim();
  return provided.length > 0 && provided === config.token;
}

function isPathAllowed(targetPath) {
  if (!targetPath) return false;
  const resolved = path.resolve(targetPath);
  if (config.allowAllDrives) return true;
  if (!config.allowedRoots || config.allowedRoots.length === 0) return false;
  const lower = resolved.toLowerCase();
  return config.allowedRoots.some((root) => {
    const r = path.resolve(root).toLowerCase();
    return lower === r || lower.startsWith(r + path.sep);
  });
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
  const info = await getSystemPathsAndDrives();
  if (!targetPath) {
    const roots = config.allowAllDrives
      ? info.drives.map((d) => ({ name: `本地磁盘 (${d.replace('\\', '')})`, path: d, isDrive: true }))
      : config.allowedRoots.map((r) => ({ name: path.basename(r) || r, path: r, isDrive: false }));
    return {
      currentPath: '',
      parentPath: '',
      presets: [
        { name: `${config.nodeName} 的桌面`, path: info.desktop },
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

function readJsonBody(req) {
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

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Agent-Token',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  });
  res.end(JSON.stringify(payload));
}

function streamFile(req, res, targetPath) {
  const resolved = path.resolve(targetPath);
  const stat = statSync(resolved);
  const fileSize = stat.size;
  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
  const range = req.headers.range;

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 4 * 1024 * 1024 - 1, fileSize - 1);
    const safeStart = Number.isNaN(start) ? 0 : Math.min(start, fileSize - 1);
    const safeEnd = Number.isNaN(end) ? fileSize - 1 : Math.min(end, fileSize - 1);
    res.writeHead(206, {
      'Content-Range': `bytes ${safeStart}-${safeEnd}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': safeEnd - safeStart + 1,
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
    });
    createReadStream(resolved, { start: safeStart, end: safeEnd }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
    });
    createReadStream(resolved).pipe(res);
  }
}

let server = null;

async function handleRequest(req, res) {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = urlObj.pathname;

  // Built-in WebDAV Server (/dav & /dav/*) — Windows Explorer native network drive!
  if (pathname === '/dav' || pathname.startsWith('/dav/')) {
    return handleWebDav(req, res, urlObj);
  }

  // Windows WebClient (mrxdav.sys) probes `OPTIONS /` (and occasionally `PROPFIND /`) before mounting `/dav`!
  if (req.method === 'OPTIONS') {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Agent-Token',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    };
    if (config.webdavEnabled) {
      headers.DAV = '1, 2';
      headers['MS-Author-Via'] = 'DAV';
      headers.Allow = 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, MKCOL, MOVE, COPY, LOCK, UNLOCK';
    }
    res.writeHead(200, { ...headers, 'Content-Length': '0' });
    return res.end();
  }
  if (pathname === '/' && req.method === 'PROPFIND' && config.webdavEnabled) {
    return handleWebDav(req, res, new URL('/dav/', `http://${req.headers.host || '127.0.0.1'}`));
  }

  // Live Bootstrap & Auto-Update Distribution Endpoints (/bootstrap/*, Token Authenticated)
  if (pathname.startsWith('/bootstrap/')) {
    const tQuery = urlObj.searchParams.get('t') || urlObj.searchParams.get('token') || '';
    const okAuth = checkRemoteAuth(req, urlObj) || (tQuery && tQuery === config.token);
    if (!okAuth) {
      addLog(req.method, pathname, 401, req.socket?.remoteAddress);
      return sendJson(res, 401, { error: '部署密钥无效' });
    }
    try {
      if (pathname === '/bootstrap/manifest.json' && req.method === 'GET') {
        const manifest = await buildBundleManifest(__dirname);
        const netInfo = getNetworkAddresses();
        return sendJson(res, 200, {
          ...manifest,
          nodeName: config.nodeName,
          masterHost: netInfo.tailscale[0]?.ip || netInfo.lan[0]?.ip || netInfo.hostname,
          masterPort: config.port,
        });
      }
      if (pathname === '/bootstrap/file' && req.method === 'GET') {
        const fileName = String(urlObj.searchParams.get('name') || '').trim();
        if (!isAllowedSyncFile(fileName)) {
          return sendJson(res, 403, { error: '不允许拉取该文件' });
        }
        const full = path.join(__dirname, fileName);
        if (!existsSync(full)) return sendJson(res, 404, { error: '文件不存在' });
        const buf = await fs.readFile(full);
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': buf.length });
        return res.end(buf);
      }
      if (pathname === '/bootstrap/install.ps1' && req.method === 'GET') {
        const netInfo = getNetworkAddresses();
        const masterParam = String(urlObj.searchParams.get('master') || '').trim();
        let masterHost = netInfo.tailscale[0]?.ip || netInfo.lan[0]?.ip || netInfo.hostname;
        let masterPort = config.port;
        if (masterParam) {
          const idx = masterParam.lastIndexOf(':');
          if (idx !== -1) {
            masterHost = masterParam.slice(0, idx);
            masterPort = Number(masterParam.slice(idx + 1)) || config.port;
          } else {
            masterHost = masterParam;
          }
        }
        const ps1 = renderBootstrapPs1({
          masterHost,
          masterPort,
          masterToken: config.token,
          masterName: urlObj.searchParams.get('masterName') || config.nodeName,
          targetPort: Number(urlObj.searchParams.get('targetPort') || 3848),
          targetToken: urlObj.searchParams.get('targetToken') || '',
          mountDrive: urlObj.searchParams.get('mountDrive') || '',
        });
        addLog('BOOTSTRAP', 'install.ps1', 200, req.socket?.remoteAddress);
        // Wrap UTF-8 script in pure 7-bit ASCII Base64 loader so Windows PowerShell 5.1 `irm ... | iex`
        // NEVER suffers from UTF-8 BOM `#` parse errors or ISO-8859-1 Chinese garbling!
        const b64 = Buffer.from(ps1, 'utf8').toString('base64');
        const asciiLoader = `$__s = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64}'))\r\nInvoke-Expression $__s\r\n`;
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=ascii' });
        return res.end(asciiLoader);
      }
      if (pathname === '/bootstrap/mount-master.bat' && req.method === 'GET') {
        const drive = String(urlObj.searchParams.get('drive') || 'Y').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1) || 'Y';
        const netInfo = getNetworkAddresses();
        const bestHost = netInfo.tailscale[0]?.ip || netInfo.lan[0]?.ip || netInfo.hostname;
        const bat = buildMountBatScript({
          nodeName: config.nodeName,
          host: bestHost,
          port: config.port,
          token: config.token,
          driveLetter: drive,
        });
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end(bat);
      }
      return sendJson(res, 404, { error: 'Not Found' });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Agent-Token',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    });
    return res.end();
  }

  // Local Visual Control Panel (localhost ONLY for security!)
  if (pathname === '/' || pathname === '/panel') {
    if (!isLocalhostRequest(req)) {
      return sendJson(res, 403, { error: '控制面板仅允许在本机 127.0.0.1 访问' });
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(renderPanelHtml());
  }

  if (pathname.startsWith('/panel-api/')) {
    if (!isLocalhostRequest(req)) {
      return sendJson(res, 403, { error: '仅允许本机访问控制面板 API' });
    }
    try {
      if (pathname === '/panel-api/status' && req.method === 'GET') {
        const net = getNetworkAddresses();
        const sys = await getSystemPathsAndDrives();
        const autoStart = await getCachedAutoStart(false);
        const manifest = await buildBundleManifest(__dirname);
        const smbStatus = await getCachedSmbStatus(false);
        const driveStats = [];
        for (const d of (sys.drives || ['C:\\']).slice(0, 6)) {
          try {
            const st = await fs.statfs(d);
            const totalGB = Number(((Number(st.blocks) * Number(st.bsize)) / (1024 ** 3)).toFixed(1));
            const freeGB = Number(((Number(st.bavail) * Number(st.bsize)) / (1024 ** 3)).toFixed(1));
            const freePct = totalGB > 0 ? Math.max(0, Math.min(100, Math.round((freeGB / totalGB) * 100))) : 0;
            driveStats.push({ letter: d.replace(/[^A-Za-z]/g, '').toUpperCase(), freeGB, totalGB, freePct });
          } catch {}
        }
        const safeConfig = { ...config, smbPassword: config.smbPassword ? '********' : '' };
        return sendJson(res, 200, {
          config: safeConfig,
          network: net,
          system: sys,
          driveStats,
          autoStart,
          smbStatus,
          pid: process.pid,
          uptimeSeconds: Math.floor(process.uptime()),
          agentDir: __dirname,
          bundleVersion: manifest.version,
          bundleFileCount: manifest.fileCount,
          lastClipboard: clipboardBridge.getLastSnapshot(),
          logs: recentLogs,
        });
      }
      if (pathname === '/panel-api/smb-enable' && req.method === 'POST') {
        const result = await enableLocalSmbSharing({
          getSystemPathsAndDrives,
          getConfig: () => config,
          saveConfig: async (next) => { config = await saveConfig(next); return config; },
        });
        await getCachedSmbStatus(true);
        addLog('SMB-ON', result.shares.map((s) => s.share).join(','), 200, '127.0.0.1');
        return sendJson(res, 200, result);
      }
      if (pathname === '/panel-api/smb-disable' && req.method === 'POST') {
        const result = await disableLocalSmbSharing({
          getConfig: () => config,
          saveConfig: async (next) => { config = await saveConfig(next); return config; },
        });
        await getCachedSmbStatus(true);
        addLog('SMB-OFF', 'DC_*', 200, '127.0.0.1');
        return sendJson(res, 200, result);
      }
      if (pathname === '/panel-api/mount-peer-smb' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const peerHost = String(body.host || '').trim();
        const peers = Array.isArray(config.peers) ? config.peers : [];
        const peer = peerHost
          ? peers.find((p) => p.host.toLowerCase() === peerHost.toLowerCase() || (p.name && p.name.toLowerCase() === peerHost.toLowerCase()))
          : peers[0];
        if (!peer) {
          return sendJson(res, 400, { error: '当前没有已配对的远程电脑，请先连接或部署对方电脑' });
        }

        // 1. Fetch peer's SMB info (or auto-trigger peer SMB enable if requested)
        const smbInfoRes = await fetch(`http://${peer.host}:${peer.port || 3848}/agent/smb-info`, {
          headers: { 'X-Agent-Token': peer.token },
        });
        let smbInfo = await smbInfoRes.json().catch(() => ({}));
        if (!smbInfo.ready || !smbInfo.smbPassword) {
          if (body.autoEnablePeer !== false) {
            const enRes = await fetch(`http://${peer.host}:${peer.port || 3848}/agent/smb-enable`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Agent-Token': peer.token },
              body: '{}',
            });
            const enData = await enRes.json().catch(() => ({}));
            if (enRes.ok && enData.ok) {
              const retryRes = await fetch(`http://${peer.host}:${peer.port || 3848}/agent/smb-info`, {
                headers: { 'X-Agent-Token': peer.token },
              });
              smbInfo = await retryRes.json().catch(() => ({}));
            } else {
              return sendJson(res, 400, {
                error: enData.error || `请先在对方电脑 (${peer.name || peer.host}) 上点击一次「开启本机 SMB 共享」授权`,
              });
            }
          } else {
            return sendJson(res, 400, { error: `对方 (${peer.name || peer.host}) 尚未开启 SMB 共享` });
          }
        }

        // 2. Mount all peer SMB full-disk shares onto THIS PC with real remote disk capacity!
        const localMount = await mountPeerSmbDrives({
          peerName: smbInfo.nodeName || peer.name || peer.host,
          host: peer.host,
          smbUser: smbInfo.smbUser,
          smbPassword: smbInfo.smbPassword,
          shares: smbInfo.shares,
          removeWebDav: true,
        });
        addLog('SMB-MNT', `${peer.name || peer.host} -> ${localMount.mounted.map((m) => m.localDrive + ':').join(',')}`, 200, '127.0.0.1');

        // 3. Mutual reverse SMB mount: if THIS PC has SMB enabled, tell peer to mount THIS PC's drives too!
        let mutualMounted = null;
        if (body.mutual !== false) {
          const mySmb = await getLocalSmbShares();
          if (mySmb.ready && config.smbPassword) {
            const netInfo = getNetworkAddresses();
            const myHost = netInfo.tailscale[0]?.ip || netInfo.lan[0]?.ip || netInfo.hostname;
            try {
              const revRes = await fetch(`http://${peer.host}:${peer.port || 3848}/agent/mount-master-smb`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Agent-Token': peer.token },
                body: JSON.stringify({
                  peerName: config.nodeName,
                  host: myHost,
                  smbUser: config.smbUser || SMB_USERNAME,
                  smbPassword: config.smbPassword,
                  shares: mySmb.shares,
                }),
              });
              if (revRes.ok) mutualMounted = await revRes.json().catch(() => null);
            } catch {}
          }
        }

        return sendJson(res, 200, {
          ...localMount,
          mutualMounted,
          message: mutualMounted?.ok
            ? `${localMount.message}；对端也已双向挂载本机硬盘！`
            : localMount.message,
        });
      }
      if (pathname === '/panel-api/deploy-target' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await deployOrUpdateTarget({
          agentDir: __dirname,
          rawTarget: body.target || body.host || '',
          sshUserOverride: body.sshUser || '',
          targetPortOverride: Number(body.port || 3848),
          targetTokenOverride: body.token || '',
          mountAsDrive: body.mountDrive || '',
          getConfig: () => config,
          saveConfig: async (next) => { config = await saveConfig(next); return config; },
          getNetworkAddresses,
          getSystemPathsAndDrives,
          onLog: addLog,
        });
        return sendJson(res, 200, result);
      }
      if (pathname === '/panel-api/push-all-updates' && req.method === 'POST') {
        const peers = Array.isArray(config.peers) ? [...config.peers] : [];
        if (peers.length === 0) {
          return sendJson(res, 400, { error: '当前暂无已配对的远程电脑，请先填入目标 Tailscale 地址部署一次' });
        }
        const results = [];
        for (const p of peers) {
          try {
            const r = await deployOrUpdateTarget({
              agentDir: __dirname,
              rawTarget: `${p.host}:${p.port || 3848}`,
              targetTokenOverride: p.token || '',
              getConfig: () => config,
              saveConfig: async (next) => { config = await saveConfig(next); return config; },
              getNetworkAddresses,
              getSystemPathsAndDrives,
              onLog: addLog,
            });
            results.push({ name: p.name || p.host, host: p.host, ok: r.ok && r.mode !== 'bootstrap-needed', mode: r.mode, message: r.message });
          } catch (err) {
            results.push({ name: p.name || p.host, host: p.host, ok: false, message: err.message });
          }
        }
        const okCount = results.filter((x) => x.ok).length;
        return sendJson(res, 200, {
          ok: okCount > 0,
          okCount,
          total: results.length,
          results,
          message: `已推送更新：${okCount}/${results.length} 台在线电脑更新完成并重启`,
        });
      }
      if (pathname === '/panel-api/pull-update' && req.method === 'POST') {
        const result = await checkAndPullFromMaster({
          agentDir: __dirname,
          getConfig: () => config,
          saveConfig: async (next) => { config = await saveConfig(next); return config; },
          onLog: addLog,
          autoRestart: true,
        });
        return sendJson(res, 200, result);
      }
      if (pathname === '/panel-api/bootstrap-command' && req.method === 'GET') {
        const net = getNetworkAddresses();
        const masterHost = net.tailscale[0]?.ip || net.lan[0]?.ip || net.hostname;
        const manifest = await buildBundleManifest(__dirname);
        const mountDrive = String(urlObj.searchParams.get('mountDrive') || '').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1);
        const qs = new URLSearchParams({
          t: config.token,
          master: `${masterHost}:${config.port}`,
          masterName: config.nodeName,
        });
        if (mountDrive) qs.set('mountDrive', mountDrive);
        const bootstrapUrl = `http://${masterHost}:${config.port}/bootstrap/install.ps1?${qs.toString()}`;
        return sendJson(res, 200, {
          ok: true,
          bundleVersion: manifest.version,
          bootstrapUrl,
          oneLineCmd: `irm "${bootstrapUrl}" | iex`,
        });
      }
      if (pathname === '/panel-api/config' && req.method === 'PUT') {
        const body = await readJsonBody(req);
        const portChanged = Number(body.port || config.port) !== config.port || (body.bindHost && body.bindHost !== config.bindHost);
        config = await saveConfig({
          ...config,
          nodeName: String(body.nodeName || config.nodeName).trim() || os.hostname(),
          port: Math.max(1024, Math.min(65535, Number(body.port || config.port))),
          bindHost: String(body.bindHost || config.bindHost).trim() || '0.0.0.0',
          token: String(body.token || config.token).trim() || config.token,
          allowWrite: body.allowWrite !== undefined ? Boolean(body.allowWrite) : config.allowWrite,
          allowTerminal: body.allowTerminal !== undefined ? Boolean(body.allowTerminal) : config.allowTerminal,
          allowAllDrives: body.allowAllDrives !== undefined ? Boolean(body.allowAllDrives) : config.allowAllDrives,
          webdavEnabled: body.webdavEnabled !== undefined ? Boolean(body.webdavEnabled) : config.webdavEnabled,
          clipboardSync: body.clipboardSync !== undefined ? Boolean(body.clipboardSync) : config.clipboardSync,
          allowedRoots: Array.isArray(body.allowedRoots) ? body.allowedRoots.filter(Boolean) : config.allowedRoots,
        });
        sendJson(res, 200, { ok: true, config, restarting: portChanged });
        if (portChanged) {
          setTimeout(() => restartHttpListener(), 300);
        }
        return;
      }
      if (pathname === '/panel-api/export-mount-bat' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const drive = String(body.drive || 'Y').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1) || 'Y';
        const net = getNetworkAddresses();
        const sys = await getSystemPathsAndDrives();
        const bestHost = body.host || net.tailscale[0]?.ip || net.lan[0]?.ip || net.hostname;
        const safeNode = String(config.nodeName || os.hostname()).replace(/[<>:"/\\|?*]/g, '_');
        const batContent = buildMountBatScript({
          nodeName: config.nodeName,
          host: bestHost,
          port: config.port,
          token: config.token,
          driveLetter: drive,
        });
        const outDir = sys.desktop && existsSync(sys.desktop) ? sys.desktop : __dirname;
        const outFile = path.join(outDir, `挂载_${safeNode}_为${drive}盘.bat`);
        await fs.writeFile(outFile, batContent, 'utf8');
        return sendJson(res, 200, {
          ok: true,
          filePath: outFile,
          davUrl: `http://${bestHost}:${config.port}/dav`,
        });
      }
      // Mount a paired remote peer directly onto THIS PC via temp script (ZERO Desktop .bat clutter!)
      if (pathname === '/panel-api/mount-peer' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const drive = String(body.drive || 'Y').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1) || 'Y';
        const peerHost = String(body.host || '').trim();
        const peers = Array.isArray(config.peers) ? config.peers : [];
        const peer = peerHost
          ? peers.find((p) => p.host.toLowerCase() === peerHost.toLowerCase() || (p.name && p.name.toLowerCase() === peerHost.toLowerCase()))
          : peers[0];
        if (!peer) {
          return sendJson(res, 400, { error: '当前没有已配对的远程电脑，请先连接或部署对方电脑' });
        }
        const batContent = buildMountBatScript({
          nodeName: peer.name || peer.host,
          host: peer.host,
          port: peer.port || 3848,
          token: peer.token,
          driveLetter: drive,
        });
        const tmpBat = path.join(os.tmpdir(), `dc-webdav-${crypto.randomBytes(4).toString('hex')}.bat`);
        await fs.writeFile(tmpBat, batContent, 'utf8');
        if (body.runNow !== false) {
          const escFile = tmpBat.replace(/'/g, "''");
          runPowerShell(`Start-Process -FilePath 'cmd.exe' -ArgumentList '/c "${escFile}"' -Wait; Remove-Item '${escFile}' -Force -ErrorAction SilentlyContinue`, 90000).catch(() => {});
        }
        return sendJson(res, 200, {
          ok: true,
          peerName: peer.name || peer.host,
          host: peer.host,
          drive,
          message: `正在后台挂载 ${peer.name || peer.host} 为本机 ${drive}:\\（不生成桌面脚本）`,
        });
      }
      if (pathname === '/panel-api/mount-script' && req.method === 'GET') {
        const drive = String(urlObj.searchParams.get('drive') || 'Y').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1) || 'Y';
        const net = getNetworkAddresses();
        const bestHost = net.tailscale[0]?.ip || net.lan[0]?.ip || net.hostname;
        const safeNode = String(config.nodeName || os.hostname()).replace(/[<>:"/\\|?*]/g, '_');
        const batContent = buildMountBatScript({
          nodeName: config.nodeName,
          host: bestHost,
          port: config.port,
          token: config.token,
          driveLetter: drive,
        });
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`挂载_${safeNode}_为${drive}盘.bat`)}`,
        });
        return res.end(batContent);
      }
      if (pathname === '/panel-api/peers' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const host = String(body.host || '').trim();
        const port = Number(body.port || 3848);
        const token = String(body.token || '').trim();
        if (!host || !token) return sendJson(res, 400, { error: '请填写对端主机与密钥' });

        // Test peer connectivity
        const infoRes = await fetch(`http://${host}:${port}/agent/info`, {
          headers: { 'X-Agent-Token': token },
        });
        const infoData = await infoRes.json().catch(() => ({}));
        if (!infoRes.ok) return sendJson(res, 400, { error: infoData.error || '无法连接对端节点' });

        const peerName = String(body.name || infoData.nodeName || host).trim();
        const peers = (config.peers || []).filter((p) => !(p.host === host && Number(p.port) === port));
        peers.push({ name: peerName, host, port, token });
        config = await saveConfig({ ...config, peers, clipboardSync: true });

        // Optionally trigger mutual reverse pairing so both PCs sync bidirectionally in 1 click!
        const net = getNetworkAddresses();
        const myHost = net.tailscale[0]?.ip || net.lan[0]?.ip || net.hostname;
        if (body.mutual !== false && myHost) {
          fetch(`http://${host}:${port}/agent/pair-peer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Agent-Token': token },
            body: JSON.stringify({
              name: config.nodeName,
              host: myHost,
              port: config.port,
              token: config.token,
            }),
          }).catch(() => {});
        }

        return sendJson(res, 200, { ok: true, peers: config.peers, peerInfo: infoData });
      }
      if (pathname === '/panel-api/peers' && req.method === 'DELETE') {
        const host = urlObj.searchParams.get('host') || '';
        config = await saveConfig({
          ...config,
          peers: (config.peers || []).filter((p) => p.host !== host),
        });
        return sendJson(res, 200, { ok: true, peers: config.peers });
      }
      if (pathname === '/panel-api/regenerate-token' && req.method === 'POST') {
        config = await saveConfig({
          ...config,
          token: crypto.randomBytes(18).toString('base64url'),
        });
        return sendJson(res, 200, { ok: true, token: config.token });
      }
      if (pathname === '/panel-api/autostart' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const autoStart = await setAutoStart(Boolean(body.enabled));
        cachedAutoStart = autoStart;
        return sendJson(res, 200, { ok: true, autoStart });
      }
      if (pathname === '/panel-api/shutdown' && req.method === 'POST') {
        sendJson(res, 200, { ok: true });
        setTimeout(() => process.exit(0), 250);
        return;
      }
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // Remote Agent API (Token Authenticated!)
  if (pathname.startsWith('/agent/')) {
    if (!checkRemoteAuth(req, urlObj)) {
      addLog(req.method, pathname, 401, req.socket?.remoteAddress);
      return sendJson(res, 401, { error: '访问密钥 Token 无效，请在远程节点面板中核对密钥' });
    }

    try {
      if (pathname === '/agent/info' && req.method === 'GET') {
        const net = getNetworkAddresses();
        const sys = await getSystemPathsAndDrives();
        addLog('GET', '/agent/info', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, {
          ok: true,
          nodeName: config.nodeName,
          hostname: os.hostname(),
          platform: process.platform,
          allowWrite: config.allowWrite,
          allowTerminal: config.allowTerminal,
          allowAllDrives: config.allowAllDrives,
          clipboardSync: config.clipboardSync,
          peerCount: (config.peers || []).length,
          network: net,
          system: sys,
        });
      }

      if (pathname === '/agent/pair-peer' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const host = String(body.host || '').trim();
        const port = Number(body.port || 3848);
        const token = String(body.token || '').trim();
        if (!host || !token) return sendJson(res, 400, { error: '参数缺失' });
        const peers = (config.peers || []).filter((p) => !(p.host === host && Number(p.port) === port));
        peers.push({ name: String(body.name || host), host, port, token });
        config = await saveConfig({ ...config, peers, clipboardSync: true });
        addLog('POST', '/agent/pair-peer', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { ok: true, peerCount: peers.length });
      }

      // Auto-callback from newly bootstrapped target PC -> pairs clipboard + registers into DeskCraft + auto-mounts SMB!
      if (pathname === '/agent/pair-callback' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const remoteIp = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
        const host = String(body.host || remoteIp).trim();
        const port = Number(body.port || 3848);
        const token = String(body.token || '').trim();
        const nodeName = String(body.nodeName || host).trim();
        if (!host || !token) return sendJson(res, 400, { error: '回连参数缺失' });

        const peers = (config.peers || []).filter((p) => !(p.host.toLowerCase() === host.toLowerCase() && Number(p.port) === port));
        peers.push({
          name: nodeName,
          host,
          port,
          token,
          installDir: String(body.installDir || ''),
          bundleVersion: String(body.bundleVersion || ''),
        });
        config = await saveConfig({ ...config, peers, clipboardSync: true });
        syncRemoteToMainDeskCraft({ name: nodeName, host, port, token }).catch(() => {});

        // If target PC already enabled SMB during install, auto-mount its full-disk SMB drives on THIS PC too!
        if (body.smbReady && body.smbPassword && Array.isArray(body.smbShares) && body.smbShares.length > 0) {
          mountPeerSmbDrives({
            peerName: nodeName,
            host,
            smbUser: body.smbUser || SMB_USERNAME,
            smbPassword: body.smbPassword,
            shares: body.smbShares,
            removeWebDav: true,
          }).catch(() => {});
        }
        addLog('PAIR-CB', `${nodeName} (${host}:${port})`, 200, remoteIp);
        return sendJson(res, 200, { ok: true, peerCount: peers.length });
      }

      // Token-authenticated SMB full-disk sharing info & remote mount coordination
      if (pathname === '/agent/smb-info' && req.method === 'GET') {
        const status = await getLocalSmbShares();
        return sendJson(res, 200, {
          ok: true,
          ready: Boolean(status.ready && config.smbPassword),
          nodeName: config.nodeName,
          smbUser: config.smbUser || SMB_USERNAME,
          smbPassword: status.ready ? config.smbPassword : '',
          shares: status.shares,
        });
      }

      if (pathname === '/agent/smb-enable' && req.method === 'POST') {
        const result = await enableLocalSmbSharing({
          getSystemPathsAndDrives,
          getConfig: () => config,
          saveConfig: async (next) => { config = await saveConfig(next); return config; },
        });
        addLog('SMB-ON', `remote req -> ${result.shares.map((s) => s.share).join(',')}`, 200, req.socket?.remoteAddress);
        return sendJson(res, 200, result);
      }

      if (pathname === '/agent/mount-master-smb' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await mountPeerSmbDrives({
          peerName: body.peerName || body.host,
          host: body.host,
          smbUser: body.smbUser || SMB_USERNAME,
          smbPassword: body.smbPassword,
          shares: body.shares || [],
          removeWebDav: true,
        });
        addLog('SMB-MNT', `master ${body.peerName || body.host} -> ${result.mounted.map((m) => m.localDrive + ':').join(',')}`, 200, req.socket?.remoteAddress);
        return sendJson(res, 200, result);
      }

      // Live Remote Self-Update Endpoint -> receives updated bundle from Master PC and hot-restarts silently!
      if (pathname === '/agent/self-update' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await applySelfUpdate({
          agentDir: __dirname,
          files: body.files || [],
          masterPeer: body.masterPeer || null,
          getConfig: () => config,
          saveConfig: async (next) => { config = await saveConfig(next); return config; },
        });
        addLog('SELF-UPD', `v${result.version} (${result.updatedCount} files)`, 200, req.socket?.remoteAddress);
        sendJson(res, 200, result);
        if (body.restart !== false) {
          scheduleSilentHotRestart(__dirname, 700);
        }
        return;
      }

      if (pathname === '/agent/clipboard' && req.method === 'GET') {
        return sendJson(res, 200, {
          enabled: config.clipboardSync,
          snapshot: clipboardBridge.getLastSnapshot(),
        });
      }

      if (pathname === '/agent/clipboard' && req.method === 'POST') {
        if (!config.clipboardSync) {
          return sendJson(res, 200, { ok: false, reason: 'clipboard sync paused' });
        }
        const body = await readJsonBody(req);
        const result = clipboardBridge.applyIncoming(body);
        if (result.applied) {
          addLog('←CLIP', `${body.from || 'peer'} (${body.kind})`, 200, req.socket?.remoteAddress);
        }
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (pathname === '/agent/terminal/exec' && req.method === 'POST') {
        if (!config.allowTerminal) {
          return sendJson(res, 403, { error: '该远程节点已关闭远程终端权限，请在托盘面板开启' });
        }
        const body = await readJsonBody(req);
        addLog('TERM', String(body.command || '').slice(0, 36), 200, req.socket?.remoteAddress);
        return execRemoteCommand(req, res, body);
      }

      if (pathname === '/agent/terminal/kill' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = killRemoteCommand(body.sessionId || 'default');
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (pathname === '/agent/browse' && req.method === 'GET') {
        const target = urlObj.searchParams.get('path') || '';
        const data = await browseDirectories(target);
        addLog('GET', '/agent/browse', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, data);
      }

      if (pathname === '/agent/scan' && req.method === 'GET') {
        const root = urlObj.searchParams.get('root') || '';
        const subPath = urlObj.searchParams.get('subPath') || '';
        const data = await scanDirectory(root, subPath);
        addLog('GET', `/agent/scan`, 200, req.socket?.remoteAddress);
        return sendJson(res, 200, data);
      }

      if (pathname === '/agent/deep-search' && req.method === 'GET') {
        const root = urlObj.searchParams.get('root') || '';
        const q = urlObj.searchParams.get('q') || '';
        const category = urlObj.searchParams.get('category') || 'all';
        const searchContent = urlObj.searchParams.get('content') === '1';
        const results = await deepSearchInRoot(root, { q, category, searchContent });
        addLog('GET', '/agent/deep-search', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { results });
      }

      if (pathname === '/agent/text' && req.method === 'GET') {
        const filePath = urlObj.searchParams.get('path') || '';
        if (!isPathAllowed(filePath)) return sendJson(res, 403, { error: '无权访问该路径' });
        const st = await fs.stat(filePath);
        const MAX_BYTES = 2 * 1024 * 1024;
        const readSize = Math.min(st.size, MAX_BYTES);
        const fd = await fs.open(filePath, 'r');
        try {
          const buf = Buffer.alloc(readSize);
          const { bytesRead } = await fd.read(buf, 0, readSize, 0);
          addLog('GET', '/agent/text', 200, req.socket?.remoteAddress);
          return sendJson(res, 200, {
            content: buf.subarray(0, bytesRead).toString('utf8'),
            truncated: st.size > MAX_BYTES,
            size: st.size,
            mtimeMs: st.mtimeMs,
          });
        } finally {
          await fd.close();
        }
      }

      if (pathname === '/agent/stream' && req.method === 'GET') {
        const filePath = urlObj.searchParams.get('path') || '';
        if (!isPathAllowed(filePath) || !existsSync(filePath)) {
          res.writeHead(404);
          return res.end();
        }
        return streamFile(req, res, filePath);
      }

      if (pathname === '/agent/write' && req.method === 'POST') {
        if (!config.allowWrite) return sendJson(res, 403, { error: '远程节点当前为只读模式，请在节点面板开启写入权限' });
        const body = await readJsonBody(req);
        if (!isPathAllowed(body.targetPath)) return sendJson(res, 403, { error: '无权修改该路径' });
        await fs.writeFile(body.targetPath, String(body.content ?? ''), 'utf8');
        const st = await fs.stat(body.targetPath);
        addLog('POST', '/agent/write', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { ok: true, size: st.size, mtimeMs: st.mtimeMs });
      }

      if (pathname === '/agent/write-binary' && req.method === 'POST') {
        if (!config.allowWrite) return sendJson(res, 403, { error: '远程节点当前为只读模式' });
        const body = await readJsonBody(req);
        if (!isPathAllowed(body.targetPath)) return sendJson(res, 403, { error: '无权修改该路径' });
        const buf = Buffer.from(String(body.base64 || ''), 'base64');
        await fs.writeFile(body.targetPath, buf);
        const st = await fs.stat(body.targetPath);
        addLog('POST', '/agent/write-binary', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { ok: true, size: st.size, mtimeMs: st.mtimeMs });
      }

      if (pathname === '/agent/create' && req.method === 'POST') {
        if (!config.allowWrite) return sendJson(res, 403, { error: '远程节点当前为只读模式' });
        const body = await readJsonBody(req);
        if (!isPathAllowed(body.parentDir)) return sendJson(res, 403, { error: '无权在此目录创建文件' });
        let clean = String(body.fileName || '').replace(/[<>:"/\\|?*]/g, '').trim();
        if (!clean) return sendJson(res, 400, { error: '文件名不能为空' });
        if (!path.extname(clean)) clean = `${clean}.txt`;
        const full = path.join(body.parentDir, clean);
        if (existsSync(full)) return sendJson(res, 400, { error: '同名文件已存在' });
        await fs.writeFile(full, String(body.content || ''), 'utf8');
        const st = await fs.stat(full);
        addLog('POST', '/agent/create', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { path: full, name: clean, ext: path.extname(clean).toLowerCase(), size: st.size, mtimeMs: st.mtimeMs });
      }

      if (pathname === '/agent/rename' && req.method === 'POST') {
        if (!config.allowWrite) return sendJson(res, 403, { error: '远程节点当前为只读模式' });
        const body = await readJsonBody(req);
        if (!isPathAllowed(body.itemPath)) return sendJson(res, 403, { error: '无权修改该路径' });
        const clean = String(body.newName || '').replace(/[<>:"/\\|?*]/g, '').trim();
        if (!clean) return sendJson(res, 400, { error: '新名称不能为空' });
        const nextPath = path.join(path.dirname(body.itemPath), clean);
        if (existsSync(nextPath)) return sendJson(res, 400, { error: '目标名称已存在' });
        await fs.rename(body.itemPath, nextPath);
        addLog('POST', '/agent/rename', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { path: nextPath, name: clean });
      }
    } catch (err) {
      addLog(req.method, pathname, 500, req.socket?.remoteAddress);
      return sendJson(res, 500, { error: err.message });
    }
  }

  sendJson(res, 404, { error: 'Not Found' });
}

function startHttpListener(retryCount = 0) {
  server = http.createServer(handleRequest);
  // Keep WebDAV / Explorer HTTP/1.1 connections warm & disable Nagle delay for instant browsing
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  server.on('connection', (socket) => {
    try { socket.setNoDelay(true); } catch {}
  });
  server.on('error', (err) => {
    if (err?.code === 'EADDRINUSE' && retryCount < 6) {
      setTimeout(() => startHttpListener(retryCount + 1), 500);
    } else {
      console.error('[DeskCraft Remote Agent] fatal listen error:', err.message);
      process.exit(1);
    }
  });
  server.listen(config.port, config.bindHost, () => {
    clipboardBridge.start();
    // Warm caches asynchronously so first /panel-api/status responds in <10ms!
    getCachedSmbStatus(true).catch(() => {});
    getCachedAutoStart(true).catch(() => {});
    getSystemPathsAndDrives().catch(() => {});
    console.log(`[DeskCraft Remote Agent] "${config.nodeName}" listening on http://${config.bindHost}:${config.port}`);
    console.log(`[DeskCraft Control Panel] http://127.0.0.1:${config.port}/panel`);
  });
}

function restartHttpListener() {
  if (!server) return startHttpListener();
  server.close(() => startHttpListener());
}

startHttpListener();

// Child nodes (non-dev-repo installs) automatically check Master PC for updates on startup (after 6s) and every 15 minutes
const isMasterDevRepo = existsSync(path.join(__dirname, '..', '.git'));
if (!isMasterDevRepo && config.autoSyncFromMaster && config.updateSource?.host) {
  const runAutoSync = () => {
    if (!config.autoSyncFromMaster || !config.updateSource?.host) return;
    checkAndPullFromMaster({
      agentDir: __dirname,
      getConfig: () => config,
      saveConfig: async (next) => { config = await saveConfig(next); return config; },
      onLog: addLog,
      autoRestart: true,
    }).catch(() => {});
  };
  setTimeout(runAutoSync, 6000);
  setInterval(runAutoSync, 15 * 60 * 1000).unref();
}
