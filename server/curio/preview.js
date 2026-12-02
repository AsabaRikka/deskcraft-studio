/**
 * Curio Webpage Visual Preview Engine
 * Generates & caches real webpage visual previews (OG social covers + Headless Chrome/Edge screenshots)
 * into `data/previews/` so the Curio masonry gallery displays rich live webpage previews in a true waterfall!
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

const execFileAsync = promisify(execFile);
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

let cachedBrowserBin = undefined;
function findLocalChromiumBinary() {
  if (cachedBrowserBin !== undefined) return cachedBrowserBin;
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  for (const bin of candidates) {
    if (existsSync(bin)) {
      cachedBrowserBin = bin;
      return bin;
    }
  }
  cachedBrowserBin = null;
  return null;
}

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

async function fetchImageToCache(imageUrl, key, refererUrl = '') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3200);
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

  // Skip HTML OG probing for localhost (always screenshot live page!)
  if (isLocalhostUrl(rawUrl)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2800);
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

// Fast local reachability check (handles IPv4 127.0.0.1 <-> IPv6 ::1 localhost seamlessly)
async function resolveReachableLocalUrl(rawUrl) {
  const tryProbe = async (u) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 900);
    try {
      const res = await fetch(u, { method: 'GET', signal: controller.signal });
      await res.body?.cancel().catch(() => {});
      return res.status < 500 ? u : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  const direct = await tryProbe(rawUrl);
  if (direct) return direct;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname === '127.0.0.1') {
      parsed.hostname = 'localhost';
      return await tryProbe(parsed.href);
    }
    if (parsed.hostname === 'localhost') {
      parsed.hostname = '127.0.0.1';
      return await tryProbe(parsed.href);
    }
  } catch {
    // ignore
  }
  return null;
}

// Concurrency limiter for headless Chrome screenshots (max 3 concurrent captures)
let activeScreenshots = 0;
const screenshotQueue = [];
function scheduleScreenshot(taskFn) {
  return new Promise((resolve, reject) => {
    const run = async () => {
      activeScreenshots += 1;
      try {
        resolve(await taskFn());
      } catch (err) {
        reject(err);
      } finally {
        activeScreenshots -= 1;
        const next = screenshotQueue.shift();
        if (next) next();
      }
    };
    if (activeScreenshots < 3) run();
    else screenshotQueue.push(run);
  });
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

  return scheduleScreenshot(async () => {
    await ensurePreviewDir();
    const vp = pickViewportForUrl(rawUrl);
    const tmpProfile = path.join(os.tmpdir(), `curio-shot-${crypto.randomBytes(5).toString('hex')}`);
    const outPath = path.join(PREVIEW_DIR, `${key}.png`);
    const tmpOut = path.join(PREVIEW_DIR, `${key}.tmp.png`);

    try {
      await execFileAsync(
        browserBin,
        [
          '--headless=new',
          '--disable-gpu',
          '--no-sandbox',
          '--disable-dev-shm-usage',
          '--hide-scrollbars',
          '--mute-audio',
          '--disable-background-networking',
          '--disable-default-apps',
          '--disable-extensions',
          '--disable-sync',
          '--no-first-run',
          `--user-data-dir=${tmpProfile}`,
          `--window-size=${vp.width},${vp.height}`,
          '--virtual-time-budget=1800',
          `--screenshot=${tmpOut}`,
          captureUrl,
        ],
        { timeout: 14000, windowsHide: true }
      );

      if (existsSync(tmpOut)) {
        const st = await fs.stat(tmpOut);
        if (st.size > 4000) {
          await removeCachedFiles(key);
          await fs.rename(tmpOut, outPath);
          const finalStat = await fs.stat(outPath);
          return {
            filePath: outPath,
            mime: 'image/png',
            size: finalStat.size,
            mtimeMs: finalStat.mtimeMs,
            aspectHint: vp.aspectHint,
            source: 'screenshot',
          };
        }
      }
    } catch {
      // Screenshot timed out or target blocked
    } finally {
      await fs.unlink(tmpOut).catch(() => {});
      await fs.rm(tmpProfile, { recursive: true, force: true }).catch(() => {});
    }
    return null;
  });
}

const inFlight = new Map();
const failedCache = new Map(); // key -> timestamp (3 min cooldown)
const FAIL_COOLDOWN_MS = 3 * 60 * 1000;

/**
 * Resolve or capture a real visual webpage preview for a bookmark URL.
 */
export async function getOrCaptureWebPreview({ url, force = false }) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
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
