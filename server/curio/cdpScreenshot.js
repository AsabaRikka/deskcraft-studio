/**
 * Persistent Headless Chrome/Edge CDP Screenshot Engine (Zero Dependencies)
 * Keeps a single headless browser alive (auto-exits after idle) and captures
 * real webpage JPEG screenshots via Chrome DevTools Protocol over Node's built-in WebSocket.
 * Eliminates 3s cold-start per URL and 14s `--virtual-time-budget` hangs on SPAs (Feishu/Bilibili/Reddit).
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const IDLE_SHUTDOWN_MS = 3 * 60 * 1000;
const MAX_CONCURRENT_TABS = 4;
const CHROME_PROXY_BYPASS =
  '<local>;localhost;127.0.0.1;[::1];192.168.*;10.*;172.16.*;100.*;*.local;*.ts.net';

export function detectActiveProxy() {
  const raw = (
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    process.env.ALL_PROXY ||
    process.env.all_proxy ||
    ''
  ).trim();
  if (!raw) return { enabled: false, proxyUrl: '', bypassList: CHROME_PROXY_BYPASS };
  const normalized = /^[a-z]+:\/\//i.test(raw) ? raw : `http://${raw}`;
  return { enabled: true, proxyUrl: normalized, bypassList: CHROME_PROXY_BYPASS };
}

let cachedBrowserBin = undefined;
export function findLocalChromiumBinary() {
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

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

class CdpBrowserPool {
  constructor() {
    this.proc = null;
    this.port = 0;
    this.userDataDir = '';
    this.launching = null;
    this.idleTimer = null;
    this.activeCount = 0;
    this.queue = [];
  }

  touchIdle() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.activeCount === 0) {
        this.shutdown();
      } else {
        this.touchIdle();
      }
    }, IDLE_SHUTDOWN_MS);
    this.idleTimer.unref?.();
  }

  async shutdown() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    const proc = this.proc;
    const dir = this.userDataDir;
    this.proc = null;
    this.port = 0;
    this.userDataDir = '';
    if (proc && !proc.killed) {
      try {
        proc.kill();
      } catch {
        // ignore
      }
    }
    if (dir) {
      setTimeout(() => {
        fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      }, 600).unref?.();
    }
  }

  async ensureBrowser() {
    if (this.proc && !this.proc.killed && this.port) {
      try {
        const res = await fetch(`http://127.0.0.1:${this.port}/json/version`, {
          signal: AbortSignal.timeout(1200),
        });
        if (res.ok) {
          this.touchIdle();
          return this.port;
        }
      } catch {
        await this.shutdown();
      }
    }

    if (this.launching) return this.launching;

    this.launching = (async () => {
      const bin = findLocalChromiumBinary();
      if (!bin) throw new Error('No local Chrome/Edge binary found');

      const port = await getFreePort();
      const userDataDir = path.join(os.tmpdir(), `curio-cdp-${crypto.randomBytes(5).toString('hex')}`);

      const proxyInfo = detectActiveProxy();
      const chromeArgs = [
        '--headless=new',
        `--remote-debugging-port=${port}`,
        '--remote-allow-origins=*',
        '--ignore-certificate-errors',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--hide-scrollbars',
        '--mute-audio',
        '--disable-default-apps',
        '--disable-extensions',
        '--disable-sync',
        '--no-first-run',
        '--disable-background-networking',
        '--disable-popup-blocking',
        `--user-data-dir=${userDataDir}`,
      ];
      if (proxyInfo.enabled && proxyInfo.proxyUrl) {
        chromeArgs.push(`--proxy-server=${proxyInfo.proxyUrl}`);
        chromeArgs.push(`--proxy-bypass-list=${proxyInfo.bypassList}`);
      }
      chromeArgs.push('about:blank');

      const child = spawn(
        bin,
        chromeArgs,
        {
          stdio: 'ignore',
          windowsHide: true,
        }
      );

      child.on('exit', () => {
        if (this.proc === child) {
          this.proc = null;
          this.port = 0;
        }
      });

      this.proc = child;
      this.port = port;
      this.userDataDir = userDataDir;

      // Wait up to 8s for DevTools HTTP endpoint
      const deadline = Date.now() + 8000;
      while (Date.now() < deadline) {
        if (!this.proc || this.proc.killed) throw new Error('Headless browser exited prematurely');
        try {
          const r = await fetch(`http://127.0.0.1:${port}/json/version`, {
            signal: AbortSignal.timeout(800),
          });
          if (r.ok) {
            this.touchIdle();
            return port;
          }
        } catch {
          // wait
        }
        await sleep(160);
      }
      await this.shutdown();
      throw new Error('Timed out starting headless browser CDP');
    })();

    try {
      return await this.launching;
    } finally {
      this.launching = null;
    }
  }

  schedule(taskFn) {
    return new Promise((resolve, reject) => {
      const run = async () => {
        this.activeCount += 1;
        this.touchIdle();
        try {
          resolve(await taskFn());
        } catch (err) {
          reject(err);
        } finally {
          this.activeCount -= 1;
          this.touchIdle();
          const next = this.queue.shift();
          if (next) next();
        }
      };
      if (this.activeCount < MAX_CONCURRENT_TABS) run();
      else this.queue.push(run);
    });
  }

  async captureJpegBuffer(url, { width = 1240, height = 820, maxWaitMs = 4600 } = {}) {
    return this.schedule(async () => {
      const port = await this.ensureBrowser();

      // Create fresh blank tab via CDP HTTP API
      let target = null;
      const createRes = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
        method: 'PUT',
        signal: AbortSignal.timeout(3000),
      });
      if (!createRes.ok) {
        const fallbackRes = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
          signal: AbortSignal.timeout(3000),
        });
        if (!fallbackRes.ok) throw new Error('Failed to open CDP tab');
        target = await fallbackRes.json();
      } else {
        target = await createRes.json();
      }

      const targetId = target?.id;
      const wsUrl = target?.webSocketDebuggerUrl;
      if (!targetId || !wsUrl) throw new Error('Invalid CDP target');

      let ws = null;
      try {
        ws = new WebSocket(wsUrl);
        await new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('CDP WS open timeout')), 3000);
          ws.addEventListener('open', () => {
            clearTimeout(t);
            resolve();
          });
          ws.addEventListener('error', (e) => {
            clearTimeout(t);
            reject(e);
          });
        });

        let msgId = 0;
        const pending = new Map();
        const eventListeners = new Map();

        ws.addEventListener('message', (ev) => {
          let data;
          try {
            data = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
          } catch {
            return;
          }
          if (data.id && pending.has(data.id)) {
            const { resolve, reject, timer } = pending.get(data.id);
            clearTimeout(timer);
            pending.delete(data.id);
            if (data.error) reject(new Error(data.error.message || 'CDP error'));
            else resolve(data.result || {});
          } else if (data.method) {
            const list = eventListeners.get(data.method);
            if (list) {
              for (const fn of list) fn(data.params || {});
            }
          }
        });

        const send = (method, params = {}, timeoutMs = 4500) =>
          new Promise((resolve, reject) => {
            const id = ++msgId;
            const timer = setTimeout(() => {
              pending.delete(id);
              reject(new Error(`CDP ${method} timeout`));
            }, timeoutMs);
            pending.set(id, { resolve, reject, timer });
            ws.send(JSON.stringify({ id, method, params }));
          });

        const on = (method, fn) => {
          if (!eventListeners.has(method)) eventListeners.set(method, new Set());
          eventListeners.get(method).add(fn);
        };

        await send('Page.enable');
        await send('Emulation.setDeviceMetricsOverride', {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: false,
        });
        await send('Network.enable');
        await send('Network.setBlockedURLs', {
          urls: [
            '*.mp4',
            '*.webm',
            '*.m3u8',
            '*.mp3',
            '*google-analytics.com*',
            '*googletagmanager.com*',
            '*doubleclick.net*',
            '*hm.baidu.com*',
            '*sentry.io*',
          ],
        }).catch(() => {});
        await send('Network.setUserAgentOverride', {
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          acceptLanguage: 'zh-CN,zh;q=0.9,en;q=0.8',
        });

        let settled = false;
        let resolveWait;
        const waitPromise = new Promise((r) => {
          resolveWait = r;
        });

        const finishWait = (delayMs) => {
          if (settled) return;
          settled = true;
          setTimeout(() => resolveWait(), delayMs);
        };

        let mainFrameId = null;
        let failedMainFrame = false;

        on('Page.loadEventFired', () => finishWait(300));
        on('Page.domContentEventFired', () => {
          setTimeout(() => finishWait(150), 1200);
        });
        on('Network.loadingFailed', (p) => {
          if (p.type === 'Document' && p.frameId && p.frameId === mainFrameId && !p.canceled) {
            if (/ERR_CONNECTION_REFUSED|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION_TIMED_OUT|ERR_ADDRESS_UNREACHABLE/i.test(p.errorText || '')) {
              failedMainFrame = true;
              finishWait(50);
            }
          }
        });

        const hardTimer = setTimeout(() => finishWait(0), maxWaitMs);
        const navRes = await send('Page.navigate', { url }, 5000).catch(() => null);
        mainFrameId = navRes?.frameId || null;
        if (navRes?.errorText && /ERR_CONNECTION_REFUSED|ERR_NAME_NOT_RESOLVED|ERR_INVALID_URL/i.test(navRes.errorText)) {
          clearTimeout(hardTimer);
          return null;
        }

        await waitPromise;
        clearTimeout(hardTimer);

        if (failedMainFrame) return null;

        // Check if page landed on chrome-error:// (connection failed)
        const frameTree = await send('Page.getFrameTree', {}, 1500).catch(() => null);
        const currentUrl = frameTree?.frameTree?.frame?.url || '';
        if (!currentUrl || currentUrl.startsWith('chrome-error://') || currentUrl === 'about:blank') {
          return null;
        }

        const shot = await send(
          'Page.captureScreenshot',
          {
            format: 'jpeg',
            quality: 82,
            clip: { x: 0, y: 0, width, height, scale: 1 },
          },
          4000
        );

        if (!shot?.data) return null;
        const buf = Buffer.from(shot.data, 'base64');
        // Reject blank white / loading-shell shots (< 11KB JPEG at ~1000px viewport is empty)
        if (buf.length < 11000) return null;
        return buf;
      } finally {
        try {
          ws?.close();
        } catch {
          // ignore
        }
        await fetch(`http://127.0.0.1:${port}/json/close/${targetId}`, {
          signal: AbortSignal.timeout(1500),
        }).catch(() => {});
      }
    });
  }
}

export const cdpPool = new CdpBrowserPool();

process.on('exit', () => {
  cdpPool.shutdown().catch(() => {});
});
