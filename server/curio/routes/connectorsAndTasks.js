import { store } from '../store.js';
import { testAiConnection } from '../ai.js';
import { taskManager } from '../tasks.js';
import {
  ingestPlatformItems,
  importChatExportFile,
  pullPublicBilibiliFavlist,
} from '../connectors.js';
import { upload } from './helpers.js';

export function registerConnectorAndTaskRoutes(app) {
  // ---- Multi-Platform Connectors ----

  app.post('/api/connectors/ingest', async (req, res) => {
    try {
      const { platform, itemType, items } = req.body || {};
      const result = await ingestPlatformItems({ platform, itemType, items });
      res.json({ ok: true, platform, ...result });
    } catch (err) {
      res.status(400).json({ error: err?.message || '多平台条目同步失败' });
    }
  });

  app.post('/api/connectors/import-chats', upload.single('file'), async (req, res) => {
    try {
      const platformHint = String(req.body?.platform || 'auto');
      let text = '';
      let fileName = '';

      if (req.file) {
        text = req.file.buffer.toString('utf8');
        fileName = req.file.originalname || '';
      } else if (typeof req.body?.text === 'string') {
        text = req.body.text;
      } else {
        return res.status(400).json({ error: '请上传 ChatGPT conversations.json 或 Gemini Takeout 文件' });
      }

      const result = await importChatExportFile({ fileName, text, platformHint });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err?.message || '解析对话导出文件失败' });
    }
  });

  app.post('/api/connectors/bilibili-public', async (req, res) => {
    try {
      const input = req.body?.input || req.body?.url || req.body?.mediaId || '';
      const result = await pullPublicBilibiliFavlist(input);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({ error: err?.message || '拉取 B站公开收藏夹失败' });
    }
  });

  // ---- Batch Tasks ----

  app.get('/api/tasks/active', (_req, res) => {
    res.json({ task: taskManager.getActiveTask() });
  });

  app.post('/api/tasks/health-check', (req, res) => {
    try {
      const scope = req.body?.scope || 'all';
      const limit = Number(req.body?.limit || 0);
      let ids = Array.isArray(req.body?.ids) ? req.body.ids : null;
      if (!ids && scope === 'unchecked') {
        ids = store
          .getBookmarks()
          .filter((b) => !b.healthStatus || b.healthStatus === 'unchecked')
          .map((b) => b.id);
      }
      if (!ids && scope === 'all') {
        ids = store.getBookmarks().map((b) => b.id);
      }
      if (limit > 0 && Array.isArray(ids)) {
        ids = ids.slice(0, limit);
      }
      const task = taskManager.startTask({ type: 'health-check', ids });
      res.json({ task });
    } catch (err) {
      res.status(409).json({ error: err?.message || '无法启动测活任务' });
    }
  });

  app.post('/api/tasks/organize', (req, res) => {
    try {
      const scope = req.body?.scope || 'unsummarized';
      const limit = Number(req.body?.limit || 0);
      let ids = Array.isArray(req.body?.ids) ? req.body.ids : null;
      if (!ids && scope === 'unsummarized') {
        ids = store
          .getBookmarks()
          .filter((b) => !b.summary || b.category === '未分类')
          .map((b) => b.id);
      }
      if (!ids && scope === 'all') {
        ids = store.getBookmarks().map((b) => b.id);
      }
      if (limit > 0 && Array.isArray(ids)) {
        ids = ids.slice(0, limit);
      }
      const task = taskManager.startTask({ type: 'organize', ids });
      res.json({ task });
    } catch (err) {
      res.status(409).json({ error: err?.message || '无法启动智能整理任务' });
    }
  });

  app.post('/api/tasks/:id/cancel', (req, res) => {
    const ok = taskManager.cancelTask(req.params.id);
    res.json({ ok });
  });

  // ---- Settings ----

  app.get('/api/settings', (_req, res) => {
    res.json({ settings: store.getSettings() });
  });

  app.put('/api/settings', async (req, res) => {
    try {
      const updated = await store.updateSettings(req.body || {});
      res.json({ settings: updated });
    } catch (err) {
      res.status(500).json({ error: err?.message || '保存设置失败' });
    }
  });

  app.post('/api/settings/test-ai', async (req, res) => {
    try {
      const payload = { ...store.getSettings(), ...(req.body || {}) };
      const result = await testAiConnection(payload);
      res.json(result);
    } catch (err) {
      res.status(400).json({ ok: false, error: err?.message || '连接测试失败' });
    }
  });
}
