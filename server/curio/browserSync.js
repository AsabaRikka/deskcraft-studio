import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { store, normalizeUrl, extractDomain } from './store.js';
import { localAnalyzeBookmark } from './ai.js';
import { isValidHttpUrl } from './scraper.js';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKUP_DIR = path.resolve(__dirname, '../../data/backups');
const EXTENSION_DIR = path.resolve(__dirname, '../extension');

const BROWSER_DEFS = [
  {
    id: 'chrome',
    name: 'Google Chrome',
    processName: 'chrome.exe',
    getUserDataDir: () => {
      if (process.platform === 'win32') {
        const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
        return path.join(localAppData, 'Google', 'Chrome', 'User Data');
      }
      if (process.platform === 'darwin') {
        return path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome');
      }
      return path.join(os.homedir(), '.config', 'google-chrome');
    },
  },
  {
    id: 'edge',
    name: 'Microsoft Edge',
    processName: 'msedge.exe',
    getUserDataDir: () => {
      if (process.platform === 'win32') {
        const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
        return path.join(localAppData, 'Microsoft', 'Edge', 'User Data');
      }
      if (process.platform === 'darwin') {
        return path.join(os.homedir(), 'Library', 'Application Support', 'Microsoft Edge');
      }
      return path.join(os.homedir(), '.config', 'microsoft-edge');
    },
  },
];

// Convert Chromium WebKit timestamp (microseconds since 1601-01-01) -> ISO string
function webkitToIso(raw) {
  const num = Number(raw);
  if (!num || Number.isNaN(num)) return new Date().toISOString();
  const ms = Math.floor(num / 1000) - 11644473600000;
  if (ms > 946684800000 && ms < 4102444800000) {
    return new Date(ms).toISOString();
  }
  return new Date().toISOString();
}

function isoToWebkit(iso) {
  const ms = iso ? new Date(iso).getTime() : Date.now();
  const safeMs = Number.isNaN(ms) ? Date.now() : ms;
  return String((safeMs + 11644473600000) * 1000);
}

/**
 * Exact Chromium Bookmarks MD5 checksum calculation
 */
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
        for (const child of node.children) {
          updateNode(child);
        }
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

function extractEntriesFromRoots(roots, browser, profile) {
  const items = [];
  const rootMap = [
    { key: 'bookmark_bar', label: '书签栏' },
    { key: 'other', label: '其他书签' },
    { key: 'synced', label: '移动设备书签' },
  ];

  function walk(node, folderSegments, rootKey) {
    if (!node) return;
    if (node.type === 'url' && isValidHttpUrl(node.url)) {
      items.push({
        browser,
        profile,
        rootKey,
        nodeId: String(node.id || ''),
        guid: node.guid || '',
        url: node.url,
        title: (node.name || '').trim() || extractDomain(node.url) || node.url,
        folderPath: folderSegments.join(' / '),
        createdAt: webkitToIso(node.date_added),
      });
      return;
    }

    if (Array.isArray(node.children)) {
      const nextSegments = node.name && folderSegments !== null
        ? [...folderSegments, node.name.trim()].filter(Boolean)
        : folderSegments || [];
      for (const child of node.children) {
        walk(child, nextSegments, rootKey);
      }
    }
  }

  for (const r of rootMap) {
    const rootNode = roots?.[r.key];
    if (!rootNode || !Array.isArray(rootNode.children)) continue;
    for (const child of rootNode.children) {
      walk(child, [], r.key);
    }
  }

  return items;
}

async function getRunningBrowserProcesses() {
  const running = { chrome: false, edge: false };
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync('tasklist', ['/FO', 'CSV', '/NH'], {
        timeout: 4000,
        windowsHide: true,
      });
      const lower = stdout.toLowerCase();
      running.chrome = lower.includes('"chrome.exe"');
      running.edge = lower.includes('"msedge.exe"');
    } else {
      const { stdout } = await execFileAsync('ps', ['-A', '-o', 'comm='], { timeout: 3000 });
      const lower = stdout.toLowerCase();
      running.chrome = lower.includes('chrome');
      running.edge = lower.includes('msedge') || lower.includes('microsoft edge');
    }
  } catch {
    // ignore process check failures
  }
  return running;
}

class BrowserSyncManager {
  constructor() {
    this.watchers = new Map(); // key: `${browser}:${profile}` -> { watcher, lastMtimeMs, filePath }
    this.pollTimer = null;
    this.debounceTimers = new Map();
    this.bridgeHeartbeats = {
      chrome: null, // { lastSeen, version, profileLabel }
      edge: null,
    };
    this.lastSyncSummary = {
      chrome: null,
      edge: null,
    };
    this.syncing = false;
  }

  async discoverProfiles() {
    const running = await getRunningBrowserProcesses();
    const browsers = [];

    for (const def of BROWSER_DEFS) {
      const userDataDir = def.getUserDataDir();
      const profiles = [];
      let profileInfoCache = {};

      try {
        const localStateRaw = await fs.readFile(path.join(userDataDir, 'Local State'), 'utf8');
        const localState = JSON.parse(localStateRaw);
        profileInfoCache = localState?.profile?.info_cache || {};
      } catch {
        // Local State optional
      }

      try {
        const entries = await fs.readdir(userDataDir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          const bmPath = path.join(userDataDir, entry.name, 'Bookmarks');
          if (!fsSync.existsSync(bmPath)) continue;

          try {
            const stat = await fs.stat(bmPath);
            const raw = await fs.readFile(bmPath, 'utf8');
            const parsed = JSON.parse(raw);
            const list = extractEntriesFromRoots(parsed.roots, def.id, entry.name);
            const cacheMeta = profileInfoCache[entry.name] || {};
            let displayName = cacheMeta.name || cacheMeta.gaia_name || entry.name;
            if (def.id === 'edge' && /chrome/i.test(displayName)) {
              displayName = entry.name === 'Default' ? 'Edge 默认档案' : `Edge (${entry.name})`;
            }

            profiles.push({
              browser: def.id,
              profile: entry.name,
              displayName,
              filePath: bmPath,
              bookmarkCount: list.length,
              fileSize: stat.size,
              modifiedAt: stat.mtime.toISOString(),
            });
          } catch {
            // Skip unreadable profile
          }
        }
      } catch {
        // Browser not installed
      }

      profiles.sort((a, b) => (a.profile === 'Default' ? -1 : b.profile === 'Default' ? 1 : a.profile.localeCompare(b.profile)));

      const hb = this.bridgeHeartbeats[def.id];
      const bridgeOnline = Boolean(hb && Date.now() - hb.lastSeen < 20000);

      browsers.push({
        id: def.id,
        name: def.name,
        installed: profiles.length > 0,
        running: running[def.id],
        bridgeOnline,
        bridgeInfo: bridgeOnline ? hb : null,
        profiles,
        lastSync: this.lastSyncSummary[def.id],
      });
    }

    return {
      browsers,
      extensionPath: EXTENSION_DIR,
      syncConfig: store.getSyncConfig(),
      pendingOps: store.getPendingSyncOps(),
    };
  }

  /**
   * Initialize default auto-connection on startup if not configured yet
   */
  async initAutoSync() {
    const discovered = await this.discoverProfiles();
    const cfg = store.getSyncConfig();

    // First run: auto-select Default profile for Chrome and Edge if present
    let changed = false;
    const nextConnections = { ...(cfg.connections || {}) };

    for (const b of discovered.browsers) {
      if (!nextConnections[b.id] && b.profiles.length > 0) {
        const defProf = b.profiles.find((p) => p.profile === 'Default') || b.profiles[0];
        nextConnections[b.id] = {
          enabled: true,
          profile: defProf.profile,
          autoWatch: true,
        };
        changed = true;
      }
    }

    if (changed) {
      await store.updateSyncConfig({ connections: nextConnections });
    }

    // Start watchers for enabled browsers
    await this.refreshWatchers();

    // Auto-pull immediately if only demo seeds are present (or on first connection)
    const existing = store.getBookmarks();
    const onlySeeds = existing.length > 0 && existing.every((b) => String(b.id).startsWith('seed-'));
    const hasEnabled = Object.values(store.getSyncConfig().connections || {}).some((c) => c.enabled);
    if (onlySeeds && hasEnabled) {
      await this.pullAll({ removeDemoSeeds: true });
    }
  }

  async refreshWatchers() {
    for (const { watcher } of this.watchers.values()) {
      try {
        watcher?.close();
      } catch {
        // ignore
      }
    }
    this.watchers.clear();

    const cfg = store.getSyncConfig();
    const connections = cfg.connections || {};

    for (const def of BROWSER_DEFS) {
      const conn = connections[def.id];
      if (!conn?.enabled || !conn?.autoWatch || !conn?.profile) continue;

      const filePath = path.join(def.getUserDataDir(), conn.profile, 'Bookmarks');
      if (!fsSync.existsSync(filePath)) continue;

      const key = `${def.id}:${conn.profile}`;
      let lastMtimeMs = 0;
      try {
        lastMtimeMs = fsSync.statSync(filePath).mtimeMs;
      } catch {
        // ignore
      }

      let watcher = null;
      try {
        // Watch parent directory because Chromium saves Bookmarks via atomic rename
        const dirPath = path.dirname(filePath);
        watcher = fsSync.watch(dirPath, (_eventType, filename) => {
          if (filename && filename.toLowerCase() !== 'bookmarks') return;
          this.#schedulePull(def.id, conn.profile);
        });
      } catch {
        // Fallback to polling timer below
      }

      this.watchers.set(key, {
        browser: def.id,
        profile: conn.profile,
        filePath,
        watcher,
        lastMtimeMs,
      });
    }

    // Lightweight 8s mtime safety poll in case OS fs.watch drops rename events
    if (!this.pollTimer) {
      this.pollTimer = setInterval(async () => {
        for (const entry of this.watchers.values()) {
          try {
            const stat = await fs.stat(entry.filePath);
            if (stat.mtimeMs > entry.lastMtimeMs + 500) {
              entry.lastMtimeMs = stat.mtimeMs;
              this.#schedulePull(entry.browser, entry.profile);
            }
          } catch {
            // ignore transient lock during browser write
          }
        }
      }, 8000);
    }
  }

  #schedulePull(browser, profile) {
    const key = `${browser}:${profile}`;
    if (this.debounceTimers.has(key)) {
      clearTimeout(this.debounceTimers.get(key));
    }
    const timer = setTimeout(() => {
      this.debounceTimers.delete(key);
      this.pullBrowser(browser, profile).catch(() => {});
    }, 1500);
    this.debounceTimers.set(key, timer);
  }

  async pullAll({ removeDemoSeeds = true } = {}) {
    const cfg = store.getSyncConfig();
    const connections = cfg.connections || {};
    const results = {};

    for (const def of BROWSER_DEFS) {
      const conn = connections[def.id];
      if (!conn?.enabled || !conn?.profile) continue;
      results[def.id] = await this.pullBrowser(def.id, conn.profile, { removeDemoSeeds });
    }

    return results;
  }

  async pullBrowser(browserId, profileName, { removeDemoSeeds = true } = {}) {
    const def = BROWSER_DEFS.find((b) => b.id === browserId);
    if (!def) throw new Error(`不支持的浏览器: ${browserId}`);

    const profile = profileName || store.getSyncConfig().connections?.[browserId]?.profile || 'Default';
    const filePath = path.join(def.getUserDataDir(), profile, 'Bookmarks');

    if (!fsSync.existsSync(filePath)) {
      throw new Error(`未找到 ${def.name} (${profile}) 的 Bookmarks 文件`);
    }

    // Read with tiny retry in case Chrome/Edge is mid-flush
    let raw = '';
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        raw = await fs.readFile(filePath, 'utf8');
        if (raw.trim().startsWith('{')) break;
      } catch (err) {
        if (attempt === 2) throw err;
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    const parsed = JSON.parse(raw);
    const entries = extractEntriesFromRoots(parsed.roots, browserId, profile);
    const settings = store.getSettings();

    // Update watcher mtime so we don't re-trigger immediately
    const watchEntry = this.watchers.get(`${browserId}:${profile}`);
    if (watchEntry) {
      try {
        watchEntry.lastMtimeMs = (await fs.stat(filePath)).mtimeMs;
      } catch {
        // ignore
      }
    }

    const summary = await store.mergeBrowserBookmarks({
      browser: browserId,
      profile,
      entries,
      removeDemoSeeds,
      classifyFn: (item) => localAnalyzeBookmark(item, settings.categories),
    });

    this.lastSyncSummary[browserId] = {
      ...summary,
      profile,
      syncedAt: new Date().toISOString(),
    };

    return this.lastSyncSummary[browserId];
  }

  /**
   * Queue a sync operation so either the live extension or local file push-back can apply it
   */
  async enqueueChange({ op, browsers, bookmark, prevUrl }) {
    const cfg = store.getSyncConfig();
    const targetBrowsers = (browsers && browsers.length > 0
      ? browsers
      : Object.entries(cfg.connections || {})
          .filter(([, c]) => c?.enabled)
          .map(([id]) => id)
    ).filter((id) => id === 'chrome' || id === 'edge');

    if (targetBrowsers.length === 0) return [];

    const createdOps = [];
    for (const browser of targetBrowsers) {
      const ref = bookmark?.browserRefs?.[browser] || null;
      const queued = await store.addSyncOp({
        browser,
        op, // 'add' | 'update' | 'delete'
        bookmarkId: bookmark?.id || '',
        url: bookmark?.url || '',
        prevUrl: prevUrl || bookmark?.url || '',
        title: bookmark?.title || '',
        category: bookmark?.category || '未分类',
        nodeId: ref?.nodeId || '',
        guid: ref?.guid || '',
        folderPath: ref?.folderPath || '',
      });
      createdOps.push(queued);
    }
    return createdOps;
  }

  /**
   * Queue full two-way alignment (push missing bookmarks across Chrome <-> Edge, or push smart category folders)
   */
  async queueCrossBrowserAlign({ sourceBrowser, targetBrowser }) {
    const all = store.getBookmarks();
    const toPush = all.filter((bm) => {
      const hasSource = sourceBrowser === 'all' ? true : bm.sources?.includes(sourceBrowser);
      const hasTarget = bm.sources?.includes(targetBrowser);
      return hasSource && !hasTarget && !String(bm.id).startsWith('seed-');
    });

    const ops = [];
    for (const bm of toPush) {
      const op = await store.addSyncOp({
        browser: targetBrowser,
        op: 'add',
        bookmarkId: bm.id,
        url: bm.url,
        title: bm.title,
        category: bm.category || '未分类',
      });
      ops.push(op);
    }
    return { queuedCount: ops.length, targetBrowser };
  }

  /**
   * Direct local Bookmarks JSON write-back (safe when browser is closed, automatic backup + MD5 checksum)
   */
  async pushToLocalFile(browserId, { organizeByCategory = false, forceWhileRunning = false } = {}) {
    const def = BROWSER_DEFS.find((b) => b.id === browserId);
    if (!def) throw new Error(`不支持的浏览器: ${browserId}`);

    const running = await getRunningBrowserProcesses();
    if (running[browserId] && !forceWhileRunning) {
      const hb = this.bridgeHeartbeats[browserId];
      const bridgeOnline = Boolean(hb && Date.now() - hb.lastSeen < 20000);
      if (bridgeOnline) {
        return {
          mode: 'bridge',
          message: `${def.name} 实时扩展已连接，所有变更正在通过原生 API 自动同步，无需写本地文件。`,
        };
      }
      const err = new Error(
        `${def.name} 当前正在运行，直接写本地文件会被浏览器内存覆盖。请安装配套同步扩展（毫秒级实时同步），或先关闭 ${def.name} 后再点击写回。`
      );
      err.code = 'BROWSER_RUNNING';
      throw err;
    }

    const profile = store.getSyncConfig().connections?.[browserId]?.profile || 'Default';
    const filePath = path.join(def.getUserDataDir(), profile, 'Bookmarks');
    if (!fsSync.existsSync(filePath)) {
      throw new Error(`未找到 ${def.name} (${profile}) 的 Bookmarks 文件`);
    }

    // 1. Always create safety backup first
    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(BACKUP_DIR, `${browserId}-${profile}-${stamp}.Bookmarks.bak`);
    await fs.copyFile(filePath, backupPath);

    // 2. Parse existing Bookmarks JSON
    const raw = await fs.readFile(filePath, 'utf8');
    const json = JSON.parse(raw);
    let nextId = findMaxNodeId(json.roots) + 1;

    const pendingOps = store.getPendingSyncOps(browserId);
    let appliedCount = 0;

    // Helper: find or create folder under bookmark_bar
    const ensureFolder = (parentNode, folderName) => {
      if (!Array.isArray(parentNode.children)) parentNode.children = [];
      let found = parentNode.children.find(
        (c) => c.type === 'folder' && c.name === folderName
      );
      if (!found) {
        const nowWk = isoToWebkit();
        found = {
          children: [],
          date_added: nowWk,
          date_last_used: '0',
          date_modified: nowWk,
          guid: crypto.randomUUID(),
          id: String(nextId++),
          name: folderName,
          type: 'folder',
        };
        parentNode.children.push(found);
      }
      return found;
    };

    // Helper: remove URL/node across all roots
    const removeFromTree = (node, predicate) => {
      if (!node || !Array.isArray(node.children)) return false;
      let removedAny = false;
      const kept = [];
      for (const child of node.children) {
        if (child.type === 'url' && predicate(child)) {
          removedAny = true;
          continue;
        }
        if (child.type === 'folder') {
          if (removeFromTree(child, predicate)) removedAny = true;
        }
        kept.push(child);
      }
      node.children = kept;
      if (removedAny) node.date_modified = isoToWebkit();
      return removedAny;
    };

    // Helper: update URL/title in tree
    const updateInTree = (node, predicate, patch) => {
      if (!node || !Array.isArray(node.children)) return false;
      let updatedAny = false;
      for (const child of node.children) {
        if (child.type === 'url' && predicate(child)) {
          if (patch.title) child.name = patch.title;
          if (patch.url) child.url = patch.url;
          updatedAny = true;
        } else if (child.type === 'folder') {
          if (updateInTree(child, predicate, patch)) updatedAny = true;
        }
      }
      return updatedAny;
    };

    // Apply queued ops
    for (const op of pendingOps) {
      const matchNode = (child) =>
        (op.nodeId && String(child.id) === String(op.nodeId)) ||
        (op.guid && child.guid === op.guid) ||
        normalizeUrl(child.url) === normalizeUrl(op.prevUrl || op.url);

      if (op.op === 'delete') {
        const d1 = removeFromTree(json.roots.bookmark_bar, matchNode);
        const d2 = removeFromTree(json.roots.other, matchNode);
        const d3 = removeFromTree(json.roots.synced, matchNode);
        if (d1 || d2 || d3) appliedCount += 1;
      } else if (op.op === 'update') {
        const u1 = updateInTree(json.roots.bookmark_bar, matchNode, op);
        const u2 = updateInTree(json.roots.other, matchNode, op);
        const u3 = updateInTree(json.roots.synced, matchNode, op);
        if (u1 || u2 || u3) appliedCount += 1;
      } else if (op.op === 'add' && isValidHttpUrl(op.url)) {
        const curioRoot = ensureFolder(json.roots.bookmark_bar, 'Curio 智能分类');
        const catFolder = ensureFolder(curioRoot, op.category || '未分类');
        const exists = catFolder.children.some(
          (c) => c.type === 'url' && normalizeUrl(c.url) === normalizeUrl(op.url)
        );
        if (!exists) {
          catFolder.children.push({
            date_added: isoToWebkit(),
            date_last_used: '0',
            guid: crypto.randomUUID(),
            id: String(nextId++),
            name: op.title || op.url,
            type: 'url',
            url: op.url,
          });
          catFolder.date_modified = isoToWebkit();
          appliedCount += 1;
        }
      }
    }

    // Optional: mirror full smart categories into "Curio 智能分类" folder in browser
    if (organizeByCategory) {
      const bookmarks = store.getBookmarks().filter((b) => !String(b.id).startsWith('seed-'));
      // Rebuild clean "Curio 智能分类" folder inside bookmark_bar
      json.roots.bookmark_bar.children = (json.roots.bookmark_bar.children || []).filter(
        (c) => !(c.type === 'folder' && c.name === 'Curio 智能分类')
      );
      const curioRoot = ensureFolder(json.roots.bookmark_bar, 'Curio 智能分类');
      for (const bm of bookmarks) {
        if (!isValidHttpUrl(bm.url)) continue;
        const catFolder = ensureFolder(curioRoot, bm.category || '未分类');
        catFolder.children.push({
          date_added: isoToWebkit(bm.createdAt),
          date_last_used: '0',
          guid: crypto.randomUUID(),
          id: String(nextId++),
          name: bm.title || bm.url,
          type: 'url',
          url: bm.url,
        });
      }
      appliedCount += bookmarks.length;
    }

    // Recalculate official Chromium checksum & atomic write
    json.checksum = computeChromiumChecksum(json.roots);
    const tmpPath = `${filePath}.curio.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(json, null, 3), 'utf8');
    await fs.rename(tmpPath, filePath);

    // Clear acknowledged ops for this browser
    await store.clearSyncOps(pendingOps.map((o) => o.id));

    // Refresh watcher mtime so our own write doesn't echo back
    const watchEntry = this.watchers.get(`${browserId}:${profile}`);
    if (watchEntry) {
      try {
        watchEntry.lastMtimeMs = (await fs.stat(filePath)).mtimeMs;
      } catch {
        // ignore
      }
    }

    return {
      mode: 'file',
      browser: browserId,
      profile,
      appliedCount,
      backupPath,
      message: `已安全写回 ${def.name}（应用 ${appliedCount} 项变更，原书签已备份）`,
    };
  }

  // ---- Live Extension Bridge Handlers ----

  recordBridgeHeartbeat({ browser, version, profileLabel }) {
    if (browser !== 'chrome' && browser !== 'edge') return;
    this.bridgeHeartbeats[browser] = {
      lastSeen: Date.now(),
      version: version || '1.0.0',
      profileLabel: profileLabel || 'Default',
    };
  }

  async handleBridgeEvent({ browser, eventType, bookmark }) {
    if (browser !== 'chrome' && browser !== 'edge') return;
    this.recordBridgeHeartbeat({ browser });
    const settings = store.getSettings();

    if (eventType === 'created' && bookmark?.url && isValidHttpUrl(bookmark.url)) {
      const existing = store.findByUrl(bookmark.url);
      if (existing) {
        const sources = [...new Set([...(existing.sources || []), browser])];
        const browserRefs = {
          ...(existing.browserRefs || {}),
          [browser]: {
            profile: 'live',
            nodeId: String(bookmark.id || ''),
            folderPath: bookmark.folderPath || '',
            title: bookmark.title || existing.title,
          },
        };
        await store.updateBookmark(existing.id, { sources, browserRefs });
      } else {
        const analysis = localAnalyzeBookmark(
          { url: bookmark.url, title: bookmark.title, originalFolder: bookmark.folderPath },
          settings.categories
        );
        await store.addBookmark({
          url: bookmark.url,
          title: bookmark.title || extractDomain(bookmark.url),
          originalFolder: bookmark.folderPath || '',
          category: analysis.category,
          tags: analysis.tags,
          sources: [browser],
          browserRefs: {
            [browser]: {
              profile: 'live',
              nodeId: String(bookmark.id || ''),
              folderPath: bookmark.folderPath || '',
              title: bookmark.title || '',
            },
          },
        });
      }
    } else if (eventType === 'changed' && bookmark?.url) {
      const existing =
        store.findByBrowserNode(browser, String(bookmark.id || '')) ||
        store.findByUrl(bookmark.url);
      if (existing) {
        await store.updateBookmark(existing.id, {
          title: bookmark.title || existing.title,
          url: isValidHttpUrl(bookmark.url) ? bookmark.url : existing.url,
        });
      }
    } else if (eventType === 'removed' && bookmark?.id) {
      const existing = store.findByBrowserNode(browser, String(bookmark.id));
      if (existing) {
        const nextSources = (existing.sources || []).filter((s) => s !== browser);
        const nextRefs = { ...(existing.browserRefs || {}) };
        delete nextRefs[browser];
        if (nextSources.length === 0) {
          await store.deleteBookmark(existing.id);
        } else {
          await store.updateBookmark(existing.id, {
            sources: nextSources,
            browserRefs: nextRefs,
          });
        }
      }
    }
  }
}

export const browserSync = new BrowserSyncManager();
