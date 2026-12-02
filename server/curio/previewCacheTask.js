/**
 * Curio Full-Library Preview Pre-Cache Manager
 * Background worker that caches webpage visual previews (OG cover + Headless Chrome CDP screenshots)
 * for every unique bookmark URL across Curio, Edge, and Chrome into `data/previews/`.
 * Uses bounded concurrency (6 workers; CDP pool caps browser tabs at 4) and skips already-cached URLs.
 */
import { store, normalizeUrl } from './store.js';
import { isValidHttpUrl } from './scraper.js';
import { getBrowserBookmarkTree } from './browserFolders.js';
import {
  getOrCaptureWebPreview,
  getPreviewCacheStats,
  hasCachedPreviewSync,
} from './preview.js';

const CONCURRENCY = 6;
const SKIP_LOGIN_WALL_RE = /(accounts\.feishu\.cn\/accounts\/page\/login|my\.feishu\.cn\/wiki\/)/i;

class PreviewCacheTaskManager {
  constructor() {
    this.state = {
      running: false,
      cancelRequested: false,
      total: 0,
      alreadyCached: 0,
      pending: 0,
      processed: 0,
      newlyCached: 0,
      failed: 0,
      skipped: 0,
      currentUrl: '',
      startedAt: null,
      finishedAt: null,
      lastError: '',
    };
  }

  async getStatus() {
    const cacheStats = await getPreviewCacheStats();
    return {
      ...this.state,
      cachedFilesOnDisk: cacheStats.fileCount,
      cachedTotalMB: cacheStats.totalMB,
      proxy: cacheStats.proxy,
    };
  }

  cancel() {
    if (!this.state.running) return { ok: true, running: false, message: '当前没有运行中的预览缓存任务' };
    this.state.cancelRequested = true;
    return { ok: true, running: true, message: '已发送停止信号，正在安全收尾当前批次' };
  }

  async collectAllTargetEntries() {
    const byKey = new Map();
    const curioByKey = new Map();

    for (const bm of store.getBookmarks()) {
      const targetUrl = bm.finalUrl || bm.url;
      if (!isValidHttpUrl(targetUrl)) continue;
      const k = normalizeUrl(targetUrl);
      if (!k) continue;
      curioByKey.set(k, bm);
      if (!byKey.has(k)) {
        byKey.set(k, { key: k, url: targetUrl, bookmarkId: bm.id, title: bm.title || targetUrl });
      }
    }

    // Also include live Edge & Chrome bookmarks in case any URL isn't in Curio yet
    for (const bId of ['edge', 'chrome']) {
      try {
        const tree = await getBrowserBookmarkTree(bId);
        for (const item of tree.items || []) {
          if (!isValidHttpUrl(item.url)) continue;
          const k = normalizeUrl(item.url);
          if (!k || byKey.has(k)) continue;
          const match = curioByKey.get(k);
          byKey.set(k, {
            key: k,
            url: item.url,
            bookmarkId: match?.id || null,
            title: item.title || item.url,
          });
        }
      } catch {
        // ignore if browser bookmarks file unavailable
      }
    }

    return Array.from(byKey.values());
  }

  async start({ force = false } = {}) {
    if (this.state.running) {
      return { ok: true, alreadyRunning: true, status: await this.getStatus() };
    }

    const entries = await this.collectAllTargetEntries();
    const queue = [];
    let alreadyCached = 0;
    let skipped = 0;

    for (const entry of entries) {
      if (SKIP_LOGIN_WALL_RE.test(entry.url)) {
        skipped += 1;
        continue;
      }
      if (!force && hasCachedPreviewSync(entry.url)) {
        alreadyCached += 1;
        continue;
      }
      queue.push(entry);
    }

    this.state = {
      running: queue.length > 0,
      cancelRequested: false,
      total: entries.length,
      alreadyCached,
      pending: queue.length,
      processed: 0,
      newlyCached: 0,
      failed: 0,
      skipped,
      currentUrl: queue[0]?.url || '',
      startedAt: new Date().toISOString(),
      finishedAt: queue.length === 0 ? new Date().toISOString() : null,
      lastError: '',
    };

    if (queue.length === 0) {
      return { ok: true, alreadyRunning: false, status: await this.getStatus() };
    }

    // Run asynchronously in background without blocking HTTP response
    this._runPool(queue, { force }).catch((err) => {
      this.state.lastError = err?.message || String(err);
      this.state.running = false;
      this.state.finishedAt = new Date().toISOString();
    });

    return { ok: true, alreadyRunning: false, status: await this.getStatus() };
  }

  async _runPool(queue, { force }) {
    let cursor = 0;
    const worker = async () => {
      while (!this.state.cancelRequested) {
        const idx = cursor++;
        if (idx >= queue.length) break;
        const entry = queue[idx];
        this.state.currentUrl = entry.url;
        try {
          const preview = await getOrCaptureWebPreview({ url: entry.url, force });
          if (preview && preview.filePath) {
            this.state.newlyCached += 1;
            if (entry.bookmarkId) {
              const previewApiUrl = `/api/curio/preview?id=${encodeURIComponent(entry.bookmarkId)}`;
              store
                .updateBookmark(entry.bookmarkId, {
                  coverImage: previewApiUrl,
                  aspectHint: preview.aspectHint || 'landscape',
                })
                .catch(() => {});
            }
          } else {
            this.state.failed += 1;
          }
        } catch {
          this.state.failed += 1;
        } finally {
          this.state.processed += 1;
          this.state.pending = Math.max(0, queue.length - this.state.processed);
        }
      }
    };

    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker());
    await Promise.all(workers);

    this.state.running = false;
    this.state.currentUrl = '';
    this.state.finishedAt = new Date().toISOString();
  }
}

export const previewCacheTask = new PreviewCacheTaskManager();
