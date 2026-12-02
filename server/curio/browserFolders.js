/**
 * Curio Real Browser Bookmark Folder Manager
 * Directly inspects and edits real Google Chrome / Microsoft Edge `Bookmarks` folder trees:
 *   - Read full nested folder hierarchy & items
 *   - Create / rename / delete real browser folders
 *   - Move bookmarks between real browser folders
 *   - One-click mirror or organize virtual categories into real browser folders
 *   - Automatic safety backup (.Bookmarks.bak) + MD5 checksum + 1-click restore
 *   - Supports both live Extension Bridge (no browser close) and direct file write (when browser closed)
 */
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { store, normalizeUrl, extractDomain } from './store.js';
import { isValidHttpUrl } from './scraper.js';
import { browserSync } from './browserSync.js';
import { buildReorganizedBookmarksData, buildUnifiedBookmarksData } from './bookmarkReorg.js';
import { cleanBookmarkTitlesInRoots } from './bookmarkTitleCleaner.js';
import { hasCachedPreviewSync, pickViewportForUrl } from './preview.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKUP_DIR = path.resolve(__dirname, '../../data/backups');

const BROWSER_META = {
  chrome: {
    id: 'chrome',
    name: 'Google Chrome',
    processName: 'chrome.exe',
    getUserDataDir: () => {
      if (process.platform === 'win32') {
        return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Google', 'Chrome', 'User Data');
      }
      if (process.platform === 'darwin') {
        return path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome');
      }
      return path.join(os.homedir(), '.config', 'google-chrome');
    },
  },
  edge: {
    id: 'edge',
    name: 'Microsoft Edge',
    processName: 'msedge.exe',
    getUserDataDir: () => {
      if (process.platform === 'win32') {
        return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Microsoft', 'Edge', 'User Data');
      }
      if (process.platform === 'darwin') {
        return path.join(os.homedir(), 'Library', 'Application Support', 'Microsoft Edge');
      }
      return path.join(os.homedir(), '.config', 'microsoft-edge');
    },
  },
};

const ROOT_LABELS = {
  bookmark_bar: '书签栏',
  other: '其他书签',
  synced: '移动设备书签',
};

function isoToWebkit(iso) {
  const ms = iso ? new Date(iso).getTime() : Date.now();
  const safeMs = Number.isNaN(ms) ? Date.now() : ms;
  return String((safeMs + 11644473600000) * 1000);
}

function webkitToIso(raw) {
  const num = Number(raw);
  if (!num || Number.isNaN(num)) return new Date().toISOString();
  const ms = Math.floor(num / 1000) - 11644473600000;
  if (ms > 946684800000 && ms < 4102444800000) return new Date(ms).toISOString();
  return new Date().toISOString();
}

function computeChromiumChecksum(roots) {
  const md5 = crypto.createHash('md5');
  function updateNode(node) {
    if (!node) return;
    md5.update(String(node.id || ''), 'utf8');
    md5.update(Buffer.from(String(node.name || ''), 'utf16le'));
    if (node.type === 'url') {
      md5.update('url', 'utf8');
      md5.update(String(node.url || ''), 'utf8');
    } else {
      md5.update('folder', 'utf8');
      if (Array.isArray(node.children)) {
        for (const child of node.children) updateNode(child);
      }
    }
  }
  updateNode(roots.bookmark_bar);
  updateNode(roots.other);
  updateNode(roots.synced);
  return md5.digest('hex');
}

function findMaxNodeId(roots) {
  let maxId = 10;
  function walk(node) {
    if (!node) return;
    const n = Number(node.id);
    if (!Number.isNaN(n) && n > maxId) maxId = n;
    if (Array.isArray(node.children)) {
      for (const c of node.children) walk(c);
    }
  }
  walk(roots.bookmark_bar);
  walk(roots.other);
  walk(roots.synced);
  return maxId;
}

async function isBrowserRunning(browserId) {
  const meta = BROWSER_META[browserId];
  if (!meta) return false;
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync('tasklist', ['/FO', 'CSV', '/NH'], { timeout: 4000, windowsHide: true });
      return stdout.toLowerCase().includes(`"${meta.processName}"`);
    }
  } catch {
    // ignore
  }
  return false;
}

function resolveBrowserBookmarksPath(browserId) {
  const meta = BROWSER_META[browserId];
  if (!meta) throw new Error(`不支持的浏览器: ${browserId}`);
  const profile = store.getSyncConfig().connections?.[browserId]?.profile || 'Default';
  const filePath = path.join(meta.getUserDataDir(), profile, 'Bookmarks');
  if (!fsSync.existsSync(filePath)) {
    throw new Error(`未找到 ${meta.name} (${profile}) 的本地书签文件`);
  }
  return { meta, profile, filePath };
}

function isBridgeOnline(browserId) {
  const hb = browserSync.bridgeHeartbeats?.[browserId];
  return Boolean(hb && Date.now() - hb.lastSeen < 20000);
}

function findFolderById(roots, folderId) {
  const target = String(folderId || '');
  if (roots[target]) {
    return { node: roots[target], parent: null, rootKey: target };
  }
  for (const rootKey of ['bookmark_bar', 'other', 'synced']) {
    const rootNode = roots[rootKey];
    if (!rootNode) continue;
    if (String(rootNode.id) === target) {
      return { node: rootNode, parent: null, rootKey };
    }
    const stack = [{ node: rootNode, parent: null }];
    while (stack.length > 0) {
      const cur = stack.pop();
      for (const child of cur.node.children || []) {
        if (child.type === 'folder') {
          if (String(child.id) === target) {
            return { node: child, parent: cur.node, rootKey };
          }
          stack.push({ node: child, parent: cur.node });
        }
      }
    }
  }
  return null;
}

function isDescendant(possibleAncestor, targetId) {
  if (!possibleAncestor || !Array.isArray(possibleAncestor.children)) return false;
  for (const child of possibleAncestor.children) {
    if (String(child.id) === String(targetId)) return true;
    if (child.type === 'folder' && isDescendant(child, targetId)) return true;
  }
  return false;
}

async function listBrowserBackups(browserId) {
  try {
    const entries = await fs.readdir(BACKUP_DIR);
    const matched = entries
      .filter((n) => n.startsWith(`${browserId}-`) && n.endsWith('.Bookmarks.bak'))
      .sort()
      .reverse()
      .slice(0, 12);
    const out = [];
    for (const name of matched) {
      try {
        const st = await fs.stat(path.join(BACKUP_DIR, name));
        out.push({ name, size: st.size, createdAt: st.mtime.toISOString() });
      } catch {
        // ignore
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Read full real folder tree & items directly from Chrome or Edge Bookmarks JSON.
 */
export async function getBrowserBookmarkTree(browserId) {
  const { meta, profile, filePath } = resolveBrowserBookmarksPath(browserId);
  const running = await isBrowserRunning(browserId);
  const bridgeOnline = isBridgeOnline(browserId);
  const raw = await fs.readFile(filePath, 'utf8');
  const json = JSON.parse(raw);

  // Map existing Curio bookmarks by normalized URL so real view shows cached previews & tags!
  const curioByUrl = new Map();
  for (const bm of store.getBookmarks()) {
    const key = normalizeUrl(bm.url);
    if (key && !curioByUrl.has(key)) curioByUrl.set(key, bm);
  }

  const flatFolders = [];
  const items = [];

  function buildFolderNode(node, rootKey, parentPathParts, isRoot = false) {
    const displayName = isRoot ? ROOT_LABELS[rootKey] || node.name || rootKey : (node.name || '未命名文件夹').trim();
    const pathParts = isRoot ? [displayName] : [...parentPathParts, displayName];
    const folderPath = pathParts.join(' / ');
    const subfolders = [];
    let directCount = 0;
    let totalCount = 0;

    for (const child of node.children || []) {
      if (child.type === 'url' && isValidHttpUrl(child.url)) {
        directCount += 1;
        totalCount += 1;
        const curioBm = curioByUrl.get(normalizeUrl(child.url));
        const hasDiskPreview = hasCachedPreviewSync(child.url);
        const resolvedCover =
          curioBm?.coverImage ||
          (hasDiskPreview
            ? curioBm?.id
              ? `/api/curio/preview?id=${encodeURIComponent(curioBm.id)}`
              : `/api/curio/preview?url=${encodeURIComponent(child.url)}`
            : '');
        items.push({
          nodeId: String(child.id),
          guid: child.guid || '',
          folderId: String(node.id),
          rootKey,
          folderPath,
          title: (child.name || '').trim() || extractDomain(child.url) || child.url,
          url: child.url,
          domain: extractDomain(child.url),
          dateAdded: webkitToIso(child.date_added),
          curioId: curioBm?.id || null,
          virtualCategory: curioBm?.category || '',
          coverImage: resolvedCover,
          hasDiskPreview,
          aspectHint: curioBm?.aspectHint || pickViewportForUrl(child.url).aspectHint,
          favicon: curioBm?.favicon || `https://www.google.com/s2/favicons?domain=${extractDomain(child.url)}&sz=64`,
          healthStatus: curioBm?.healthStatus || 'unchecked',
        });
      } else if (child.type === 'folder') {
        const sub = buildFolderNode(child, rootKey, pathParts, false);
        subfolders.push(sub);
        totalCount += sub.totalCount;
      }
    }

    const folderObj = {
      id: String(node.id),
      rootKey,
      isRoot,
      name: displayName,
      path: folderPath,
      depth: pathParts.length - 1,
      directCount,
      totalCount,
      children: subfolders,
    };
    flatFolders.push({
      id: folderObj.id,
      rootKey,
      isRoot,
      name: folderObj.name,
      path: folderObj.path,
      depth: folderObj.depth,
      directCount: folderObj.directCount,
      totalCount: folderObj.totalCount,
    });
    return folderObj;
  }

  const roots = [];
  for (const rootKey of ['bookmark_bar', 'other', 'synced']) {
    const rNode = json.roots?.[rootKey];
    if (!rNode) continue;
    roots.push(buildFolderNode(rNode, rootKey, [], true));
  }

  const backups = await listBrowserBackups(browserId);

  return {
    browser: browserId,
    name: meta.name,
    profile,
    filePath,
    running,
    bridgeOnline,
    roots,
    flatFolders,
    items,
    totalBookmarks: items.length,
    totalFolders: flatFolders.filter((f) => !f.isRoot).length,
    backups,
  };
}

/**
 * Atomically mutate local Chrome/Edge Bookmarks JSON with safety backup + Chromium checksum.
 */
async function mutateBrowserBookmarksFile(browserId, { forceWhileRunning = false, closeBrowser = false }, mutatorFn) {
  const { meta, profile, filePath } = resolveBrowserBookmarksPath(browserId);

  let running = await isBrowserRunning(browserId);
  if (running && closeBrowser) {
    try {
      await execFileAsync('taskkill', ['/IM', meta.processName, '/T'], { timeout: 5000, windowsHide: true }).catch(() => {});
      for (let i = 0; i < 8; i += 1) {
        await new Promise((r) => setTimeout(r, 350));
        if (!(await isBrowserRunning(browserId))) break;
      }
      if (await isBrowserRunning(browserId)) {
        // Edge/Chrome background Startup Boost processes may ignore WM_CLOSE; force-close remaining
        await execFileAsync('taskkill', ['/F', '/IM', meta.processName, '/T'], { timeout: 5000, windowsHide: true }).catch(() => {});
        for (let i = 0; i < 6; i += 1) {
          await new Promise((r) => setTimeout(r, 300));
          if (!(await isBrowserRunning(browserId))) break;
        }
      }
      running = await isBrowserRunning(browserId);
    } catch {
      // ignore
    }
  }

  if (running && !forceWhileRunning) {
    const err = new Error(
      `${meta.name} 正在运行中：直接修改本地书签文件会被浏览器内存覆盖。请先关闭 ${meta.name}（或点击「关闭浏览器并保存」/ 安装实时同步扩展）。`
    );
    err.code = 'BROWSER_RUNNING';
    throw err;
  }

  // 1. Always create safety backup before mutating real browser bookmarks
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupName = `${browserId}-${profile}-${stamp}.Bookmarks.bak`;
  const backupPath = path.join(BACKUP_DIR, backupName);
  await fs.copyFile(filePath, backupPath);

  // 2. Parse, mutate, recompute official Chromium checksum, atomic write
  const raw = await fs.readFile(filePath, 'utf8');
  const json = JSON.parse(raw);
  const nextIdRef = { value: findMaxNodeId(json.roots) + 1 };

  const result = mutatorFn(json, nextIdRef);

  json.checksum = computeChromiumChecksum(json.roots);
  const tmpPath = `${filePath}.curio.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(json, null, 3), 'utf8');
  await fs.rename(tmpPath, filePath);

  // Refresh watcher & pull latest folder paths back into Curio
  const watchEntry = browserSync.watchers?.get(`${browserId}:${profile}`);
  if (watchEntry) {
    try {
      watchEntry.lastMtimeMs = (await fs.stat(filePath)).mtimeMs;
    } catch {}
  }
  await browserSync.pullBrowser(browserId, { silent: true }).catch(() => {});

  return { ok: true, mode: 'file', backupName, ...result };
}

export async function createRealBrowserFolder(browserId, { parentId = 'bookmark_bar', name, forceWhileRunning = false, closeBrowser = false }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('请输入新文件夹名称');

  if (isBridgeOnline(browserId)) {
    const op = await store.enqueueSyncOp({
      browser: browserId,
      op: 'create_folder',
      parentId: String(parentId),
      title: cleanName,
    });
    return { ok: true, mode: 'bridge', opId: op.id, message: `已通过实时扩展在浏览器创建文件夹「${cleanName}」` };
  }

  return mutateBrowserBookmarksFile(browserId, { forceWhileRunning, closeBrowser }, (json, nextIdRef) => {
    const parentInfo = findFolderById(json.roots, parentId);
    if (!parentInfo) throw new Error('目标父文件夹不存在');
    const parentNode = parentInfo.node;
    if (!Array.isArray(parentNode.children)) parentNode.children = [];
    const existing = parentNode.children.find((c) => c.type === 'folder' && c.name === cleanName);
    if (existing) throw new Error(`该目录下已存在名为「${cleanName}」的文件夹`);

    const nowWk = isoToWebkit();
    const created = {
      children: [],
      date_added: nowWk,
      date_last_used: '0',
      date_modified: nowWk,
      guid: crypto.randomUUID(),
      id: String(nextIdRef.value++),
      name: cleanName,
      type: 'folder',
    };
    parentNode.children.push(created);
    parentNode.date_modified = nowWk;
    return { folder: { id: created.id, name: created.name }, message: `已在浏览器真实收藏夹新建文件夹「${cleanName}」` };
  });
}

export async function renameRealBrowserFolder(browserId, { folderId, name, forceWhileRunning = false, closeBrowser = false }) {
  const cleanName = String(name || '').trim();
  if (!folderId || !cleanName) throw new Error('文件夹 ID 与新名称不能为空');

  if (isBridgeOnline(browserId)) {
    const op = await store.enqueueSyncOp({
      browser: browserId,
      op: 'rename_folder',
      nodeId: String(folderId),
      title: cleanName,
    });
    return { ok: true, mode: 'bridge', opId: op.id, message: `已通过实时扩展重命名为「${cleanName}」` };
  }

  return mutateBrowserBookmarksFile(browserId, { forceWhileRunning, closeBrowser }, (json) => {
    const info = findFolderById(json.roots, folderId);
    if (!info || !info.parent) throw new Error('不能重命名浏览器系统根目录（书签栏/其他书签）');
    info.node.name = cleanName;
    info.node.date_modified = isoToWebkit();
    return { message: `已将浏览器文件夹重命名为「${cleanName}」` };
  });
}

export async function deleteRealBrowserFolder(browserId, { folderId, moveChildrenToParent = true, forceWhileRunning = false, closeBrowser = false }) {
  if (!folderId) throw new Error('缺少要删除的文件夹 ID');

  if (isBridgeOnline(browserId)) {
    const op = await store.enqueueSyncOp({
      browser: browserId,
      op: 'delete_folder',
      nodeId: String(folderId),
      moveChildrenToParent: Boolean(moveChildrenToParent),
    });
    return { ok: true, mode: 'bridge', opId: op.id, message: '已通过实时扩展删除该浏览器文件夹' };
  }

  return mutateBrowserBookmarksFile(browserId, { forceWhileRunning, closeBrowser }, (json) => {
    const info = findFolderById(json.roots, folderId);
    if (!info || !info.parent) throw new Error('不能删除浏览器系统根目录（书签栏/其他书签）');
    const idx = info.parent.children.findIndex((c) => String(c.id) === String(folderId));
    if (idx === -1) throw new Error('文件夹不存在');

    const children = Array.isArray(info.node.children) ? info.node.children : [];
    info.parent.children.splice(idx, 1);
    if (moveChildrenToParent && children.length > 0) {
      info.parent.children.splice(idx, 0, ...children);
    }
    info.parent.date_modified = isoToWebkit();
    return {
      movedChildrenCount: moveChildrenToParent ? children.length : 0,
      message: moveChildrenToParent
        ? `已删除文件夹「${info.node.name}」，内部 ${children.length} 项已安全移至上级目录`
        : `已删除文件夹「${info.node.name}」及其内容`,
    };
  });
}

export async function moveRealBrowserBookmarks(browserId, { nodeIds = [], targetFolderId, forceWhileRunning = false, closeBrowser = false }) {
  const idList = Array.from(new Set((nodeIds || []).map((x) => String(x)).filter(Boolean)));
  if (idList.length === 0) throw new Error('请先勾选要移动的浏览器书签');
  if (!targetFolderId) throw new Error('请选择目标浏览器文件夹');

  if (isBridgeOnline(browserId)) {
    const op = await store.enqueueSyncOp({
      browser: browserId,
      op: 'move_bookmarks',
      nodeIds: idList,
      targetFolderId: String(targetFolderId),
    });
    return { ok: true, mode: 'bridge', opId: op.id, movedCount: idList.length, message: `已通过实时扩展移动 ${idList.length} 条书签` };
  }

  return mutateBrowserBookmarksFile(browserId, { forceWhileRunning, closeBrowser }, (json) => {
    const destInfo = findFolderById(json.roots, targetFolderId);
    if (!destInfo) throw new Error('目标文件夹不存在');
    const destFolder = destInfo.node;
    if (!Array.isArray(destFolder.children)) destFolder.children = [];

    const idSet = new Set(idList);
    const extracted = [];

    function extractNodes(folderNode) {
      if (!folderNode || !Array.isArray(folderNode.children)) return;
      const kept = [];
      for (const child of folderNode.children) {
        if (idSet.has(String(child.id))) {
          if (child.type === 'folder' && (String(child.id) === String(destFolder.id) || isDescendant(child, destFolder.id))) {
            kept.push(child);
            continue;
          }
          extracted.push(child);
          continue;
        }
        if (child.type === 'folder') extractNodes(child);
        kept.push(child);
      }
      folderNode.children = kept;
    }

    extractNodes(json.roots.bookmark_bar);
    extractNodes(json.roots.other);
    extractNodes(json.roots.synced);

    const nowWk = isoToWebkit();
    for (const node of extracted) {
      destFolder.children.push(node);
    }
    destFolder.date_modified = nowWk;

    return {
      movedCount: extracted.length,
      message: `已将 ${extracted.length} 项真实移动到浏览器文件夹「${destFolder.name || ROOT_LABELS[destInfo.rootKey]}」`,
    };
  });
}

/**
 * Apply Curio's virtual smart categories directly into real Chrome/Edge folders!
 * mode:
 *   - 'mirror': builds/refreshes a dedicated `Curio 智能分类` folder in bookmark_bar (leaves existing browser folders untouched)
 *   - 'reorganize-root': moves loose root-level bookmarks in bookmark_bar directly into real category folders
 */
export async function applyVirtualCategoriesToRealBrowser(
  browserId,
  { mode = 'mirror', forceWhileRunning = false, closeBrowser = false } = {}
) {
  const curioByUrl = new Map();
  for (const bm of store.getBookmarks()) {
    const key = normalizeUrl(bm.url);
    if (key) curioByUrl.set(key, bm);
  }

  return mutateBrowserBookmarksFile(browserId, { forceWhileRunning, closeBrowser }, (json, nextIdRef) => {
    const bar = json.roots.bookmark_bar;
    if (!bar) throw new Error('未找到浏览器书签栏');
    if (!Array.isArray(bar.children)) bar.children = [];

    const ensureFolder = (parent, folderName) => {
      if (!Array.isArray(parent.children)) parent.children = [];
      let found = parent.children.find((c) => c.type === 'folder' && c.name === folderName);
      if (!found) {
        const nowWk = isoToWebkit();
        found = {
          children: [],
          date_added: nowWk,
          date_last_used: '0',
          date_modified: nowWk,
          guid: crypto.randomUUID(),
          id: String(nextIdRef.value++),
          name: folderName,
          type: 'folder',
        };
        parent.children.push(found);
      }
      return found;
    };

    let organizedCount = 0;

    if (mode === 'reorganize-root') {
      const kept = [];
      for (const child of bar.children) {
        if (child.type === 'url' && isValidHttpUrl(child.url)) {
          const bm = curioByUrl.get(normalizeUrl(child.url));
          const catName = bm?.category || '未分类';
          const catFolder = ensureFolder(bar, catName);
          catFolder.children.push(child);
          catFolder.date_modified = isoToWebkit();
          organizedCount += 1;
        } else {
          kept.push(child);
        }
      }
      // Keep existing folders + newly created category folders (ensureFolder pushed new folders into bar.children)
      const createdFolders = bar.children.filter((c) => c.type === 'folder' && !kept.includes(c));
      bar.children = [...kept, ...createdFolders];
      bar.date_modified = isoToWebkit();
      return {
        organizedCount,
        message: `已将书签栏根目录 ${organizedCount} 条散落书签直接归入真实分类文件夹（原书签已备份）`,
      };
    }

    // Default safe 'mirror' mode: rebuild clean "Curio 智能分类" folder under bookmark_bar
    bar.children = bar.children.filter((c) => !(c.type === 'folder' && c.name === 'Curio 智能分类'));
    const curioRoot = ensureFolder(bar, 'Curio 智能分类');

    // Collect URLs that belong to this browser (or all bookmarks)
    const allUrls = [];
    const seen = new Set();
    function collect(node) {
      for (const child of node?.children || []) {
        if (child.type === 'url' && isValidHttpUrl(child.url)) {
          const k = normalizeUrl(child.url);
          if (!seen.has(k)) {
            seen.add(k);
            allUrls.push(child);
          }
        } else if (child.type === 'folder') {
          collect(child);
        }
      }
    }
    collect(json.roots.bookmark_bar);
    collect(json.roots.other);
    collect(json.roots.synced);

    for (const uNode of allUrls) {
      const bm = curioByUrl.get(normalizeUrl(uNode.url));
      const catName = bm?.category || '未分类';
      const catFolder = ensureFolder(curioRoot, catName);
      catFolder.children.push({
        date_added: uNode.date_added || isoToWebkit(),
        date_last_used: '0',
        guid: crypto.randomUUID(),
        id: String(nextIdRef.value++),
        name: uNode.name || bm?.title || uNode.url,
        type: 'url',
        url: uNode.url,
      });
      organizedCount += 1;
    }
    bar.date_modified = isoToWebkit();

    return {
      organizedCount,
      message: `已在书签栏生成「Curio 智能分类」真实文件夹镜像（包含 ${organizedCount} 条书签，原文件夹保持不动）`,
    };
  });
}

export async function smartReorganizeRealBrowser(browserId, { dryRun = false, forceWhileRunning = false, closeBrowser = false } = {}) {
  const { meta, filePath } = resolveBrowserBookmarksPath(browserId);
  if (dryRun) {
    const raw = await fs.readFile(filePath, 'utf8');
    const json = JSON.parse(raw);
    const { stats } = buildReorganizedBookmarksData(json);
    return { ok: true, dryRun: true, browser: browserId, name: meta.name, stats };
  }

  return mutateBrowserBookmarksFile(browserId, { forceWhileRunning, closeBrowser }, (json) => {
    const { data, stats } = buildReorganizedBookmarksData(json);
    json.roots = data.roots;
    return {
      stats,
      message: `已完成 ${meta.name} 智能整理：文件夹 ${stats.beforeFolders} → ${stats.afterFolders}，无损保留全部 ${stats.afterUnique} 条唯一书签（去重 ${stats.duplicatesRemovedCount} 条），已自动备份可随时一键还原`,
    };
  });
}

export async function cleanRealBrowserTitles(browserId, { dryRun = false, forceWhileRunning = false, closeBrowser = false } = {}) {
  const { meta, filePath } = resolveBrowserBookmarksPath(browserId);
  if (dryRun) {
    const json = JSON.parse(await fs.readFile(filePath, 'utf8'));
    const stats = cleanBookmarkTitlesInRoots(json.roots);
    return { ok: true, dryRun: true, browser: browserId, name: meta.name, stats };
  }

  return mutateBrowserBookmarksFile(browserId, { forceWhileRunning, closeBrowser }, (json) => {
    const stats = cleanBookmarkTitlesInRoots(json.roots);
    return {
      stats,
      message: `已完成 ${meta.name} 书签名称净化：共清理并重命名 ${stats.renamedCount} / ${stats.totalChecked} 条书签（已自动备份，可随时一键还原）`,
    };
  });
}

export async function restoreBrowserBackup(browserId, { backupName, forceWhileRunning = false, closeBrowser = false }) {
  const safeName = path.basename(String(backupName || ''));
  if (!safeName.startsWith(`${browserId}-`) || !safeName.endsWith('.Bookmarks.bak')) {
    throw new Error('无效的备份文件名');
  }
  const backupPath = path.join(BACKUP_DIR, safeName);
  if (!fsSync.existsSync(backupPath)) throw new Error('备份文件不存在');

  const { meta, profile, filePath } = resolveBrowserBookmarksPath(browserId);
  let running = await isBrowserRunning(browserId);
  if (running && closeBrowser) {
    await execFileAsync('taskkill', ['/IM', meta.processName, '/T'], { timeout: 5000, windowsHide: true }).catch(() => {});
    for (let i = 0; i < 8; i += 1) {
      await new Promise((r) => setTimeout(r, 350));
      if (!(await isBrowserRunning(browserId))) break;
    }
    if (await isBrowserRunning(browserId)) {
      await execFileAsync('taskkill', ['/F', '/IM', meta.processName, '/T'], { timeout: 5000, windowsHide: true }).catch(() => {});
      for (let i = 0; i < 6; i += 1) {
        await new Promise((r) => setTimeout(r, 300));
        if (!(await isBrowserRunning(browserId))) break;
      }
    }
    running = await isBrowserRunning(browserId);
  }
  if (running && !forceWhileRunning) {
    const err = new Error(`请先关闭 ${meta.name} 后再还原备份`);
    err.code = 'BROWSER_RUNNING';
    throw err;
  }

  await fs.copyFile(backupPath, filePath);
  const watchEntry = browserSync.watchers?.get(`${browserId}:${profile}`);
  if (watchEntry) {
    try { watchEntry.lastMtimeMs = (await fs.stat(filePath)).mtimeMs; } catch {}
  }
  await browserSync.pullBrowser(browserId, { silent: true }).catch(() => {});
  return { ok: true, message: `已成功还原 ${meta.name} 收藏夹到备份 ${safeName}` };
}

/**
 * Unify Microsoft Edge and Google Chrome into one identical, lossless bookmark tree:
 * - Takes the exact union of Edge ∪ Chrome bookmarks (zero loss)
 * - Reorganizes into the unified 7-pillar folder structure with V2 standardized titles
 * - Creates fresh safety backups for BOTH browsers before writing
 * - Writes identical structure + valid Chromium MD5 checksum to both Edge and Chrome
 */
export async function unifyRealBrowsers({ dryRun = false, forceWhileRunning = false, closeBrowser = false } = {}) {
  const edgeLoc = resolveBrowserBookmarksPath('edge');
  const chromeLoc = resolveBrowserBookmarksPath('chrome');

  const [edgeRaw, chromeRaw] = await Promise.all([
    fs.readFile(edgeLoc.filePath, 'utf8'),
    fs.readFile(chromeLoc.filePath, 'utf8'),
  ]);
  const edgeJson = JSON.parse(edgeRaw);
  const chromeJson = JSON.parse(chromeRaw);

  const { data: unifiedData, stats } = buildUnifiedBookmarksData(edgeJson, chromeJson);
  if (dryRun) {
    return { ok: true, dryRun: true, stats };
  }

  // Ensure BOTH browsers are closed (or close them cleanly if requested) BEFORE mutating either one
  for (const bId of ['edge', 'chrome']) {
    const meta = BROWSER_META[bId];
    let running = await isBrowserRunning(bId);
    if (running && closeBrowser) {
      await execFileAsync('taskkill', ['/IM', meta.processName, '/T'], { timeout: 5000, windowsHide: true }).catch(() => {});
      for (let i = 0; i < 8; i += 1) {
        await new Promise((r) => setTimeout(r, 350));
        if (!(await isBrowserRunning(bId))) break;
      }
      if (await isBrowserRunning(bId)) {
        await execFileAsync('taskkill', ['/F', '/IM', meta.processName, '/T'], { timeout: 5000, windowsHide: true }).catch(() => {});
        for (let i = 0; i < 6; i += 1) {
          await new Promise((r) => setTimeout(r, 300));
          if (!(await isBrowserRunning(bId))) break;
        }
      }
      running = await isBrowserRunning(bId);
    }
    if (running && !forceWhileRunning) {
      const err = new Error(
        `${meta.name} 正在运行中：请先关闭 Chrome 和 Edge（或勾选自动关闭浏览器）后再执行双端统一。`
      );
      err.code = 'BROWSER_RUNNING';
      throw err;
    }
  }

  const edgeRes = await mutateBrowserBookmarksFile('edge', { forceWhileRunning: true, closeBrowser: false }, (json) => {
    json.roots = JSON.parse(JSON.stringify(unifiedData.roots));
    return {};
  });
  const chromeRes = await mutateBrowserBookmarksFile('chrome', { forceWhileRunning: true, closeBrowser: false }, (json) => {
    json.roots = JSON.parse(JSON.stringify(unifiedData.roots));
    return {};
  });

  return {
    ok: true,
    stats,
    backups: {
      edge: edgeRes.backupName,
      chrome: chromeRes.backupName,
    },
    message: `已完成 Edge 与 Chrome 双端无损统一：合并保留全部 ${stats.unionUnique} 条唯一书签（原 Edge ${stats.edgeUnique} + 原 Chrome ${stats.chromeUnique}，共同 ${stats.sharedCount}，Edge独有 ${stats.edgeOnlyCount}，Chrome独有 ${stats.chromeOnlyCount}），双方均为 ${stats.afterFolders} 个目录，已自动备份双端原书签可随时一键还原`,
  };
}
