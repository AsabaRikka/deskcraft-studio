import { store } from '../store.js';
import { todoManager } from '../todo.js';
import { workspaceStore } from '../workspaceStore.js';

export function registerEfficiencyRoutes(app) {
  // ---- Microsoft To Do & Plans APIs ----

  app.get('/api/todo', (_req, res) => {
    res.json(todoManager.getPublicState());
  });

  app.post('/api/todo/lists', async (req, res) => {
    try {
      const list = await todoManager.createList(req.body?.title);
      res.status(201).json({ list, state: todoManager.getPublicState() });
    } catch (err) {
      res.status(400).json({ error: err?.message || '创建清单失败' });
    }
  });

  app.delete('/api/todo/lists/:id', async (req, res) => {
    try {
      await todoManager.deleteList(req.params.id);
      res.json({ ok: true, state: todoManager.getPublicState() });
    } catch (err) {
      res.status(400).json({ error: err?.message || '删除清单失败' });
    }
  });

  app.post('/api/todo/tasks', async (req, res) => {
    try {
      const task = await todoManager.createTask(req.body || {});
      res.status(201).json({ task, state: todoManager.getPublicState() });
    } catch (err) {
      res.status(400).json({ error: err?.message || '创建任务失败' });
    }
  });

  app.patch('/api/todo/tasks/:id', async (req, res) => {
    try {
      const task = await todoManager.updateTask(req.params.id, req.body || {});
      if (!task) return res.status(404).json({ error: '任务不存在' });
      res.json({ task, state: todoManager.getPublicState() });
    } catch (err) {
      res.status(400).json({ error: err?.message || '更新任务失败' });
    }
  });

  app.delete('/api/todo/tasks/:id', async (req, res) => {
    const ok = await todoManager.deleteTask(req.params.id);
    if (!ok) return res.status(404).json({ error: '任务不存在' });
    res.json({ ok: true, state: todoManager.getPublicState() });
  });

  app.post('/api/todo/from-bookmarks', async (req, res) => {
    try {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const listId = req.body?.listId;
      const dueDate = req.body?.dueDate || null;
      const myDay = Boolean(req.body?.myDay ?? true);

      if (ids.length === 0) return res.status(400).json({ error: '未选择书签' });

      const created = [];
      for (const id of ids) {
        const bm = store.getBookmarkById(id);
        if (!bm) continue;
        const prefix = bm.itemType === 'chat' ? '复盘对话：' : bm.itemType === 'media' ? '查看收藏：' : '阅读跟进：';
        const task = await todoManager.createTask({
          listId,
          title: `${prefix}${bm.title}`,
          body: [bm.summary || bm.description || '', bm.notes ? `备注：${bm.notes}` : ''].filter(Boolean).join('\n'),
          dueDate,
          myDay,
          sourceBookmarkId: bm.id,
          sourceUrl: bm.url,
          sourcePlatform: bm.platform || bm.siteName || bm.domain,
        });
        created.push(task);
      }

      res.status(201).json({ ok: true, createdCount: created.length, tasks: created, state: todoManager.getPublicState() });
    } catch (err) {
      res.status(500).json({ error: err?.message || '转为待办任务失败' });
    }
  });

  app.post('/api/todo/ms/device-code', async (req, res) => {
    try {
      const result = await todoManager.startDeviceCodeFlow(req.body || {});
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err?.message || '无法启动微软授权' });
    }
  });

  app.post('/api/todo/ms/poll', async (_req, res) => {
    try {
      const result = await todoManager.pollDeviceCodeAuth();
      res.json(result);
    } catch (err) {
      res.status(400).json({ status: 'error', error: err?.message || '轮询授权状态失败' });
    }
  });

  app.post('/api/todo/ms/connect-token', async (req, res) => {
    try {
      const result = await todoManager.connectWithAccessToken(req.body?.token);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err?.message || 'Token 连接失败' });
    }
  });

  app.post('/api/todo/ms/sync', async (_req, res) => {
    try {
      const summary = await todoManager.syncWithMicrosoftTodo();
      res.json({ ok: true, summary, state: todoManager.getPublicState() });
    } catch (err) {
      res.status(400).json({ error: err?.message || '同步 Microsoft To Do 失败' });
    }
  });

  app.post('/api/todo/ms/disconnect', async (_req, res) => {
    const state = await todoManager.disconnectMicrosoft();
    res.json({ ok: true, state });
  });

  // ---- Sticky Notes APIs ----

  app.get('/api/stickies', (_req, res) => {
    res.json({ stickies: workspaceStore.getStickies() });
  });

  app.post('/api/stickies', async (req, res) => {
    try {
      const sticky = await workspaceStore.createSticky(req.body || {});
      res.status(201).json({ sticky, stickies: workspaceStore.getStickies() });
    } catch (err) {
      res.status(400).json({ error: err?.message || '创建便签失败' });
    }
  });

  app.patch('/api/stickies/:id', async (req, res) => {
    const sticky = await workspaceStore.updateSticky(req.params.id, req.body || {});
    if (!sticky) return res.status(404).json({ error: '便签不存在' });
    res.json({ sticky, stickies: workspaceStore.getStickies() });
  });

  app.delete('/api/stickies/:id', async (req, res) => {
    const ok = await workspaceStore.deleteSticky(req.params.id);
    if (!ok) return res.status(404).json({ error: '便签不存在' });
    res.json({ ok: true, stickies: workspaceStore.getStickies() });
  });

  // ---- Markdown Notes APIs ----

  app.get('/api/mdnotes', (_req, res) => {
    res.json({ notes: workspaceStore.getMdNotes() });
  });

  app.post('/api/mdnotes', async (req, res) => {
    try {
      const note = await workspaceStore.createMdNote(req.body || {});
      res.status(201).json({ note, notes: workspaceStore.getMdNotes() });
    } catch (err) {
      res.status(400).json({ error: err?.message || '创建笔记失败' });
    }
  });

  app.post('/api/mdnotes/from-bookmark/:id', async (req, res) => {
    const bm = store.getBookmarkById(req.params.id);
    if (!bm) return res.status(404).json({ error: '收藏不存在' });

    const lines = [
      `# ${bm.title}`,
      '',
      `- **原链接**：${bm.url}`,
      `- **分类**：${bm.category || '未分类'}`,
      bm.author ? `- **创作者**：${bm.author}` : null,
      bm.tags?.length ? `- **标签**：${bm.tags.map((t) => `#${t}`).join(' ')}` : null,
      '',
    ].filter((l) => l !== null);

    if (bm.summary) lines.push('## 核心概要', '', bm.summary, '');
    if (bm.highlights?.length) {
      lines.push('## 核心看点', '');
      for (const h of bm.highlights) lines.push(`- ${h}`);
      lines.push('');
    }
    if (bm.notes) lines.push('## 我的备注', '', bm.notes, '');
    if (bm.messages?.length) {
      lines.push('## AI 对话记录', '');
      for (const m of bm.messages) {
        lines.push(`### ${m.role === 'user' ? '我' : 'AI'}`, '', m.text, '');
      }
    }

    const note = await workspaceStore.createMdNote({
      title: bm.title,
      folder: bm.category || '收藏摘录',
      tags: bm.tags || [],
      content: lines.join('\n'),
      sourceBookmarkId: bm.id,
      sourceUrl: bm.url,
    });

    res.status(201).json({ note, notes: workspaceStore.getMdNotes() });
  });

  app.patch('/api/mdnotes/:id', async (req, res) => {
    const note = await workspaceStore.updateMdNote(req.params.id, req.body || {});
    if (!note) return res.status(404).json({ error: '笔记不存在' });
    res.json({ note, notes: workspaceStore.getMdNotes() });
  });

  app.delete('/api/mdnotes/:id', async (req, res) => {
    const ok = await workspaceStore.deleteMdNote(req.params.id);
    if (!ok) return res.status(404).json({ error: '笔记不存在' });
    res.json({ ok: true, notes: workspaceStore.getMdNotes() });
  });

  // ---- Calendar Events APIs ----

  app.get('/api/events', (_req, res) => {
    res.json({ events: workspaceStore.getEvents() });
  });

  app.post('/api/events', async (req, res) => {
    try {
      const event = await workspaceStore.createEvent(req.body || {});
      res.status(201).json({ event, events: workspaceStore.getEvents() });
    } catch (err) {
      res.status(400).json({ error: err?.message || '创建日程失败' });
    }
  });

  app.patch('/api/events/:id', async (req, res) => {
    const event = await workspaceStore.updateEvent(req.params.id, req.body || {});
    if (!event) return res.status(404).json({ error: '日程不存在' });
    res.json({ event, events: workspaceStore.getEvents() });
  });

  app.delete('/api/events/:id', async (req, res) => {
    const ok = await workspaceStore.deleteEvent(req.params.id);
    if (!ok) return res.status(404).json({ error: '日程不存在' });
    res.json({ ok: true, events: workspaceStore.getEvents() });
  });

  app.get('/api/events/export.ics', (_req, res) => {
    const ics = workspaceStore.exportIcs();
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="curio-calendar.ics"');
    res.send(ics);
  });
}
