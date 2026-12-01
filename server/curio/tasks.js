import crypto from 'node:crypto';
import { store } from './store.js';
import { checkLinkHealth, scrapeBookmark } from './scraper.js';
import { aiAnalyzeBookmark, localAnalyzeBookmark } from './ai.js';

class BatchTaskManager {
  constructor() {
    this.currentTask = null;
    this.cancelledIds = new Set();
  }

  getActiveTask() {
    return this.currentTask;
  }

  cancelTask(id) {
    if (this.currentTask && this.currentTask.id === id && this.currentTask.status === 'running') {
      this.cancelledIds.add(id);
      this.currentTask.status = 'cancelled';
      this.currentTask.finishedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  startTask({ type, ids }) {
    if (this.currentTask && this.currentTask.status === 'running') {
      throw new Error('当前已有后台批量任务正在运行，请等待完成或先取消');
    }

    const all = store.getBookmarks();
    const targetBookmarks = ids?.length
      ? all.filter((b) => ids.includes(b.id))
      : all;

    if (targetBookmarks.length === 0) {
      throw new Error('没有找到需要处理的书签');
    }

    const task = {
      id: crypto.randomUUID(),
      type, // 'health-check' | 'organize'
      status: 'running',
      total: targetBookmarks.length,
      completed: 0,
      succeeded: 0,
      failed: 0,
      liveCount: 0,
      redirectCount: 0,
      deadCount: 0,
      currentTitle: '',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      error: '',
    };

    this.currentTask = task;

    // Fire-and-forget background worker pool
    this.#runPool(task, targetBookmarks).catch((err) => {
      task.status = 'failed';
      task.error = err?.message || '批量任务执行异常';
      task.finishedAt = new Date().toISOString();
    });

    return task;
  }

  async #runPool(task, bookmarks) {
    const settings = store.getSettings();
    const concurrency = Math.max(1, Math.min(10, settings.concurrency || 5));
    let cursor = 0;

    const worker = async () => {
      while (cursor < bookmarks.length) {
        if (this.cancelledIds.has(task.id)) return;
        const idx = cursor++;
        const bm = bookmarks[idx];
        if (!bm) continue;

        task.currentTitle = bm.title || bm.domain || bm.url;

        try {
          if (task.type === 'health-check') {
            const result = await checkLinkHealth(bm.url, settings.timeoutMs);
            if (this.cancelledIds.has(task.id)) return;
            await store.updateBookmark(bm.id, result);

            if (result.healthStatus === 'live') task.liveCount += 1;
            else if (result.healthStatus === 'redirect') task.redirectCount += 1;
            else task.deadCount += 1;
            task.succeeded += 1;
          } else if (task.type === 'organize') {
            let working = { ...bm };
            // Scrape fresh metadata/excerpt if missing cover or description/excerpt
            if (!working.description && !working.excerpt) {
              const scraped = await scrapeBookmark(working.url, settings.timeoutMs);
              working = {
                ...working,
                title: working.title && working.title !== working.url ? working.title : scraped.title,
                siteName: scraped.siteName || working.siteName,
                favicon: scraped.favicon || working.favicon,
                coverImage: working.coverImage || scraped.coverImage,
                description: scraped.description || working.description,
                excerpt: scraped.excerpt || working.excerpt,
                healthStatus: scraped.healthStatus,
                httpStatus: scraped.httpStatus,
                latencyMs: scraped.latencyMs,
                finalUrl: scraped.finalUrl,
                errorMessage: scraped.errorMessage,
                checkedAt: scraped.checkedAt,
              };
            }

            let analysis;
            try {
              analysis = await aiAnalyzeBookmark(working, settings);
            } catch {
              analysis = localAnalyzeBookmark(working, settings.categories);
            }

            if (this.cancelledIds.has(task.id)) return;

            await store.updateBookmark(bm.id, {
              title: working.title,
              siteName: working.siteName,
              favicon: working.favicon,
              coverImage: working.coverImage,
              description: working.description,
              excerpt: working.excerpt,
              healthStatus: working.healthStatus,
              httpStatus: working.httpStatus,
              latencyMs: working.latencyMs,
              finalUrl: working.finalUrl,
              errorMessage: working.errorMessage,
              checkedAt: working.checkedAt,
              summary: analysis.summary,
              highlights: analysis.highlights,
              category: analysis.category,
              tags: analysis.tags,
              aiGenerated: analysis.aiGenerated,
            });
            task.succeeded += 1;
          }
        } catch {
          task.failed += 1;
        } finally {
          task.completed += 1;
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, bookmarks.length) }, () => worker());
    await Promise.all(workers);

    if (!this.cancelledIds.has(task.id)) {
      task.status = 'completed';
      task.currentTitle = '';
      task.finishedAt = new Date().toISOString();
    }
  }
}

export const taskManager = new BatchTaskManager();
