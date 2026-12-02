import multer from 'multer';
import { store } from './store.js';
import { checkLinkHealth, isValidHttpUrl, scrapeBookmark } from './scraper.js';
import { parseBookmarksHtml, exportToNetscapeHtml } from './parser.js';
import { aiAnalyzeBookmark, localAnalyzeBookmark, testAiConnection, aiFollowupBookmark } from './ai.js';
import { taskManager } from './tasks.js';
import { browserSync } from './browserSync.js';
import { ALL_PLATFORM_IDS, resolveItemPlatform } from './platforms.js';
import {
  ingestPlatformItems,
  importChatExportFile,
  pullPublicBilibiliFavlist,
} from './connectors.js';
import { todoManager } from './todo.js';
import { workspaceStore } from './workspaceStore.js';
import { getOrCaptureWebPreview } from './preview.js';
import { previewCacheTask } from './previewCacheTask.js';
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
} from './browserFolders.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

export async function initCurioServices() {
  await store.init();
  await todoManager.init();
  await workspaceStore.init();
  await browserSync.initAutoSync();
}

export function registerCurioRoutes(app) {

function buildStats(bookmarks, configuredCategories) {
  const byCategory = {};
  for (const c of configuredCategories) {
    byCategory[c] = 0;
  }

  const byHealth = {
    live: 0,
    redirect: 0,
    dead: 0,
    timeout: 0,
    unchecked: 0,
  };

  const bySource = {
    chrome: 0,
    edge: 0,
    both: 0,
    curio: 0,
  };

  const byPlatform = {};
  for (const pid of ALL_PLATFORM_IDS) {
    byPlatform[pid] = 0;
  }

  const byItemType = {
    bookmark: 0,
    media: 0,
    chat: 0,
  };

  const tagCounts = {};
  let favorites = 0;
  let unsummarized = 0;
  let needsCleanup = 0;

  for (const bm of bookmarks) {
    const cat = bm.category || '未分类';
    byCategory[cat] = (byCategory[cat] || 0) + 1;

    const hs = bm.healthStatus || 'unchecked';
    byHealth[hs] = (byHealth[hs] || 0) + 1;

    const sources = Array.isArray(bm.sources) ? bm.sources : ['curio'];
    const hasChrome = sources.includes('chrome');
    const hasEdge = sources.includes('edge');
    if (hasChrome) bySource.chrome += 1;
    if (hasEdge) bySource.edge += 1;
    if (hasChrome && hasEdge) bySource.both += 1;
    if (!hasChrome && !hasEdge) bySource.curio += 1;

    const plat = resolveItemPlatform(bm);
    if (plat && plat in byPlatform) {
      byPlatform[plat] += 1;
    }

    const itype = bm.itemType || 'bookmark';
    byItemType[itype] = (byItemType[itype] || 0) + 1;

    if (bm.favorite) favorites += 1;
    if (!bm.summary) unsummarized += 1;
    if (bm.needsSourceCleanup) needsCleanup += 1;

    if (Array.isArray(bm.tags)) {
      for (const t of bm.tags) {
        tagCounts[t] = (tagCounts[t] || 0) + 1;
      }
    }
  }

  const topTags = Object.entries(tagCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([name, count]) => ({ name, count }));

  return {
    total: bookmarks.length,
    favorites,
    unsummarized,
    needsCleanup,
    byCategory,
    byHealth,
    bySource,
    byPlatform,
    byItemType,
    topTags,
  };
}

// Health ping
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// List bookmarks + computed stats
app.get('/api/bookmarks', (_req, res) => {
  const bookmarks = store.getBookmarks();
  const settings = store.getSettings();
  res.json({
    bookmarks,
    stats: buildStats(bookmarks, settings.categories),
  });
});

// Create bookmark (auto scrape + health check + AI/local summary & smart category + queue browser sync)
app.post('/api/bookmarks', async (req, res) => {
  try {
    let rawUrl = String(req.body?.url || '').trim();
    if (!rawUrl) {
      return res.status(400).json({ error: '请输入有效的网页链接' });
    }
    if (!/^https?:\/\//i.test(rawUrl)) {
      rawUrl = `https://${rawUrl}`;
    }
    if (!isValidHttpUrl(rawUrl)) {
      return res.status(400).json({ error: '链接格式不正确，仅支持 http/https' });
    }

    const existing = store.findByUrl(rawUrl);
    if (existing) {
      return res.status(409).json({
        error: '该链接已存在于书签库中',
        bookmark: existing,
      });
    }

    const settings = store.getSettings();
    const scraped = await scrapeBookmark(rawUrl, settings.timeoutMs);

    const draft = {
      url: rawUrl,
      title: req.body?.title?.trim() || scraped.title,
      siteName: scraped.siteName,
      domain: scraped.domain,
      favicon: scraped.favicon,
      coverImage: req.body?.coverImage?.trim() || scraped.coverImage,
      description: scraped.description,
      excerpt: scraped.excerpt,
      originalFolder: req.body?.originalFolder?.trim() || '',
      notes: req.body?.notes?.trim() || '',
      healthStatus: scraped.healthStatus,
      httpStatus: scraped.httpStatus,
      latencyMs: scraped.latencyMs,
      finalUrl: scraped.finalUrl,
      errorMessage: scraped.errorMessage,
      checkedAt: scraped.checkedAt,
    };

    let analysis;
    try {
      analysis = await aiAnalyzeBookmark(draft, settings);
    } catch {
      analysis = localAnalyzeBookmark(draft, settings.categories);
    }

    const syncTargets = Array.isArray(req.body?.syncTargets) ? req.body.syncTargets : null;

    const created = await store.addBookmark({
      ...draft,
      summary: req.body?.summary?.trim() || analysis.summary,
      highlights: analysis.highlights,
      category: req.body?.category?.trim() || analysis.category,
      tags: Array.isArray(req.body?.tags) && req.body.tags.length > 0 ? req.body.tags : analysis.tags,
      aiGenerated: analysis.aiGenerated,
      sources: syncTargets?.length ? syncTargets : ['curio'],
    });

    if (store.getSyncConfig().syncEditsBack !== false) {
      await browserSync.enqueueChange({
        op: 'add',
        browsers: syncTargets,
        bookmark: created,
      });
    }

    res.status(201).json({ bookmark: created });
  } catch (err) {
    res.status(500).json({ error: err?.message || '添加书签失败' });
  }
});

// Update single bookmark (and queue two-way sync to connected browsers)
app.patch('/api/bookmarks/:id', async (req, res) => {
  try {
    const prev = store.getBookmarkById(req.params.id);
    if (!prev) return res.status(404).json({ error: '书签不存在' });

    const allowed = [
      'title',
      'url',
      'summary',
      'highlights',
      'category',
      'tags',
      'notes',
      'favorite',
      'coverImage',
      'originalFolder',
      'needsSourceCleanup',
    ];
    const patch = {};
    for (const key of allowed) {
      if (key in req.body) {
        patch[key] = req.body[key];
      }
    }
    const updated = await store.updateBookmark(req.params.id, patch);

    // Queue update to browsers if title, url, or category changed
    const syncRelevant =
      ('title' in patch && patch.title !== prev.title) ||
      ('url' in patch && patch.url !== prev.url) ||
      ('category' in patch && patch.category !== prev.category);

    if (syncRelevant && store.getSyncConfig().syncEditsBack !== false) {
      const targetBrowsers = (updated.sources || []).filter((s) => s === 'chrome' || s === 'edge');
      if (targetBrowsers.length > 0) {
        await browserSync.enqueueChange({
          op: 'update',
          browsers: targetBrowsers,
          bookmark: updated,
          prevUrl: prev.url,
        });
      }
    }

    res.json({ bookmark: updated });
  } catch (err) {
    res.status(500).json({ error: err?.message || '更新失败' });
  }
});

// Delete single bookmark (and queue removal from connected browsers)
app.delete('/api/bookmarks/:id', async (req, res) => {
  const prev = store.getBookmarkById(req.params.id);
  if (!prev) return res.status(404).json({ error: '书签不存在' });

  await store.deleteBookmark(req.params.id);

  if (store.getSyncConfig().syncEditsBack !== false) {
    const targetBrowsers = (prev.sources || []).filter((s) => s === 'chrome' || s === 'edge');
    if (targetBrowsers.length > 0) {
      await browserSync.enqueueChange({
        op: 'delete',
        browsers: targetBrowsers,
        bookmark: prev,
      });
    }
  }

  res.json({ ok: true });
});

// Bulk delete bookmarks (e.g. remove all dead links & queue removal from browsers)
app.post('/api/bookmarks/bulk-delete', async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  if (ids.length === 0) {
    return res.status(400).json({ error: '未指定要删除的书签' });
  }

  const targets = ids.map((id) => store.getBookmarkById(id)).filter(Boolean);
  const removed = await store.deleteMany(ids);

  if (store.getSyncConfig().syncEditsBack !== false) {
    for (const bm of targets) {
      const targetBrowsers = (bm.sources || []).filter((s) => s === 'chrome' || s === 'edge');
      if (targetBrowsers.length > 0) {
        await browserSync.enqueueChange({
          op: 'delete',
          browsers: targetBrowsers,
          bookmark: bm,
        });
      }
    }
  }

  res.json({ ok: true, removed });
});

// Bulk update bookmarks (move category, add tags, mark favorite, mark source-cleanup queue)
app.post('/api/bookmarks/bulk-update', async (req, res) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const { category, addTag, favorite, needsSourceCleanup } = req.body || {};
    if (ids.length === 0) {
      return res.status(400).json({ error: '未选择任何书签' });
    }

    let updatedCount = 0;
    const syncBack = store.getSyncConfig().syncEditsBack !== false;

    for (const id of ids) {
      const bm = store.getBookmarkById(id);
      if (!bm) continue;

      const patch = {};
      if (category) patch.category = category;
      if (typeof favorite === 'boolean') patch.favorite = favorite;
      if (typeof needsSourceCleanup === 'boolean') patch.needsSourceCleanup = needsSourceCleanup;
      if (addTag && String(addTag).trim()) {
        const cleaned = String(addTag).replace(/^#/, '').trim();
        patch.tags = [...new Set([...(bm.tags || []), cleaned])];
      }

      if (Object.keys(patch).length > 0) {
        const updated = await store.updateBookmark(id, patch);
        updatedCount += 1;

        if (category && category !== bm.category && syncBack) {
          const targetBrowsers = (updated.sources || []).filter((s) => s === 'chrome' || s === 'edge');
          if (targetBrowsers.length > 0) {
            await browserSync.enqueueChange({
              op: 'update',
              browsers: targetBrowsers,
              bookmark: updated,
              prevUrl: bm.url,
            });
          }
        }
      }
    }

    res.json({ ok: true, updatedCount });
  } catch (err) {
    res.status(500).json({ error: err?.message || '批量更新失败' });
  }
});

// Interactive AI follow-up chat or task extraction on any bookmark / saved AI conversation
app.post('/api/bookmarks/:id/followup', async (req, res) => {
  try {
    const bm = store.getBookmarkById(req.params.id);
    if (!bm) return res.status(404).json({ error: '记录不存在' });

    const mode = req.body?.mode === 'extract-tasks' ? 'extract-tasks' : 'chat';
    const question = String(req.body?.question || '').trim();
    if (mode === 'chat' && !question) {
      return res.status(400).json({ error: '请输入你想继续追问的内容' });
    }

    const settings = store.getSettings();
    const result = await aiFollowupBookmark(bm, { question, mode }, settings);

    if (mode === 'chat') {
      const now = new Date().toISOString();
      const nextMessages = [
        ...(Array.isArray(bm.messages) ? bm.messages : []),
        { role: 'user', text: question, timestamp: now },
        { role: 'assistant', text: result.answer, timestamp: now },
      ].slice(-50);

      const updated = await store.updateBookmark(bm.id, {
        messages: nextMessages,
        messageCount: nextMessages.length,
      });

      return res.json({
        ok: true,
        answer: result.answer,
        aiGenerated: result.aiGenerated,
        bookmark: updated,
      });
    }

    return res.json({ ok: true, tasks: result.tasks || [], aiGenerated: result.aiGenerated });
  } catch (err) {
    res.status(500).json({ error: err?.message || 'AI 交互失败' });
  }
});

// Export single bookmark or AI conversation as Markdown note
app.get('/api/bookmarks/:id/export-md', (req, res) => {
  const bm = store.getBookmarkById(req.params.id);
  if (!bm) return res.status(404).json({ error: '记录不存在' });

  const lines = [
    `# ${bm.title}`,
    '',
    `- **链接**：${bm.url}`,
    `- **分类**：${bm.category || '未分类'}`,
    bm.platform ? `- **平台**：${bm.platform}` : null,
    bm.author ? `- **创作者**：${bm.author}` : null,
    bm.tags?.length ? `- **标签**：${bm.tags.map((t) => `#${t}`).join(' ')}` : null,
    `- **收录时间**：${bm.createdAt || ''}`,
    '',
  ].filter((l) => l !== null);

  if (bm.summary) {
    lines.push('## 核心概要', '', bm.summary, '');
  }
  if (bm.highlights?.length) {
    lines.push('## 核心看点', '');
    for (const h of bm.highlights) lines.push(`- ${h}`);
    lines.push('');
  }
  if (bm.notes) {
    lines.push('## 个人备注', '', bm.notes, '');
  }
  if (bm.messages?.length) {
    lines.push('## 对话记录', '');
    for (const m of bm.messages) {
      lines.push(`### ${m.role === 'user' ? '我' : 'AI'}`, '', m.text, '');
    }
  }

  const safeName = (bm.title || 'curio-note').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(`${safeName}.md`)}`
  );
  return res.send(lines.join('\n'));
});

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

// Single link health check
app.post('/api/bookmarks/:id/check', async (req, res) => {
  try {
    const bm = store.getBookmarkById(req.params.id);
    if (!bm) return res.status(404).json({ error: '书签不存在' });
    const settings = store.getSettings();
    const health = await checkLinkHealth(bm.url, settings.timeoutMs);
    const updated = await store.updateBookmark(bm.id, health);
    res.json({ bookmark: updated });
  } catch (err) {
    res.status(500).json({ error: err?.message || '检测失败' });
  }
});

// Single bookmark re-scrape + AI/local summarize & smart categorize
app.post('/api/bookmarks/:id/enrich', async (req, res) => {
  try {
    const bm = store.getBookmarkById(req.params.id);
    if (!bm) return res.status(404).json({ error: '书签不存在' });

    const settings = store.getSettings();
    let merged = { ...bm };

    // For AI chat items with stored transcript messages, summarize directly without failing on login-walled URLs
    const hasChatTranscript = bm.itemType === 'chat' && Array.isArray(bm.messages) && bm.messages.length > 0;
    if (!hasChatTranscript) {
      const scraped = await scrapeBookmark(bm.url, settings.timeoutMs);
      merged = {
        ...bm,
        title: scraped.title && scraped.title !== bm.domain ? scraped.title : bm.title,
        siteName: scraped.siteName || bm.siteName,
        favicon: scraped.favicon || bm.favicon,
        coverImage: scraped.coverImage || bm.coverImage,
        description: scraped.description || bm.description,
        excerpt: scraped.excerpt || bm.excerpt,
        healthStatus: scraped.healthStatus,
        httpStatus: scraped.httpStatus,
        latencyMs: scraped.latencyMs,
        finalUrl: scraped.finalUrl,
        errorMessage: scraped.errorMessage,
        checkedAt: scraped.checkedAt,
      };
    }

    let analysis;
    let aiWarning = '';
    try {
      analysis = await aiAnalyzeBookmark(merged, settings);
    } catch (err) {
      aiWarning = err?.message || 'AI 调用失败，已使用本地引擎生成';
      analysis = localAnalyzeBookmark(merged, settings.categories);
    }

    const updated = await store.updateBookmark(bm.id, {
      title: merged.title,
      siteName: merged.siteName,
      favicon: merged.favicon,
      coverImage: merged.coverImage,
      description: merged.description,
      excerpt: merged.excerpt,
      healthStatus: merged.healthStatus,
      httpStatus: merged.httpStatus,
      latencyMs: merged.latencyMs,
      finalUrl: merged.finalUrl,
      errorMessage: merged.errorMessage,
      checkedAt: merged.checkedAt,
      summary: analysis.summary,
      highlights: analysis.highlights,
      category: analysis.category,
      tags: analysis.tags,
      aiGenerated: analysis.aiGenerated,
    });

    res.json({ bookmark: updated, aiWarning });
  } catch (err) {
    res.status(500).json({ error: err?.message || '刷新与整理失败' });
  }
});

// ---- Multi-Platform Connectors (Bilibili, Xiaohongshu, Douyin, Gemini, ChatGPT, MuseAI, Doubao) ----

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

// Import bookmarks from Netscape HTML file or pasted text/JSON
app.post('/api/bookmarks/import', upload.single('file'), async (req, res) => {
  try {
    let parsedItems = [];

    if (req.file) {
      const text = req.file.buffer.toString('utf8');
      if (req.file.originalname.endsWith('.json')) {
        const json = JSON.parse(text);
        const list = Array.isArray(json) ? json : json.bookmarks || [];
        parsedItems = list.filter((i) => i?.url && isValidHttpUrl(i.url));
      } else {
        parsedItems = parseBookmarksHtml(text);
      }
    } else if (typeof req.body?.html === 'string') {
      parsedItems = parseBookmarksHtml(req.body.html);
    } else if (Array.isArray(req.body?.items)) {
      parsedItems = req.body.items.filter((i) => i?.url && isValidHttpUrl(i.url));
    } else {
      return res.status(400).json({ error: '请上传浏览器导出的 HTML 书签文件' });
    }

    if (parsedItems.length === 0) {
      return res.status(400).json({ error: '未在文件中解析到有效的 http/https 书签链接' });
    }

    const settings = store.getSettings();
    const preCategorized = parsedItems.map((item) => {
      const local = localAnalyzeBookmark(item, settings.categories);
      return {
        ...item,
        category: item.category || local.category,
        tags: item.tags?.length ? item.tags : local.tags,
        summary: item.summary || '',
      };
    });

    const { added, skipped } = await store.addManyBookmarks(preCategorized);

    res.json({
      ok: true,
      parsed: parsedItems.length,
      addedCount: added.length,
      skippedCount: skipped,
      addedIds: added.map((b) => b.id),
    });
  } catch (err) {
    res.status(500).json({ error: err?.message || '导入解析失败' });
  }
});

// Export bookmarks (HTML or JSON)
app.get('/api/bookmarks/export', (req, res) => {
  const format = String(req.query.format || 'html').toLowerCase();
  const bookmarks = store.getBookmarks();

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="curio-bookmarks.json"');
    return res.send(JSON.stringify({ exportedAt: new Date().toISOString(), bookmarks }, null, 2));
  }

  const html = exportToNetscapeHtml(bookmarks);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="curio-bookmarks.html"');
  return res.send(html);
});

// Reset demo collection
app.post('/api/bookmarks/reset-demo', async (_req, res) => {
  const bookmarks = await store.resetDemo();
  res.json({ ok: true, count: bookmarks.length });
});

// Batch tasks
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

// Settings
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

// Real Browser Folder Management APIs (Direct Chrome / Edge folder tree editing!)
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

// Batch full-library preview pre-cache APIs (with proxy diagnostics)
app.get('/api/curio/preview/precache/status', async (_req, res) => {
  try {
    const status = await previewCacheTask.getStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err?.message || '获取预览缓存状态失败' });
  }
});

app.post('/api/curio/preview/precache', async (req, res) => {
  try {
    const force = Boolean(req.body?.force);
    const result = await previewCacheTask.start({ force });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err?.message || '启动全库预览缓存失败' });
  }
});

app.post('/api/curio/preview/precache/cancel', (_req, res) => {
  res.json(previewCacheTask.cancel());
});

// Real webpage visual preview (cached OG cover + Headless Chrome/Edge screenshot!)
app.get('/api/curio/preview', async (req, res) => {
  try {
    const id = String(req.query.id || '').trim();
    const force = req.query.refresh === '1';
    const bm = id ? store.getBookmarkById?.(id) || store.getBookmarks().find((b) => b.id === id) : null;
    const targetUrl = String(req.query.url || bm?.finalUrl || bm?.url || '').trim();
    if (!isValidHttpUrl(targetUrl)) return res.status(400).end();

    const preview = await getOrCaptureWebPreview({ url: targetUrl, force });
    if (!preview || !preview.filePath) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.status(404).end();
    }

    // Persist discovered preview & natural waterfall aspectHint onto bookmark (non-blocking)
    if (bm && (!bm.coverImage || force || bm.aspectHint !== preview.aspectHint)) {
      const previewApiUrl = `/api/curio/preview?id=${encodeURIComponent(bm.id)}`;
      store
        .updateBookmark(bm.id, {
          coverImage: previewApiUrl,
          aspectHint: preview.aspectHint || bm.aspectHint || 'landscape',
        })
        .catch(() => {});
    }

    const etag = `W/"${Math.floor(preview.mtimeMs)}-${preview.size}"`;
    res.setHeader('Content-Type', preview.mime);
    res.setHeader('ETag', etag);
    res.setHeader('X-Preview-Source', preview.source || 'cache');
    res.setHeader('Cache-Control', force ? 'no-cache' : 'public, max-age=86400, stale-while-revalidate=86400');
    if (!force && req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
    return res.sendFile(preview.filePath);
  } catch {
    return res.status(500).end();
  }
});

// Safe image proxy (with CDN referer support for Bilibili / Xiaohongshu / Douyin thumbnails)
app.get('/api/image-proxy', async (req, res) => {
  const target = String(req.query.url || '').trim();
  if (!isValidHttpUrl(target)) {
    return res.status(400).end();
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const host = new URL(target).hostname.toLowerCase();
    const headers = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    };
    if (host.includes('hdslb.com') || host.includes('bilibili.com')) {
      headers.Referer = 'https://www.bilibili.com/';
    } else if (host.includes('xhscdn.com') || host.includes('xiaohongshu.com')) {
      headers.Referer = 'https://www.xiaohongshu.com/';
    } else if (host.includes('douyinpic.com') || host.includes('bytedance.com') || host.includes('douyin.com')) {
      headers.Referer = 'https://www.douyin.com/';
    }
    const upstream = await fetch(target, {
      signal: controller.signal,
      headers,
    });
    if (!upstream.ok) return res.status(upstream.status).end();
    const ct = upstream.headers.get('content-type') || '';
    if (!ct.startsWith('image/')) return res.status(415).end();

    res.setHeader('Content-Type', ct);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const buf = Buffer.from(await upstream.arrayBuffer());
    return res.send(buf);
  } catch {
    return res.status(502).end();
  } finally {
    clearTimeout(timer);
  }
});
}
