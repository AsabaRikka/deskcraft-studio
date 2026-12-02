/**
 * Curio Webpage Visual Preview Engine
 * Generates & caches real webpage visual previews (OG social covers + Headless Chrome/Edge screenshots)
 * into `data/previews/` so the Curio masonry gallery displays rich live webpage previews in a true waterfall!
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import { cdpPool, detectActiveProxy, findLocalChromiumBinary } from './cdpScreenshot.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PREVIEW_DIR = path.resolve(__dirname, '../../data/previews');

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const EXT_BY_MIME = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function hashUrl(url) {
  return crypto.createHash('sha1').update(String(url || '').trim()).digest('hex').slice(0, 20);
}

function isLocalhostUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const h = u.hostname.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local');
  } catch {
    return false;
  }
}

/**
 * Pick an organic waterfall viewport aspect ratio by URL/domain so the masonry
 * waterfall flows naturally with varied card heights instead of flat rigid rows.
 */
export function pickViewportForUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const p = u.pathname.toLowerCase();
    if (/(xiaohongshu|reddit|zhihu|feishu|notion|yuque|juejin|substack|medium|mp\.weixin)/i.test(host)) {
      return { width: 980, height: 1120, aspectHint: 'portrait' };
    }
    if (/(space\.bilibili|bilibili\.com\/list|twitter|x\.com|weibo|douyin|dribbble|behance|pinterest)/i.test(host + p)) {
      return { width: 1080, height: 1040, aspectHint: 'square' };
    }
    if (isLocalhostUrl(rawUrl) || /(github|youtube|youtu\.be|vercel|figma|cloudflare)/i.test(host)) {
      return { width: 1280, height: 800, aspectHint: 'landscape' };
    }
    // Deterministic gentle variety for general web pages (portrait/square/landscape)
    const bucket = parseInt(hashUrl(rawUrl).slice(0, 2), 16) % 3;
    if (bucket === 0) return { width: 1240, height: 820, aspectHint: 'landscape' };
    if (bucket === 1) return { width: 1060, height: 980, aspectHint: 'square' };
    return { width: 960, height: 1080, aspectHint: 'portrait' };
  } catch {
    return { width: 1240, height: 820, aspectHint: 'landscape' };
  }
}

async function ensurePreviewDir() {
  if (!existsSync(PREVIEW_DIR)) {
    await fs.mkdir(PREVIEW_DIR, { recursive: true });
  }
}

async function findCachedFile(key) {
  for (const ext of ['.jpg', '.png', '.webp', '.gif']) {
    const full = path.join(PREVIEW_DIR, `${key}${ext}`);
    if (existsSync(full)) {
      try {
        const st = await fs.stat(full);
        if (st.size > 1500) {
          return { filePath: full, mime: MIME_BY_EXT[ext], size: st.size, mtimeMs: st.mtimeMs };
        }
      } catch {
        // ignore broken file
      }
    }
  }
  return null;
}

async function removeCachedFiles(key) {
  for (const ext of ['.jpg', '.png', '.webp', '.gif']) {
    await fs.unlink(path.join(PREVIEW_DIR, `${key}${ext}`)).catch(() => {});
  }
}

export function hasCachedPreviewSync(url) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  const key = hashUrl(url);
  for (const ext of ['.jpg', '.png', '.webp', '.gif']) {
    const full = path.join(PREVIEW_DIR, `${key}${ext}`);
    if (existsSync(full)) {
      try {
        if (statSync(full).size > 1500) return true;
      } catch {
        // ignore
      }
    }
  }
  return false;
}

export async function getPreviewCacheStats() {
  const proxy = detectActiveProxy();
  let fileCount = 0;
  let totalBytes = 0;
  try {
    if (existsSync(PREVIEW_DIR)) {
      const names = await fs.readdir(PREVIEW_DIR);
      for (const name of names) {
        if (!/\.(jpg|jpeg|png|webp|gif)$/i.test(name)) continue;
        try {
          const st = await fs.stat(path.join(PREVIEW_DIR, name));
          if (st.size > 1500) {
            fileCount += 1;
            totalBytes += st.size;
          }
        } catch {}
      }
    }
  } catch {}
  return {
    fileCount,
    totalMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
    proxy,
  };
}

async function fetchImageToCache(imageUrl, key, refererUrl = '') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(imageUrl, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'image/webp,image/png,image/jpeg,image/*,*/*;q=0.8',
        ...(refererUrl ? { Referer: refererUrl } : {}),
      },
    });
    if (!res.ok) return null;
    const rawMime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const ext = EXT_BY_MIME[rawMime];
    if (!ext) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    // Reject tiny icons/trackers (<5KB) or oversized (>8MB)
    if (buf.length < 5000 || buf.length > 8 * 1024 * 1024) return null;

    await ensurePreviewDir();
    await removeCachedFiles(key);
    const outPath = path.join(PREVIEW_DIR, `${key}${ext}`);
    await fs.writeFile(outPath, buf);
    const st = await fs.stat(outPath);
    return { filePath: outPath, mime: rawMime, size: st.size, mtimeMs: st.mtimeMs, source: 'og' };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function tryFastOgPreview(rawUrl, key) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }

  // 1. Direct GitHub repo social preview card (crisp & fast!)
  const ghMatch = u.hostname.toLowerCase() === 'github.com'
    ? /^\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(u.pathname)
    : null;
  if (ghMatch && !['topics', 'explore', 'settings', 'orgs', 'marketplace', 'search'].includes(ghMatch[1].toLowerCase())) {
    const ogUrl = `https://opengraph.githubassets.com/1/${ghMatch[1]}/${ghMatch[2]}`;
    const hit = await fetchImageToCache(ogUrl, key, rawUrl);
    if (hit) return { ...hit, aspectHint: 'landscape' };
  }

  // Skip slow HTML OG probing for localhost or login-walled SPAs (CDP screenshot is faster & cleaner!)
  if (isLocalhostUrl(rawUrl) || /(feishu\.cn|larksuite\.com|notion\.so|space\.bilibili\.com)/i.test(u.hostname)) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(rawUrl, {
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.startsWith('image/')) {
      return await fetchImageToCache(res.url || rawUrl, key, rawUrl);
    }
    if (!ct.includes('text/html') && !ct.includes('xhtml')) return null;

    // Read only head/first 160KB
    const reader = res.body?.getReader();
    let html = '';
    if (reader) {
      const dec = new TextDecoder('utf-8', { fatal: false });
      let received = 0;
      while (received < 160 * 1024) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        html += dec.decode(value, { stream: true });
        if (html.includes('</head>')) break;
      }
      await reader.cancel().catch(() => {});
    } else {
      html = (await res.text()).slice(0, 160 * 1024);
    }

    const $ = cheerio.load(html);
    const candidates = [
      $('meta[property="og:image:secure_url"]').attr('content'),
      $('meta[property="og:image"]').attr('content'),
      $('meta[name="twitter:image:src"]').attr('content'),
      $('meta[name="twitter:image"]').attr('content'),
      $('meta[itemprop="image"]').attr('content'),
    ]
      .map((s) => (s || '').trim())
      .filter(Boolean);

    for (const rawCand of candidates) {
      if (/favicon|logo\.svg|\.ico($|\?)/i.test(rawCand)) continue;
      let resolved;
      try {
        resolved = new URL(rawCand, res.url || rawUrl).href;
      } catch {
        continue;
      }
      const hit = await fetchImageToCache(resolved, key, res.url || rawUrl);
      if (hit) {
        const vp = pickViewportForUrl(rawUrl);
        return { ...hit, aspectHint: vp.aspectHint };
      }
    }
  } catch {
    // fall through to headless screenshot
  } finally {
    clearTimeout(timer);
  }
  return null;
}

// Fast local TCP reachability check (handles IPv4/IPv6 localhost AND self-signed HTTPS like Sunshine :47990)
async function resolveReachableLocalUrl(rawUrl) {
  const probeTcp = (host, port) =>
    new Promise((resolve) => {
      const sock = net.createConnection({ host, port, timeout: 400 });
      const done = (ok) => {
        sock.destroy();
        resolve(ok);
      };
      sock.once('connect', () => done(true));
      sock.once('timeout', () => done(false));
      sock.once('error', () => done(false));
    });

  try {
    const parsed = new URL(rawUrl);
    const port = Number(parsed.port) || (parsed.protocol === 'https:' ? 443 : 80);
    if (await probeTcp(parsed.hostname, port)) return rawUrl;
    if (parsed.hostname === '127.0.0.1') {
      if (await probeTcp('localhost', port)) {
        parsed.hostname = 'localhost';
        return parsed.href;
      }
    } else if (parsed.hostname === 'localhost') {
      if (await probeTcp('127.0.0.1', port)) {
        parsed.hostname = '127.0.0.1';
        return parsed.href;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function captureHeadlessScreenshot(rawUrl, key) {
  const browserBin = findLocalChromiumBinary();
  if (!browserBin) return null;

  let captureUrl = rawUrl;
  if (isLocalhostUrl(rawUrl)) {
    const reachable = await resolveReachableLocalUrl(rawUrl);
    if (!reachable) return null;
    captureUrl = reachable;
  }

  const vp = pickViewportForUrl(rawUrl);
  try {
    const buf = await cdpPool.captureJpegBuffer(captureUrl, {
      width: vp.width,
      height: vp.height,
      maxWaitMs: 4800,
    });
    if (!buf || buf.length < 3000) return null;

    await ensurePreviewDir();
    await removeCachedFiles(key);
    const outPath = path.join(PREVIEW_DIR, `${key}.jpg`);
    await fs.writeFile(outPath, buf);
    const finalStat = await fs.stat(outPath);
    return {
      filePath: outPath,
      mime: 'image/jpeg',
      size: finalStat.size,
      mtimeMs: finalStat.mtimeMs,
      aspectHint: vp.aspectHint,
      source: 'screenshot',
    };
  } catch {
    return null;
  }
}

const inFlight = new Map();
const failedCache = new Map(); // key -> timestamp (3 min cooldown)
const FAIL_COOLDOWN_MS = 3 * 60 * 1000;

/**
 * Resolve or capture a real visual webpage preview for a bookmark URL.
 */
export async function getOrCaptureWebPreview({ url, force = false }) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  // Instantly skip known private login-wall redirects (saves 4s Chrome time & browser sockets!)
  if (/(accounts\.feishu\.cn\/accounts\/page\/login|my\.feishu\.cn\/wiki\/)/i.test(url)) {
    return null;
  }
  const key = hashUrl(url);

  if (!force) {
    const cached = await findCachedFile(key);
    if (cached) return { ...cached, aspectHint: pickViewportForUrl(url).aspectHint, source: 'cache' };

    const failTs = failedCache.get(key);
    if (failTs && Date.now() - failTs < FAIL_COOLDOWN_MS) return null;
  } else {
    failedCache.delete(key);
    await removeCachedFiles(key);
  }

  if (inFlight.has(key)) return inFlight.get(key);

  const job = (async () => {
    try {
      // Tier 1: Fast OG / Social Preview (GitHub card, Bilibili cover, article hero)
      const og = await tryFastOgPreview(url, key);
      if (og) return og;

      // Tier 2: Real Headless Chrome/Edge Webpage Screenshot (localhost, Feishu, plain pages!)
      const shot = await captureHeadlessScreenshot(url, key);
      if (shot) return shot;

      failedCache.set(key, Date.now());
      return null;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, job);
  return job;
}
