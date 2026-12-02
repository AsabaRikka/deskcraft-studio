/**
 * Curio Bookmark Title Cleaner & Disambiguator
 * Pure zero-dependency module that strips Feishu invisible zero-width watermarks,
 * raw HTML tags, redundant site suffixes, and disambiguates generic/duplicate titles
 * (e.g. 58x `AdXray - DataEye广告透视`, `Docs`, `/`) using URL context.
 */

const INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u034F\u061C\u180E]/g;

const REDUNDANT_SUFFIXES = [
  /\s*[-–—|_]\s*飞书云文档$/i,
  /\s*[-–—|_]\s*飞书文档$/i,
  /\s*[-–—|_]\s*Lark Docs$/i,
  /\s*\(゜-゜\)つロ\s*干杯~-bilibili$/i,
  /\s*[-–—|_]\s*哔哩哔哩[_-]?bilibili$/i,
  /\s*[-–—|_]\s*哔哩哔哩视频$/i,
  /\s*[-–—|_]\s*哔哩哔哩$/i,
  /\s*[-–—|_]\s*bilibili$/i,
  /\s*[-–—|_]\s*ScienceDirect(?:\.com)?$/i,
  /\s*[-–—|_]\s*ACS\s*(?:Publications|出版物)$/i,
  /\s*[-–—|_]\s*知乎专栏$/i,
  /\s*[-–—|_]\s*知乎$/i,
  /\s*[-–—|_]\s*搞七捻三\s*[-–—]\s*LINUX DO$/i,
  /\s*[-–—|_]\s*LINUX DO$/i,
  /\s*[-–—|_]\s*CSDN博客$/i,
  /\s*[-–—|_]\s*稀土掘金$/i,
  /\s*[-–—|_]\s*掘金$/i,
  /\s*[-–—|_]\s*博客园$/i,
  /\s*[-–—|_]\s*简书$/i,
  /\s*[-–—|_]\s*YouTube$/i,
  /\s*(?:at|在)\s+Elden Ring Nexus\s*[-–—].*$/i,
  /\s*(?:at|在)\s+Baldur'?s Gate 3 Nexus\s*[-–—].*$/i,
  /\s*[-–—]\s*Elden Ring Nexus.*$/i,
  /\s*[-–—|_]\s*GalWorld$/i,
  /\s*[-–—|_]\s*官方\s*Apple\s*支持(?:\s*[（(]中国[）)])?$/i,
  /\s*[-–—|_]\s*GitHub$/i,
];

function stripInvisibleAndHtml(raw) {
  return String(raw || '')
    .replace(INVISIBLE_RE, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function shortTokenFromUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const segs = `${u.pathname} ${u.hash}`.split(/[/?#&=]+/).filter((s) => s && s.length >= 4);
    if (segs.length > 0) return segs[segs.length - 1].slice(0, 8);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function smartFallbackForGeneric(title, rawUrl) {
  const lower = title.toLowerCase();
  const urlStr = String(rawUrl || '');

  // 1. Disambiguate AdXray / DataEye pages (58+ identical titles!)
  if (/^adxray\s*[-–—]\s*dataeye/i.test(title) || /^adxray$/i.test(title)) {
    const isOversea = /oversea/i.test(urlStr);
    const prefix = isOversea ? '海外 AdXray' : 'AdXray';
    const prodMatch = /Product\/Detail\/(\d+)/i.exec(urlStr);
    if (prodMatch) return `${prefix} · 产品 #${prodMatch[1]}`;
    const planMatch = /Product\/Plan\/(\d+)/i.exec(urlStr);
    if (planMatch) return `${prefix} · 计划 #${planMatch[1]}`;
    const matMatch = /Material\/Detail\/([^/?&#]+)/i.exec(urlStr);
    if (matMatch) return `${prefix} · 素材 #${matMatch[1].slice(0, 10)}`;
    const appMatch = /(?:appId|id)=(\d+)/i.exec(urlStr);
    if (appMatch) return `${prefix} · 应用 #${appMatch[1]}`;
    const hashSeg = /#\/([^?]+)/.exec(urlStr);
    if (hashSeg && hashSeg[1] && hashSeg[1].toLowerCase() !== 'index') {
      return `${prefix} · ${hashSeg[1].replace(/\/+/g, '/').slice(0, 22)}`;
    }
    return `${prefix} 广告透视`;
  }

  // 2. Generic `Docs` / `/` / empty titles
  if (!title || /^(docs|doc|\/|首页|主页|index|untitled|无标题)$/i.test(lower)) {
    try {
      const u = new URL(urlStr);
      const host = u.hostname.replace(/^www\./, '');
      if (/(feishu\.cn|larkoffice\.com)/i.test(host)) {
        const m = /\/(?:wiki|docx|sheets|base)\/([A-Za-z0-9]+)/i.exec(u.pathname);
        return m ? `飞书文档 · ${m[1].slice(0, 6)}` : '飞书文档';
      }
      if (/yande\.re/i.test(host)) return 'Yande.re 图站';
      const seg = u.pathname.split('/').filter(Boolean).pop();
      return seg ? `${host} · ${decodeURIComponent(seg).slice(0, 20)}` : host;
    } catch {
      return title || '未命名书签';
    }
  }

  return null;
}

/**
 * Clean a single bookmark title into a crisp, readable, watermark-free name.
 */
export function cleanSingleBookmarkTitle(rawTitle, rawUrl = '') {
  let t = stripInvisibleAndHtml(rawTitle);

  // Check generic / AdXray special cases first
  const special = smartFallbackForGeneric(t, rawUrl);
  if (special) return special;

  // Clean GitHub prefix: `GitHub - owner/repo: description` -> `owner/repo · description`
  if (/^GitHub\s*[-–—]\s+/i.test(t)) {
    t = t.replace(/^GitHub\s*[-–—]\s+/i, '').trim();
  }
  if (/github\.com/i.test(rawUrl) && /^[^/: ]+\/[^/: ]+:\s+/.test(t)) {
    t = t.replace(/:\s+/, ' · ');
  }

  // Strip redundant site suffixes iteratively
  let changed = true;
  let guard = 0;
  while (changed && guard < 4) {
    changed = false;
    guard += 1;
    for (const re of REDUNDANT_SUFFIXES) {
      if (re.test(t)) {
        const candidate = t.replace(re, '').trim();
        if (candidate.length >= 2) {
          t = candidate;
          changed = true;
        }
      }
    }
  }

  // Clean dangling trailing separators
  t = t.replace(/\s*[-–—|_·:：]+$/, '').trim();

  // Re-check if stripping reduced it to generic
  const postSpecial = smartFallbackForGeneric(t, rawUrl);
  if (postSpecial) return postSpecial;

  // Trim runaway SEO titles (> 58 chars) cleanly at word/punctuation boundary
  if (t.length > 58) {
    const cut = t.slice(0, 54).replace(/[\s,，;；|｜\-–—·(（【]+$/, '');
    t = `${cut}…`;
  }

  return t || stripInvisibleAndHtml(rawTitle) || rawUrl;
}

/**
 * Clean and disambiguate all URL bookmark titles across Chromium `roots` in-place.
 * Guarantees no two distinct bookmarks inside the same folder share an identical title.
 */
export function cleanBookmarkTitlesInRoots(roots) {
  let totalChecked = 0;
  let renamedCount = 0;
  const samples = [];

  function walkFolder(folderNode) {
    if (!folderNode || !Array.isArray(folderNode.children)) return;

    // Pass 1: clean every direct URL bookmark in this folder
    const urlNodes = [];
    for (const child of folderNode.children) {
      if (child.type === 'folder') {
        walkFolder(child);
      } else if (child.type === 'url' && child.url) {
        totalChecked += 1;
        const orig = child.name || '';
        const cleaned = cleanSingleBookmarkTitle(orig, child.url);
        urlNodes.push({ node: child, orig, cleaned });
      }
    }

    // Pass 2: disambiguate identical titles inside the same folder
    const countMap = new Map();
    for (const entry of urlNodes) {
      countMap.set(entry.cleaned, (countMap.get(entry.cleaned) || 0) + 1);
    }

    const usedInFolder = new Set();
    for (const entry of urlNodes) {
      let finalName = entry.cleaned;
      if ((countMap.get(entry.cleaned) || 0) > 1) {
        const tok = shortTokenFromUrl(entry.node.url);
        const withTok = tok && !finalName.includes(tok) ? `${finalName} (${tok})` : finalName;
        if (!usedInFolder.has(withTok)) {
          finalName = withTok;
        } else {
          let idx = 2;
          while (usedInFolder.has(`${finalName} #${idx}`)) idx += 1;
          finalName = `${finalName} #${idx}`;
        }
      }
      usedInFolder.add(finalName);

      if (finalName !== entry.orig) {
        entry.node.name = finalName;
        renamedCount += 1;
        if (samples.length < 25) {
          samples.push({
            folder: folderNode.name,
            before: entry.orig.replace(INVISIBLE_RE, '·').slice(0, 48),
            after: finalName,
          });
        }
      }
    }
  }

  for (const key of ['bookmark_bar', 'other', 'synced']) {
    if (roots?.[key]) walkFolder(roots[key]);
  }

  return { totalChecked, renamedCount, samples };
}
