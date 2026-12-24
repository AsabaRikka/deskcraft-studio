import { store } from '../store.js';
import { isValidHttpUrl } from '../scraper.js';
import { getOrCaptureWebPreview } from '../preview.js';
import { previewCacheTask } from '../previewCacheTask.js';

export function registerPreviewRoutes(app) {
  // Batch full-library preview pre-cache APIs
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

  // Real webpage visual preview (cached OG cover + Headless Chrome/Edge screenshot)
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
