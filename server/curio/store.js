import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { detectPlatformFromUrl } from './platforms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
const BOOKMARKS_FILE = path.join(DATA_DIR, 'bookmarks.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const SYNC_FILE = path.join(DATA_DIR, 'sync.json');

export const DEFAULT_CATEGORIES = [
  '设计灵感',
  '开发与工程',
  'AI 与前沿',
  '效率工具',
  '阅读与文章',
  '影音与视觉',
  '生活与收藏',
];

export const DEFAULT_SETTINGS = {
  aiEnabled: false,
  providerPreset: 'deepseek',
  apiBaseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  concurrency: 5,
  timeoutMs: 10000,
  categories: [...DEFAULT_CATEGORIES],
};

const DEFAULT_SYNC_STATE = {
  config: {
    connections: {},
    syncEditsBack: true,
  },
  ops: [],
};

function createSeedBookmarks() {
  const now = Date.now();
  const hoursAgo = (h) => new Date(now - h * 3600 * 1000).toISOString();

  return [
    {
      id: 'seed-cosmos',
      url: 'https://www.cosmos.so',
      title: 'Cosmos — 为创意人打造的视觉灵感策展空间',
      siteName: 'Cosmos',
      domain: 'cosmos.so',
      favicon: 'https://www.google.com/s2/favicons?domain=cosmos.so&sz=64',
      coverImage: 'https://picsum.photos/seed/curio-minimal-gallery-art/800/1020',
      aspectHint: 'portrait',
      description: 'A discovery engine for creatives to curate visual clusters, references, and moodboards without noisy feeds.',
      summary: '面向设计师与创意工作者的纯净视觉灵感库，主打无算法干扰的瀑布流策展、色彩检索与高质感情绪板整理。',
      highlights: [
        '支持按视觉色调与构图自动关联灵感卡片',
        '零广告瀑布流体验，适合建立个人视觉档案',
        '浏览器插件一键采集网页图片与链接',
      ],
      category: '设计灵感',
      tags: ['灵感库', '瀑布流', '情绪板', '视觉策展'],
      originalFolder: '设计参考',
      sources: ['curio'],
      browserRefs: {},
      healthStatus: 'live',
      httpStatus: 200,
      latencyMs: 248,
      finalUrl: 'https://www.cosmos.so/',
      checkedAt: hoursAgo(2),
      aiGenerated: true,
      favorite: true,
      notes: '本项目瀑布流留白与卡片层次的重要参考来源。',
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(2),
    },
    {
      id: 'seed-linear',
      url: 'https://linear.app/method',
      title: 'Linear Method — 现代软件团队的高速构建原则',
      siteName: 'Linear',
      domain: 'linear.app',
      favicon: 'https://www.google.com/s2/favicons?domain=linear.app&sz=64',
      coverImage: 'https://picsum.photos/seed/curio-architecture-grid/800/560',
      aspectHint: 'landscape',
      description: 'Principles & practices for modern software development focused on speed, clarity, and momentum.',
      summary: 'Linear 团队公开的产品研发方法论，系统阐述了如何通过短周期迭代、低摩擦工具链和清晰优先级保持产品质感与交付速度。',
      highlights: [
        '倡导以动量（Momentum）而非冗长排期驱动开发',
        '强调精致交互细节与 50ms 级响应速度',
        '提供 Issue 分类、周期复盘与路线图实践模板',
      ],
      category: '阅读与文章',
      tags: ['产品方法论', '研发效率', '团队协作'],
      originalFolder: '深度阅读',
      sources: ['curio'],
      browserRefs: {},
      healthStatus: 'live',
      httpStatus: 200,
      latencyMs: 184,
      finalUrl: 'https://linear.app/method',
      checkedAt: hoursAgo(3),
      aiGenerated: true,
      favorite: true,
      notes: '',
      createdAt: hoursAgo(5),
      updatedAt: hoursAgo(3),
    },
    {
      id: 'seed-dead-demo',
      url: 'https://httpstat.us/404',
      title: '旧版接口文档归档（失效链接示例）',
      siteName: 'httpstat.us',
      domain: 'httpstat.us',
      favicon: 'https://www.google.com/s2/favicons?domain=httpstat.us&sz=64',
      coverImage: '',
      aspectHint: 'compact',
      description: 'Archived legacy API endpoint documentation that now returns HTTP 404 Not Found.',
      summary: '这是一条用于演示「死链检测与清理」功能的示例书签，HTTP 探测返回 404，你可以在左侧筛选「已失效」并一键清理。',
      highlights: ['状态检测已标记为 HTTP 404 不可访问'],
      category: '开发与工程',
      tags: ['死链示例', '待清理'],
      originalFolder: '旧书签',
      sources: ['curio'],
      browserRefs: {},
      healthStatus: 'dead',
      httpStatus: 404,
      latencyMs: 412,
      finalUrl: 'https://httpstat.us/404',
      errorMessage: 'HTTP 404 Not Found',
      checkedAt: hoursAgo(1),
      aiGenerated: false,
      favorite: false,
      notes: '',
      createdAt: hoursAgo(10),
      updatedAt: hoursAgo(1),
    },
  ];
}

let writeQueue = Promise.resolve();

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function atomicWriteJson(filePath, data) {
  await ensureDataDir();
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
}

function enqueueWrite(fn) {
  writeQueue = writeQueue.then(fn, fn);
  return writeQueue;
}

class Store {
  constructor() {
    this.bookmarks = [];
    this.settings = { ...DEFAULT_SETTINGS };
    this.syncState = structuredClone(DEFAULT_SYNC_STATE);
    this.loaded = false;
  }

  async init() {
    if (this.loaded) return;
    await ensureDataDir();

    try {
      const rawSettings = await fs.readFile(SETTINGS_FILE, 'utf8');
      this.settings = { ...DEFAULT_SETTINGS, ...JSON.parse(rawSettings) };
    } catch {
      this.settings = { ...DEFAULT_SETTINGS };
      await atomicWriteJson(SETTINGS_FILE, this.settings);
    }

    try {
      const rawBookmarks = await fs.readFile(BOOKMARKS_FILE, 'utf8');
      const parsed = JSON.parse(rawBookmarks);
      this.bookmarks = Array.isArray(parsed)
        ? parsed.map((b) => {
            const detected = detectPlatformFromUrl(b.url);
            return {
              ...b,
              sources: Array.isArray(b.sources) && b.sources.length > 0 ? b.sources : ['curio'],
              browserRefs: b.browserRefs || {},
              platform: b.platform || detected.platform,
              itemType: b.itemType || detected.itemType,
              author: b.author || '',
              collectionName: b.collectionName || '',
              messages: Array.isArray(b.messages) ? b.messages : [],
              messageCount: b.messageCount || (Array.isArray(b.messages) ? b.messages.length : 0),
            };
          })
        : createSeedBookmarks();
    } catch {
      this.bookmarks = createSeedBookmarks();
      await atomicWriteJson(BOOKMARKS_FILE, this.bookmarks);
    }

    try {
      const rawSync = await fs.readFile(SYNC_FILE, 'utf8');
      const parsed = JSON.parse(rawSync);
      this.syncState = {
        config: {
          ...DEFAULT_SYNC_STATE.config,
          ...(parsed.config || {}),
          connections: { ...(parsed.config?.connections || {}) },
        },
        ops: Array.isArray(parsed.ops) ? parsed.ops : [],
      };
    } catch {
      this.syncState = structuredClone(DEFAULT_SYNC_STATE);
      await atomicWriteJson(SYNC_FILE, this.syncState);
    }

    this.loaded = true;
  }

  async saveBookmarks() {
    const snapshot = [...this.bookmarks];
    return enqueueWrite(() => atomicWriteJson(BOOKMARKS_FILE, snapshot));
  }

  async saveSettings() {
    const snapshot = { ...this.settings };
    return enqueueWrite(() => atomicWriteJson(SETTINGS_FILE, snapshot));
  }

  async saveSyncState() {
    const snapshot = structuredClone(this.syncState);
    return enqueueWrite(() => atomicWriteJson(SYNC_FILE, snapshot));
  }

  getBookmarks() {
    return this.bookmarks;
  }

  getBookmarkById(id) {
    return this.bookmarks.find((b) => b.id === id) || null;
  }

  findByUrl(url) {
    const norm = normalizeUrl(url);
    return this.bookmarks.find((b) => normalizeUrl(b.url) === norm) || null;
  }

  findByBrowserNode(browser, nodeId) {
    if (!nodeId) return null;
    return (
      this.bookmarks.find((b) => String(b.browserRefs?.[browser]?.nodeId || '') === String(nodeId)) ||
      null
    );
  }

  async addBookmark(item) {
    const now = new Date().toISOString();
    const domain = extractDomain(item.url);
    const record = {
      id: item.id || crypto.randomUUID(),
      url: item.url,
      title: item.title || item.url,
      siteName: item.siteName || domain,
      domain,
      favicon: item.favicon || `https://www.google.com/s2/favicons?domain=${domain}&sz=64`,
      coverImage: item.coverImage || '',
      aspectHint: item.aspectHint || 'landscape',
      description: item.description || '',
      excerpt: item.excerpt || '',
      summary: item.summary || '',
      highlights: Array.isArray(item.highlights) ? item.highlights : [],
      category: item.category || '未分类',
      tags: Array.isArray(item.tags) ? item.tags : [],
      originalFolder: item.originalFolder || '',
      sources: Array.isArray(item.sources) && item.sources.length > 0 ? item.sources : ['curio'],
      browserRefs: item.browserRefs || {},
      healthStatus: item.healthStatus || 'unchecked',
      httpStatus: item.httpStatus ?? null,
      latencyMs: item.latencyMs ?? null,
      finalUrl: item.finalUrl || null,
      errorMessage: item.errorMessage || '',
      checkedAt: item.checkedAt || null,
      aiGenerated: Boolean(item.aiGenerated),
      favorite: Boolean(item.favorite),
      notes: item.notes || '',
      createdAt: item.createdAt || now,
      updatedAt: now,
    };
    this.bookmarks.unshift(record);
    await this.saveBookmarks();
    return record;
  }

  async addManyBookmarks(items) {
    const existingSet = new Set(this.bookmarks.map((b) => normalizeUrl(b.url)));
    const added = [];
    let skipped = 0;

    for (const item of items) {
      const norm = normalizeUrl(item.url);
      if (!norm || existingSet.has(norm)) {
        skipped += 1;
        continue;
      }
      existingSet.add(norm);
      const now = new Date().toISOString();
      const domain = extractDomain(item.url);
      const record = {
        id: crypto.randomUUID(),
        url: item.url,
        title: item.title || domain || item.url,
        siteName: item.siteName || domain,
        domain,
        favicon: item.favicon || `https://www.google.com/s2/favicons?domain=${domain}&sz=64`,
        coverImage: item.coverImage || '',
        aspectHint: item.aspectHint || 'compact',
        description: item.description || '',
        excerpt: '',
        summary: item.summary || '',
        highlights: Array.isArray(item.highlights) ? item.highlights : [],
        category: item.category || '未分类',
        tags: Array.isArray(item.tags) ? item.tags : [],
        originalFolder: item.originalFolder || '',
        sources: Array.isArray(item.sources) && item.sources.length > 0 ? item.sources : ['curio'],
        browserRefs: item.browserRefs || {},
        healthStatus: 'unchecked',
        httpStatus: null,
        latencyMs: null,
        finalUrl: null,
        errorMessage: '',
        checkedAt: null,
        aiGenerated: false,
        favorite: false,
        notes: '',
        createdAt: item.createdAt || now,
        updatedAt: now,
      };
      added.push(record);
    }

    if (added.length > 0) {
      this.bookmarks = [...added, ...this.bookmarks];
      await this.saveBookmarks();
    }

    return { added, skipped };
  }

  /**
   * Merge live bookmarks pulled from Chrome or Edge into the store without losing AI summaries / covers / notes
   */
  async mergeBrowserBookmarks({ browser, profile, entries, removeDemoSeeds = true, classifyFn }) {
    if (removeDemoSeeds && entries.length > 0) {
      this.bookmarks = this.bookmarks.filter((b) => !String(b.id).startsWith('seed-'));
    }

    const byNormUrl = new Map();
    for (const bm of this.bookmarks) {
      const n = normalizeUrl(bm.url);
      if (n) byNormUrl.set(n, bm);
    }

    const seenNormUrls = new Set();
    let addedCount = 0;
    let updatedCount = 0;
    const newRecords = [];

    for (const entry of entries) {
      const norm = normalizeUrl(entry.url);
      if (!norm || seenNormUrls.has(norm)) continue;
      seenNormUrls.add(norm);

      const refObj = {
        profile,
        nodeId: entry.nodeId,
        guid: entry.guid,
        folderPath: entry.folderPath,
        rootKey: entry.rootKey,
        title: entry.title,
      };

      const existing = byNormUrl.get(norm);
      if (existing) {
        let dirty = false;
        const nextSources = existing.sources.filter((s) => s !== 'curio');
        if (!nextSources.includes(browser)) {
          nextSources.push(browser);
          existing.sources = nextSources;
          dirty = true;
        }
        const prevRef = existing.browserRefs?.[browser];
        if (
          !prevRef ||
          prevRef.nodeId !== refObj.nodeId ||
          prevRef.folderPath !== refObj.folderPath ||
          prevRef.title !== refObj.title
        ) {
          existing.browserRefs = { ...(existing.browserRefs || {}), [browser]: refObj };
          dirty = true;
        }
        if (!existing.originalFolder && entry.folderPath) {
          existing.originalFolder = entry.folderPath;
          dirty = true;
        }
        if (dirty) {
          existing.updatedAt = new Date().toISOString();
          updatedCount += 1;
        }
      } else {
        const domain = extractDomain(entry.url);
        const draft = {
          url: entry.url,
          title: entry.title,
          siteName: domain,
          originalFolder: entry.folderPath,
          description: '',
          excerpt: '',
        };
        const local = classifyFn ? classifyFn(draft) : { category: '未分类', tags: [], summary: '', highlights: [] };
        const now = new Date().toISOString();
        const record = {
          id: crypto.randomUUID(),
          url: entry.url,
          title: entry.title,
          siteName: domain,
          domain,
          favicon: `https://www.google.com/s2/favicons?domain=${domain}&sz=64`,
          coverImage: '',
          aspectHint: 'compact',
          description: '',
          excerpt: '',
          summary: '',
          highlights: [],
          category: local.category || '未分类',
          tags: local.tags || [],
          originalFolder: entry.folderPath || '',
          sources: [browser],
          browserRefs: { [browser]: refObj },
          healthStatus: 'unchecked',
          httpStatus: null,
          latencyMs: null,
          finalUrl: null,
          errorMessage: '',
          checkedAt: null,
          aiGenerated: false,
          favorite: false,
          notes: '',
          createdAt: entry.createdAt || now,
          updatedAt: now,
        };
        newRecords.push(record);
        byNormUrl.set(norm, record);
        addedCount += 1;
      }
    }

    // Reconcile bookmarks that previously came from this browser but are no longer in it
    let removedFromSource = 0;
    const kept = [];
    for (const bm of this.bookmarks) {
      const norm = normalizeUrl(bm.url);
      if (bm.sources?.includes(browser) && !seenNormUrls.has(norm)) {
        const remaining = bm.sources.filter((s) => s !== browser);
        const nextRefs = { ...(bm.browserRefs || {}) };
        delete nextRefs[browser];
        if (remaining.length === 0) {
          // Removed from its only source browser
          removedFromSource += 1;
          continue;
        }
        bm.sources = remaining;
        bm.browserRefs = nextRefs;
        bm.updatedAt = new Date().toISOString();
        removedFromSource += 1;
      }
      kept.push(bm);
    }

    this.bookmarks = [...newRecords, ...kept];
    await this.saveBookmarks();

    return {
      totalInBrowser: seenNormUrls.size,
      addedCount,
      updatedCount,
      removedFromSource,
    };
  }

  /**
   * Upsert multi-platform items (Bilibili / Xiaohongshu / Douyin favorites & Gemini / ChatGPT / MuseAI / Doubao chats)
   */
  async upsertPlatformItems(items, sourcePlatform) {
    const byNormUrl = new Map();
    for (const bm of this.bookmarks) {
      const n = normalizeUrl(bm.url);
      if (n) byNormUrl.set(n, bm);
    }

    let addedCount = 0;
    let updatedCount = 0;
    const newRecords = [];
    const touchedIds = [];

    for (const item of items) {
      const norm = normalizeUrl(item.url);
      if (!norm) continue;

      const plat = item.platform || sourcePlatform || detectPlatformFromUrl(item.url).platform;
      const existing = byNormUrl.get(norm);

      if (existing) {
        const nextSources = [...new Set([...(existing.sources || []).filter((s) => s !== 'curio'), ...(plat ? [plat] : [])])];
        existing.sources = nextSources.length > 0 ? nextSources : existing.sources;
        if (plat) existing.platform = plat;
        if (item.itemType && item.itemType !== 'bookmark') existing.itemType = item.itemType;
        if (item.coverImage && !existing.coverImage) existing.coverImage = item.coverImage;
        if (item.author && !existing.author) existing.author = item.author;
        if (item.collectionName) {
          existing.collectionName = item.collectionName;
          if (!existing.originalFolder) existing.originalFolder = item.collectionName;
        }
        if (Array.isArray(item.messages) && item.messages.length >= (existing.messages?.length || 0)) {
          existing.messages = item.messages;
          existing.messageCount = item.messageCount || item.messages.length;
        }
        if (item.excerpt && item.excerpt.length > (existing.excerpt?.length || 0)) {
          existing.excerpt = item.excerpt;
        }
        if (item.summary && !existing.summary) {
          existing.summary = item.summary;
        }
        if (item.highlights?.length && !(existing.highlights?.length)) {
          existing.highlights = item.highlights;
        }
        if (item.title && existing.title === existing.domain) {
          existing.title = item.title;
        }
        existing.updatedAt = new Date().toISOString();
        updatedCount += 1;
        touchedIds.push(existing.id);
      } else {
        const now = new Date().toISOString();
        const domain = extractDomain(item.url);
        const record = {
          id: crypto.randomUUID(),
          url: item.url,
          title: item.title || domain || item.url,
          siteName: item.siteName || domain,
          domain,
          favicon: item.favicon || `https://www.google.com/s2/favicons?domain=${domain}&sz=64`,
          coverImage: item.coverImage || '',
          aspectHint: item.itemType === 'media' ? 'landscape' : 'compact',
          description: item.description || '',
          excerpt: item.excerpt || '',
          summary: item.summary || '',
          highlights: Array.isArray(item.highlights) ? item.highlights : [],
          category: item.category || '未分类',
          tags: Array.isArray(item.tags) ? item.tags : [],
          originalFolder: item.collectionName || item.originalFolder || '',
          collectionName: item.collectionName || '',
          author: item.author || '',
          platform: plat || null,
          itemType: item.itemType || detectPlatformFromUrl(item.url).itemType,
          messages: Array.isArray(item.messages) ? item.messages : [],
          messageCount: item.messageCount || (Array.isArray(item.messages) ? item.messages.length : 0),
          sources: plat ? [plat] : ['curio'],
          browserRefs: {},
          healthStatus: item.healthStatus || 'live',
          httpStatus: 200,
          latencyMs: null,
          finalUrl: item.url,
          errorMessage: '',
          checkedAt: item.checkedAt || now,
          aiGenerated: false,
          favorite: false,
          notes: '',
          createdAt: item.createdAt || now,
          updatedAt: now,
        };
        newRecords.push(record);
        byNormUrl.set(norm, record);
        addedCount += 1;
        touchedIds.push(record.id);
      }
    }

    if (newRecords.length > 0 || updatedCount > 0) {
      this.bookmarks = [...newRecords, ...this.bookmarks];
      await this.saveBookmarks();
    }

    return { addedCount, updatedCount, touchedIds };
  }

  async updateBookmark(id, patch) {
    const idx = this.bookmarks.findIndex((b) => b.id === id);
    if (idx === -1) return null;
    const updated = {
      ...this.bookmarks[idx],
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    this.bookmarks[idx] = updated;
    await this.saveBookmarks();
    return updated;
  }

  async deleteBookmark(id) {
    const prevLen = this.bookmarks.length;
    this.bookmarks = this.bookmarks.filter((b) => b.id !== id);
    if (this.bookmarks.length === prevLen) return false;
    await this.saveBookmarks();
    return true;
  }

  async deleteMany(ids) {
    const idSet = new Set(ids);
    const prevLen = this.bookmarks.length;
    this.bookmarks = this.bookmarks.filter((b) => !idSet.has(b.id));
    const removed = prevLen - this.bookmarks.length;
    if (removed > 0) {
      await this.saveBookmarks();
    }
    return removed;
  }

  async resetDemo() {
    this.bookmarks = createSeedBookmarks();
    await this.saveBookmarks();
    return this.bookmarks;
  }

  // ---- Settings ----

  getSettings() {
    return this.settings;
  }

  async updateSettings(patch) {
    const categories = Array.isArray(patch.categories) && patch.categories.length > 0
      ? [...new Set(patch.categories.map((c) => String(c).trim()).filter(Boolean))]
      : this.settings.categories;

    this.settings = {
      ...this.settings,
      ...patch,
      categories,
      concurrency: Math.min(12, Math.max(1, Number(patch.concurrency ?? this.settings.concurrency) || 5)),
      timeoutMs: Math.min(30000, Math.max(3000, Number(patch.timeoutMs ?? this.settings.timeoutMs) || 10000)),
    };
    await this.saveSettings();
    return this.settings;
  }

  // ---- Browser Sync Config & Pending Ops Queue ----

  getSyncConfig() {
    return this.syncState.config;
  }

  async updateSyncConfig(patch) {
    this.syncState.config = {
      ...this.syncState.config,
      ...patch,
      connections: {
        ...(this.syncState.config.connections || {}),
        ...(patch.connections || {}),
      },
    };
    await this.saveSyncState();
    return this.syncState.config;
  }

  getPendingSyncOps(browser) {
    const ops = this.syncState.ops || [];
    if (!browser) return ops;
    return ops.filter((o) => o.browser === browser);
  }

  async addSyncOp(opData) {
    // Deduplicate consecutive ops on same browser + url/bookmarkId
    const norm = normalizeUrl(opData.url || opData.prevUrl || '');
    this.syncState.ops = this.syncState.ops.filter((existing) => {
      if (existing.browser !== opData.browser) return true;
      const sameTarget =
        (opData.bookmarkId && existing.bookmarkId === opData.bookmarkId) ||
        (norm && normalizeUrl(existing.url || existing.prevUrl || '') === norm);
      if (!sameTarget) return true;
      // Keep newer operation replacing older one
      return false;
    });

    const record = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      ...opData,
    };
    this.syncState.ops.push(record);
    await this.saveSyncState();
    return record;
  }

  async ackSyncOp(opId, { nodeId, browser, bookmarkId } = {}) {
    this.syncState.ops = this.syncState.ops.filter((o) => o.id !== opId);
    await this.saveSyncState();

    if (bookmarkId && browser && nodeId) {
      const bm = this.getBookmarkById(bookmarkId);
      if (bm) {
        const sources = [...new Set([...(bm.sources || []).filter((s) => s !== 'curio'), browser])];
        const browserRefs = {
          ...(bm.browserRefs || {}),
          [browser]: {
            ...(bm.browserRefs?.[browser] || {}),
            profile: 'live',
            nodeId: String(nodeId),
          },
        };
        await this.updateBookmark(bookmarkId, { sources, browserRefs });
      }
    }
  }

  async clearSyncOps(ids) {
    if (!ids) {
      this.syncState.ops = [];
    } else {
      const set = new Set(ids);
      this.syncState.ops = this.syncState.ops.filter((o) => !set.has(o.id));
    }
    await this.saveSyncState();
  }
}

export function normalizeUrl(raw) {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    u.hash = '';
    const pathname = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.protocol}//${u.hostname.toLowerCase()}${u.port ? `:${u.port}` : ''}${pathname}${u.search}`;
  } catch {
    return '';
  }
}

export function extractDomain(raw) {
  try {
    return new URL(raw).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export const store = new Store();
