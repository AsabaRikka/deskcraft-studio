import { store } from '../store.js';
import { checkLinkHealth, isValidHttpUrl, scrapeBookmark } from '../scraper.js';
import { parseBookmarksHtml, exportToNetscapeHtml } from '../parser.js';
import { aiAnalyzeBookmark, localAnalyzeBookmark, aiFollowupBookmark } from '../ai.js';
import { browserSync } from '../browserSync.js';
import { buildStats, upload } from './helpers.js';

export function registerBookmarkRoutes(app) {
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

  // Bulk delete bookmarks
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

  // Bulk update bookmarks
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

  // Interactive AI follow-up chat or task extraction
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

    if (bm.summary) lines.push('## 核心概要', '', bm.summary, '');
    if (bm.highlights?.length) {
      lines.push('## 核心看点', '');
      for (const h of bm.highlights) lines.push(`- ${h}`);
      lines.push('');
    }
    if (bm.notes) lines.push('## 个人备注', '', bm.notes, '');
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
}
