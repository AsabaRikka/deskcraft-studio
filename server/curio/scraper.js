import * as cheerio from 'cheerio';
import { extractDomain } from './store.js';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export function isValidHttpUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function resolveUrl(candidate, base) {
  if (!candidate) return '';
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  try {
    const resolved = new URL(trimmed, base);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.href;
    }
    return '';
  } catch {
    return '';
  }
}

function isSameUrlLoose(a, b) {
  try {
    const ua = new URL(a);
    const ub = new URL(b);
    const ha = ua.hostname.replace(/^www\./i, '').toLowerCase();
    const hb = ub.hostname.replace(/^www\./i, '').toLowerCase();
    const pa = ua.pathname.replace(/\/+$/, '') || '/';
    const pb = ub.pathname.replace(/\/+$/, '') || '/';
    return ha === hb && pa === pb && ua.search === ub.search;
  } catch {
    return a === b;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        ...(options.headers || {}),
      },
    });
    const latencyMs = Date.now() - started;
    return { res, latencyMs };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkLinkHealth(url, timeoutMs = 10000) {
  if (!isValidHttpUrl(url)) {
    return {
      healthStatus: 'dead',
      httpStatus: null,
      latencyMs: null,
      finalUrl: null,
      errorMessage: '无效的 URL 格式',
      checkedAt: new Date().toISOString(),
    };
  }

  const checkedAt = new Date().toISOString();

  const classifyResponse = (res, latencyMs) => {
    const finalUrl = res.url || url;
    const status = res.status;

    if (status >= 200 && status < 300) {
      const redirected = res.redirected && !isSameUrlLoose(url, finalUrl);
      return {
        healthStatus: redirected ? 'redirect' : 'live',
        httpStatus: status,
        latencyMs,
        finalUrl,
        errorMessage: '',
        checkedAt,
      };
    }

    if (status >= 300 && status < 400) {
      return {
        healthStatus: 'redirect',
        httpStatus: status,
        latencyMs,
        finalUrl,
        errorMessage: '',
        checkedAt,
      };
    }

    // Some sites return 403/401/429 to automated clients even though the page exists
    if (status === 401 || status === 403 || status === 429) {
      return {
        healthStatus: 'live',
        httpStatus: status,
        latencyMs,
        finalUrl,
        errorMessage: `站点返回 ${status}（可能存在访问限制或反爬）`,
        checkedAt,
      };
    }

    return {
      healthStatus: 'dead',
      httpStatus: status,
      latencyMs,
      finalUrl,
      errorMessage: `HTTP ${status} ${res.statusText || ''}`.trim(),
      checkedAt,
    };
  };

  try {
    // First try HEAD for speed
    const headAttempt = await fetchWithTimeout(url, { method: 'HEAD', redirect: 'follow' }, timeoutMs);
    if (headAttempt.res.status >= 200 && headAttempt.res.status < 400) {
      return classifyResponse(headAttempt.res, headAttempt.latencyMs);
    }

    // Fallback to GET if HEAD is disallowed or returns error
    const getAttempt = await fetchWithTimeout(url, { method: 'GET', redirect: 'follow' }, timeoutMs);
    try {
      await getAttempt.res.body?.cancel();
    } catch {
      // ignore cancel errors
    }
    return classifyResponse(getAttempt.res, getAttempt.latencyMs);
  } catch (err) {
    const isTimeout = err?.name === 'AbortError' || /timeout|aborted/i.test(String(err?.message));
    return {
      healthStatus: isTimeout ? 'timeout' : 'dead',
      httpStatus: null,
      latencyMs: isTimeout ? timeoutMs : null,
      finalUrl: null,
      errorMessage: isTimeout ? `请求超时（>${Math.round(timeoutMs / 1000)}s）` : (err?.cause?.code || err?.message || '无法连接目标服务器'),
      checkedAt,
    };
  }
}

export async function scrapeBookmark(url, timeoutMs = 10000) {
  if (!isValidHttpUrl(url)) {
    throw new Error('仅支持 http:// 或 https:// 链接');
  }

  const domain = extractDomain(url);
  const defaultFavicon = `https://www.google.com/s2/favicons?domain=${domain}&sz=64`;
  const checkedAt = new Date().toISOString();

  try {
    const { res, latencyMs } = await fetchWithTimeout(url, { method: 'GET', redirect: 'follow' }, timeoutMs);
    const finalUrl = res.url || url;
    const status = res.status;
    const redirected = res.redirected && !isSameUrlLoose(url, finalUrl);

    let healthStatus = 'live';
    let errorMessage = '';
    if (status >= 400 && status !== 401 && status !== 403 && status !== 429) {
      healthStatus = 'dead';
      errorMessage = `HTTP ${status} ${res.statusText || ''}`.trim();
    } else if (redirected || (status >= 300 && status < 400)) {
      healthStatus = 'redirect';
    } else if (status === 401 || status === 403 || status === 429) {
      errorMessage = `站点返回 ${status}（受访问保护）`;
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      try {
        await res.body?.cancel();
      } catch {
        // ignore
      }
      return {
        title: domain,
        siteName: domain,
        domain,
        favicon: defaultFavicon,
        coverImage: contentType.startsWith('image/') ? finalUrl : '',
        description: contentType ? `资源类型: ${contentType.split(';')[0]}` : '',
        excerpt: '',
        healthStatus,
        httpStatus: status,
        latencyMs,
        finalUrl,
        errorMessage,
        checkedAt,
      };
    }

    // Read at most 600KB of HTML to keep scraping snappy
    const reader = res.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder('utf-8', { fatal: false });
      let received = 0;
      const MAX_BYTES = 600 * 1024;
      while (received < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        html += decoder.decode(value, { stream: true });
      }
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
    } else {
      html = await res.text();
    }

    const $ = cheerio.load(html);

    const pickMeta = (...selectors) => {
      for (const sel of selectors) {
        const val = $(sel).attr('content')?.trim();
        if (val) return val;
      }
      return '';
    };

    const rawTitle =
      pickMeta('meta[property="og:title"]', 'meta[name="twitter:title"]') ||
      $('title').first().text().trim() ||
      $('h1').first().text().trim() ||
      domain;

    const description =
      pickMeta(
        'meta[property="og:description"]',
        'meta[name="twitter:description"]',
        'meta[name="description"]'
      ) || '';

    const siteName =
      pickMeta('meta[property="og:site_name"]', 'meta[name="application-name"]') || domain;

    let coverImage = resolveUrl(
      pickMeta(
        'meta[property="og:image:secure_url"]',
        'meta[property="og:image"]',
        'meta[name="twitter:image"]',
        'meta[name="twitter:image:src"]'
      ),
      finalUrl
    );

    if (!coverImage) {
      $('article img, main img, img').each((_, el) => {
        if (coverImage) return;
        const src = $(el).attr('src') || $(el).attr('data-src');
        const resolved = resolveUrl(src, finalUrl);
        if (!resolved) return;
        if (/icon|logo|avatar|badge|pixel|spacer|emoji|\.svg(\?|$)/i.test(resolved)) return;
        const w = Number($(el).attr('width') || 0);
        const h = Number($(el).attr('height') || 0);
        if ((w > 0 && w < 160) || (h > 0 && h < 100)) return;
        coverImage = resolved;
      });
    }

    const iconHref =
      $('link[rel="apple-touch-icon"]').attr('href') ||
      $('link[rel="icon"]').attr('href') ||
      $('link[rel="shortcut icon"]').attr('href');
    const favicon = resolveUrl(iconHref, finalUrl) || defaultFavicon;

    // Extract clean readable body text
    $('script, style, noscript, svg, nav, footer, header, aside, form, iframe').remove();
    const primaryContainer = $('article').first().length
      ? $('article').first()
      : $('main').first().length
        ? $('main').first()
        : $('body');

    const textChunks = [];
    primaryContainer.find('h1, h2, h3, p, li').each((_, el) => {
      const txt = $(el).text().replace(/\s+/g, ' ').trim();
      if (txt.length >= 20 && txt.length <= 600) {
        textChunks.push(txt);
      }
    });

    const excerpt = textChunks.join('\n').slice(0, 2600);

    return {
      title: rawTitle.replace(/\s+/g, ' ').slice(0, 160),
      siteName: siteName.replace(/\s+/g, ' ').slice(0, 60),
      domain: extractDomain(finalUrl) || domain,
      favicon,
      coverImage,
      description: description.replace(/\s+/g, ' ').slice(0, 420),
      excerpt,
      healthStatus,
      httpStatus: status,
      latencyMs,
      finalUrl,
      errorMessage,
      checkedAt,
    };
  } catch (err) {
    const isTimeout = err?.name === 'AbortError' || /timeout|aborted/i.test(String(err?.message));
    return {
      title: domain,
      siteName: domain,
      domain,
      favicon: defaultFavicon,
      coverImage: '',
      description: '',
      excerpt: '',
      healthStatus: isTimeout ? 'timeout' : 'dead',
      httpStatus: null,
      latencyMs: isTimeout ? timeoutMs : null,
      finalUrl: null,
      errorMessage: isTimeout ? `请求超时（>${Math.round(timeoutMs / 1000)}s）` : (err?.cause?.code || err?.message || '抓取失败'),
      checkedAt,
    };
  }
}
