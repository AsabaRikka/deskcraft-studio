import { store } from '../store.js';
import { browserSync } from '../browserSync.js';
import {
  getBrowserBookmarkTree,
  createRealBrowserFolder,
  renameRealBrowserFolder,
  deleteRealBrowserFolder,
  moveRealBrowserBookmarks,
  applyVirtualCategoriesToRealBrowser,
  smartReorganizeRealBrowser,
  cleanRealBrowserTitles,
  restoreBrowserBackup,
  unifyRealBrowsers,
} from '../browserFolders.js';

export function registerBrowserSyncRoutes(app) {
  // ---- Chrome & Edge Direct Sync APIs ----

  app.get('/api/sync/status', async (_req, res) => {
    try {
      const status = await browserSync.discoverProfiles();
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: err?.message || '获取同步状态失败' });
    }
  });

  app.put('/api/sync/config', async (req, res) => {
    try {
      const updated = await store.updateSyncConfig(req.body || {});
      await browserSync.refreshWatchers();
      res.json({ syncConfig: updated });
    } catch (err) {
      res.status(500).json({ error: err?.message || '更新同步设置失败' });
    }
  });

  app.post('/api/sync/pull', async (req, res) => {
    try {
      const browser = req.body?.browser || 'all';
      const profile = req.body?.profile;
      let result;
      if (browser === 'all') {
        result = await browserSync.pullAll({ removeDemoSeeds: true });
      } else {
        result = {
          [browser]: await browserSync.pullBrowser(browser, profile, { removeDemoSeeds: true }),
        };
      }
      const status = await browserSync.discoverProfiles();
      res.json({ ok: true, result, status });
    } catch (err) {
      res.status(500).json({ error: err?.message || '同步拉取失败' });
    }
  });

  app.post('/api/sync/push', async (req, res) => {
    try {
      const browser = req.body?.browser;
      const organizeByCategory = Boolean(req.body?.organizeByCategory);
      const forceWhileRunning = Boolean(req.body?.forceWhileRunning);

      if (browser !== 'chrome' && browser !== 'edge') {
        return res.status(400).json({ error: '请指定 chrome 或 edge' });
      }

      const result = await browserSync.pushToLocalFile(browser, {
        organizeByCategory,
        forceWhileRunning,
      });
      const status = await browserSync.discoverProfiles();
      res.json({ ok: true, result, status });
    } catch (err) {
      const code = err?.code === 'BROWSER_RUNNING' ? 409 : 500;
      res.status(code).json({
        error: err?.message || '写回浏览器失败',
        code: err?.code || 'PUSH_FAILED',
      });
    }
  });

  app.post('/api/sync/align', async (req, res) => {
    try {
      const sourceBrowser = req.body?.sourceBrowser || 'all';
      const targetBrowser = req.body?.targetBrowser;
      if (targetBrowser !== 'chrome' && targetBrowser !== 'edge') {
        return res.status(400).json({ error: '请选择同步目标浏览器' });
      }
      const result = await browserSync.queueCrossBrowserAlign({ sourceBrowser, targetBrowser });
      const status = await browserSync.discoverProfiles();
      res.json({ ok: true, ...result, status });
    } catch (err) {
      res.status(500).json({ error: err?.message || '跨浏览器对齐失败' });
    }
  });

  app.post('/api/sync/ops/clear', async (req, res) => {
    const browser = req.body?.browser;
    if (browser) {
      const ids = store.getPendingSyncOps(browser).map((o) => o.id);
      await store.clearSyncOps(ids);
    } else {
      await store.clearSyncOps();
    }
    res.json({ ok: true, pendingOps: store.getPendingSyncOps() });
  });

  // ---- Live Browser Extension Bridge APIs ----

  app.post('/api/sync/bridge/heartbeat', (req, res) => {
    browserSync.recordBridgeHeartbeat(req.body || {});
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.get('/api/sync/bridge/pending', (req, res) => {
    const browser = String(req.query.browser || '');
    if (browser === 'chrome' || browser === 'edge') {
      browserSync.recordBridgeHeartbeat({ browser });
    }
    const ops = store.getPendingSyncOps(browser || undefined);
    res.json({ ops });
  });

  app.post('/api/sync/bridge/ack', async (req, res) => {
    const { opId, nodeId, browser, bookmarkId } = req.body || {};
    if (opId) {
      await store.ackSyncOp(opId, { nodeId, browser, bookmarkId });
    }
    res.json({ ok: true });
  });

  app.post('/api/sync/bridge/event', async (req, res) => {
    try {
      await browserSync.handleBridgeEvent(req.body || {});
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err?.message || '处理浏览器实时事件失败' });
    }
  });

  // ---- Real Browser Folder Management APIs (Local Chrome / Edge Direct Edit) ----

  app.get('/api/browser-folders/:browser/tree', async (req, res) => {
    try {
      const data = await getBrowserBookmarkTree(req.params.browser);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err?.message || '读取浏览器收藏夹目录失败' });
    }
  });

  app.post('/api/browser-folders/:browser/create', async (req, res) => {
    try {
      const result = await createRealBrowserFolder(req.params.browser, req.body || {});
      res.json(result);
    } catch (err) {
      res.status(err?.code === 'BROWSER_RUNNING' ? 409 : 400).json({
        error: err?.message || '新建浏览器文件夹失败',
        code: err?.code || 'ERROR',
      });
    }
  });

  app.post('/api/browser-folders/:browser/rename', async (req, res) => {
    try {
      const result = await renameRealBrowserFolder(req.params.browser, req.body || {});
      res.json(result);
    } catch (err) {
      res.status(err?.code === 'BROWSER_RUNNING' ? 409 : 400).json({
        error: err?.message || '重命名浏览器文件夹失败',
        code: err?.code || 'ERROR',
      });
    }
  });

  app.post('/api/browser-folders/:browser/delete', async (req, res) => {
    try {
      const result = await deleteRealBrowserFolder(req.params.browser, req.body || {});
      res.json(result);
    } catch (err) {
      res.status(err?.code === 'BROWSER_RUNNING' ? 409 : 400).json({
        error: err?.message || '删除浏览器文件夹失败',
        code: err?.code || 'ERROR',
      });
    }
  });

  app.post('/api/browser-folders/:browser/move', async (req, res) => {
    try {
      const result = await moveRealBrowserBookmarks(req.params.browser, req.body || {});
      res.json(result);
    } catch (err) {
      res.status(err?.code === 'BROWSER_RUNNING' ? 409 : 400).json({
        error: err?.message || '移动浏览器书签失败',
        code: err?.code || 'ERROR',
      });
    }
  });

  app.post('/api/browser-folders/:browser/apply-virtual', async (req, res) => {
    try {
      const result = await applyVirtualCategoriesToRealBrowser(req.params.browser, req.body || {});
      res.json(result);
    } catch (err) {
      res.status(err?.code === 'BROWSER_RUNNING' ? 409 : 400).json({
        error: err?.message || '同步虚拟分类到浏览器失败',
        code: err?.code || 'ERROR',
      });
    }
  });

  app.post('/api/browser-folders/:browser/smart-reorg', async (req, res) => {
    try {
      const result = await smartReorganizeRealBrowser(req.params.browser, req.body || {});
      res.json(result);
    } catch (err) {
      res.status(err?.code === 'BROWSER_RUNNING' ? 409 : 400).json({
        error: err?.message || '智能整理真实浏览器收藏夹失败',
        code: err?.code || 'ERROR',
      });
    }
  });

  app.post('/api/browser-folders/:browser/clean-titles', async (req, res) => {
    try {
      const result = await cleanRealBrowserTitles(req.params.browser, req.body || {});
      res.json(result);
    } catch (err) {
      res.status(err?.code === 'BROWSER_RUNNING' ? 409 : 400).json({
        error: err?.message || '批量净化书签名称失败',
        code: err?.code || 'ERROR',
      });
    }
  });

  app.post('/api/browser-folders/unify', async (req, res) => {
    try {
      const result = await unifyRealBrowsers(req.body || {});
      res.json(result);
    } catch (err) {
      res.status(err?.code === 'BROWSER_RUNNING' ? 409 : 400).json({
        error: err?.message || '双端统一 Edge 与 Chrome 收藏夹失败',
        code: err?.code || 'ERROR',
      });
    }
  });

  app.post('/api/browser-folders/:browser/restore', async (req, res) => {
    try {
      const result = await restoreBrowserBackup(req.params.browser, req.body || {});
      res.json(result);
    } catch (err) {
      res.status(err?.code === 'BROWSER_RUNNING' ? 409 : 400).json({
        error: err?.message || '还原浏览器书签备份失败',
        code: err?.code || 'ERROR',
      });
    }
  });
}
