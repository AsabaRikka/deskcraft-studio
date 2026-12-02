/**
 * Curio Bookmark Title Cleaner & Disambiguator (V2 — Unified Concise Standard)
 * Pure zero-dependency module that standardizes bookmark names into a uniform,
 * scannable `主名称` / `主名称 · 简明副标` rhythm (target <= 26 CJK-width units):
 *   - Strips Feishu invisible zero-width watermarks, HTML tags, notification counts `(21)` & emojis
 *   - Canonicalizes major platforms (GitHub, AdXray/DataEye, Diandian, Bilibili, Feishu, Switch/PC games, Journals, Mods)
 *   - Eliminates mixed separator chaos (`|`, `｜`, `丨`, `—`, `_`) in favor of a single clean ` · `
 *   - Disambiguates identical titles cleanly (` · #ID` or ` · 2`), never leaving trailing spaces or raw URL junk
 */

const INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u034F\u061C\u180E]/g;
const ALL_EMOJI_RE = /[\p{Extended_Pictographic}\uFE0F\u200D]+/gu;

const REDUNDANT_SUFFIXES = [
  /\s*[-–—|_｜丨]\s*飞书云文档$/i,
  /\s*[-–—|_｜丨]\s*飞书文档$/i,
  /\s*[-–—|_｜丨]\s*Lark Docs$/i,
  /\s*\(゜-゜\)つロ\s*干杯~-bilibili$/i,
  /\s*[-–—|_｜丨]\s*哔哩哔哩[_-]?bilibili$/i,
  /\s*[-–—|_｜丨]\s*哔哩哔哩视频$/i,
  /\s*[-–—|_｜丨]\s*哔哩哔哩$/i,
  /\s*[-–—|_｜丨]\s*bilibili$/i,
  /\s*[-–—|_｜丨]\s*期刊\s*[|｜]\s*ScienceDirect(?:\.com)?(?:[（(]爱思唯尔[）)])?$/i,
  /\s*[-–—|_｜丨]\s*ScienceDirect(?:\.com)?(?:[（(]爱思唯尔[）)])?$/i,
  /\s*[|｜]\s*科学报告$/i,
  /\s*ACS纳米$/i,
  /\s*[-–—|_｜丨]\s*能源与环境科学（RSC\s*出版）$/i,
  /\s*[-–—|_｜丨]\s*ACS\s*(?:Publications|出版物)$/i,
  /\s*[-–—|_｜丨]\s*知乎专栏$/i,
  /\s*[-–—|_｜丨]\s*知乎$/i,
  /\s*[-–—|_｜丨]\s*搞七捻三\s*[-–—]\s*LINUX DO$/i,
  /\s*[-–—|_｜丨]\s*LINUX DO$/i,
  /\s*[-–—|_｜丨]\s*CSDN博客$/i,
  /\s*[-–—|_｜丨]\s*稀土掘金$/i,
  /\s*[-–—|_｜丨]\s*掘金$/i,
  /\s*[-–—|_｜丨]\s*博客园$/i,
  /\s*[-–—|_｜丨]\s*简书$/i,
  /\s*[-–—|_｜丨]\s*YouTube$/i,
  /\s*[-–—|_｜丨]\s*Notion$/i,
  /\s*[-–—|_｜丨]\s*Google\s*搜索$/i,
  /\s*[-–—|_｜丨]\s*Switch520$/i,
  /\s*[-–—|_｜丨]\s*马克喵$/i,
  /\s*[-–—|_｜丨]\s*易安游戏$/i,
  /\s*[-–—|_｜丨]\s*MacWk$/i,
  /\s*[-–—|_｜丨]\s*GalWorld$/i,
  /\s*[-–—|_｜丨]\s*链动小铺$/i,
  /\s*[-–—|_｜丨]\s*AI-MEMBER发卡网$/i,
  /\s*[-–—|_｜丨]\s*全网最低批发.*$/i,
  /\s*[-–—|_｜丨]\s*Muse海贼团$/i,
  /\s*[-–—|_｜丨]\s*模组[与和]社区$/i,
  /\s*(?:at|在)\s+Elden Ring Nexus.*$/i,
  /\s*(?:at|在)\s+Baldur'?s Gate 3 Nexus.*$/i,
  /\s*[-–—]\s*Elden Ring Nexus.*$/i,
  /\s*[-–—|_｜丨]\s*官方\s*Apple\s*支持(?:\s*[（(]中国[）)])?$/i,
  /\s*[-–—|_｜丨]\s*GitHub$/i,
  /\s*[（(](?:创建副本使用|公开版|非实时[^）)]*)[）)]$/i,
];

const NOISY_TAIL_SEG_RE = /(全网最低|自动发货|售后保障|质保\d+|发账密|已接马|免改区|已过年龄|持续更新|纯干货|一看就会|个人主页|官方中文|本体\+|NSZ|原版|升补|免费破解|第三方免费|专注ACG|萌文化|分享社区|搜索结果|Mods and Community|Free Full-Text)/i;

function visualWidth(str) {
  let w = 0;
  for (const ch of String(str || '')) {
    w += ch.charCodeAt(0) > 255 ? 1 : 0.56;
  }
  return w;
}

function smartTrimWidth(str, maxWidth = 24) {
  const s = String(str || '').trim();
  if (visualWidth(s) <= maxWidth) return s;

  // Prefer cutting cleanly at an internal delimiter (` · `, `。`, `：`, `:`, `，`, `,`, `【`, ` - `)
  const breakMarks = [' · ', '。', '：', ': ', '，', ', ', '【', '（', '(', ' - '];
  for (const mark of breakMarks) {
    const idx = s.indexOf(mark);
    if (idx >= 4) {
      const head = s.slice(0, idx).trim();
      if (visualWidth(head) >= 6 && visualWidth(head) <= maxWidth) {
        return head.replace(/[\s,，;；:：|｜丨\-–—·]+$/, '').trim();
      }
    }
  }

  let acc = '';
  let w = 0;
  for (const ch of s) {
    const cw = ch.charCodeAt(0) > 255 ? 1 : 0.56;
    if (w + cw > maxWidth - 0.8) break;
    acc += ch;
    w += cw;
  }
  // Drop any unclosed trailing bracket fragment like `【质` or `(不带`
  let cleaned = acc.replace(/[【(\[「（][^】)\]」\）]*$/, '').trim();
  if (visualWidth(cleaned) < 5) cleaned = acc;
  return cleaned.replace(/[\s,，;；:：|｜丨\-–—·(（【\[]+$/, '').trim() + '…';
}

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
    .replace(/^\(\d+\)\s+/, '') // Strip YouTube/tab notification counts like `(21) `
    .replace(/^\[PDF\]\s*/i, '')
    .replace(/^附带导航[!！]\s*/, '')
    .replace(/^【(?:20\d{2}最新|全通完全体|随机地区|游戏工具\/教程|创量)】\s*/, '')
    .replace(ALL_EMOJI_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCleanTagFromUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.replace(/^www\./, '');
    if (host === '127.0.0.1' || host === 'localhost') {
      return u.port ? `${host}:${u.port}` : host;
    }
    const idParam = u.searchParams.get('id') || u.searchParams.get('appId') || u.searchParams.get('sheet');
    if (idParam) return idParam.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8);
    const fullPath = `${u.pathname}/${u.hash.replace(/^#\/?/, '')}`;
    const segs = fullPath
      .split(/[/?#&=]+/)
      .map((s) => s.trim())
      .filter((s) => s && !/^(index|home|detail|create|login|wiki|docx|sheets|product|plan|r)$/i.test(s));
    if (segs.length > 0) {
      const candidate = segs[segs.length - 1].replace(/[^A-Za-z0-9_-]/g, '');
      if (candidate.length >= 3) return candidate.slice(0, 8);
    }
    return host.split('.')[0].slice(0, 10);
  } catch {
    return '';
  }
}

function formatPlatformCanonical(title, rawUrl) {
  const urlStr = String(rawUrl || '');
  let u = null;
  try {
    u = new URL(urlStr);
  } catch {}
  const host = (u?.hostname || '').toLowerCase().replace(/^www\./, '');

  // 1. AdXray / DataEye pages (58+ identical titles -> crisp uniform IDs!)
  if (/^adxray\b/i.test(title) || /dataeye\.com$/i.test(host)) {
    const isOversea = /oversea/i.test(host + urlStr);
    const prefix = isOversea ? '海外 AdXray' : 'AdXray';
    const isGenericAdx = /^adxray(?:\s*[-–—·]\s*dataeye.*|\s*广告透视)?$/i.test(title);
    if (isGenericAdx) {
      const prodMatch = /Product\/Detail\/(\d+)/i.exec(urlStr);
      if (prodMatch) return `${prefix} · 产品 #${prodMatch[1]}`;
      const planMatch = /Product\/Plan\/(\d+)/i.exec(urlStr);
      if (planMatch) return `${prefix} · 计划 #${planMatch[1]}`;
      const matMatch = /Material\/Detail\/([^/?&#]+)/i.exec(urlStr);
      if (matMatch) return `${prefix} · 素材 #${matMatch[1].slice(0, 8)}`;
      const numMatch = /(\d{5,10})/.exec(urlStr);
      if (numMatch) return `${prefix} · #${numMatch[1]}`;
      return `${prefix} 广告透视`;
    }
  }

  // 2. Diandian Data (点点数据): `【Last War:Survival】-App Store数据分析-应用总览-点点数据` -> `Last War:Survival · 点点数据`
  if (/diandian\.com$/i.test(host)) {
    const m = /^【([^】]+)】/.exec(title);
    if (m) return `${smartTrimWidth(m[1], 18)} · 点点数据`;
  }

  // 3. Bilibili spaces & videos: uniform `B站 · ...` so all Bilibili bookmarks align visually when grouped
  if (host === 'space.bilibili.com') {
    const cleanB = title.replace(/^B站\s*·\s*/i, '').trim();
    const m = /^(.+?)(?:的个人空间|个人主页)/.exec(cleanB);
    return `B站 · ${smartTrimWidth(m ? m[1] : cleanB, 20)}`;
  }
  if (/^(?:www\.|m\.)?bilibili\.com$/i.test(host) && u?.pathname && u.pathname !== '/') {
    const cleanB = title.replace(/^B站\s*·\s*/i, '').trim();
    if (cleanB && !/^哔哩哔哩$/i.test(cleanB)) {
      return `B站 · ${smartTrimWidth(cleanB, 20)}`;
    }
  }

  // 4. GitHub Repositories: crisp `repo · 核心描述` (max ~24 CJK width)
  if (host === 'github.com') {
    const cleanGh = title.replace(/^GitHub\s*[-–—]\s*/i, '').trim();
    const repoMatch = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:[:：·]\s*(.+))?$/.exec(cleanGh);
    if (repoMatch) {
      const repoName = repoMatch[2];
      const desc = (repoMatch[3] || '').replace(ALL_EMOJI_RE, '').trim();
      if (!desc || visualWidth(repoName) >= 19) return smartTrimWidth(repoName, 25);
      const budget = Math.max(7, 25 - visualWidth(repoName) - 2);
      return `${repoName} · ${smartTrimWidth(desc, budget)}`;
    }
    const relMatch = /^Releases\s*·\s*([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i.exec(cleanGh);
    if (relMatch) return `${relMatch[2]} · Releases`;
    const pathMatch = /^\/([^/]+)\/([^/]+)\/issues\/(\d+)/.exec(u?.pathname || '');
    if (pathMatch) return `${pathMatch[2]} · Issue #${pathMatch[3]}`;
  }

  // 5. Nexus Mods (Elden Ring / BG3)
  if (/nexusmods\.com$/i.test(host)) {
    const modPrefix = /baldursgate3/i.test(urlStr) ? '博德3 Mod' : '法环 Mod';
    let core = title
      .replace(/^(移除|解锁)\s+Elden Ring Nexus\s*的\s*/i, '$1')
      .replace(/Elden Ring Nexus\s*的\s*/gi, '')
      .replace(/\s*[-–—]\s*(?:Elden Ring|Baldur'?s Gate 3|模组[与和]社区).*$/i, '')
      .replace(/\s*at\s+(?:Elden Ring|Baldur'?s Gate 3).*$/i, '')
      .trim();
    if (!core || /^Elden Ring Nexus$/i.test(core)) return `${modPrefix} · Nexus 主站`;
    return `${modPrefix} · ${smartTrimWidth(core, 16)}`;
  }

  // 6. Academic Journals / Papers (`Applied Sciences | Free Full-Text | ...`)
  if (/^Applied Sciences\s*\|\s*Free Full-Text\s*\|\s*/i.test(title)) {
    return smartTrimWidth(title.replace(/^Applied Sciences\s*\|\s*Free Full-Text\s*\|\s*/i, ''), 26);
  }

  // 7. Generic `Docs` / `/` / empty titles
  if (!title || /^(docs|doc|\/|首页|主页|index|untitled|无标题)$/i.test(title)) {
    if (/(feishu\.cn|larkoffice\.com)/i.test(host)) {
      const m = /\/(?:wiki|docx|sheets|base)\/([A-Za-z0-9]+)/i.exec(u?.pathname || '');
      return m ? `飞书文档 · ${m[1].slice(0, 6)}` : '飞书文档';
    }
    if (/yande\.re/i.test(host)) return 'Yande.re 图站';
    const tag = extractCleanTagFromUrl(urlStr);
    return tag && tag !== host ? `${host} · ${tag}` : host || '未命名书签';
  }

  return null;
}

/**
 * Clean a single bookmark title into a uniform, crisp, aligned name.
 */
export function cleanSingleBookmarkTitle(rawTitle, rawUrl = '') {
  let t = stripInvisibleAndHtml(rawTitle);

  // Strip redundant site suffixes iteratively first
  let changed = true;
  let guard = 0;
  while (changed && guard < 5) {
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
  t = t.replace(/\s*[-–—|_·:：｜丨]+$/, '').trim();

  // Apply canonical platform formatters
  const canonical = formatPlatformCanonical(t, rawUrl);
  if (canonical) return canonical;

  // Normalize Switch / PC / Mac game download noise (`|官方中文|本体+...`)
  if (/[|｜]/.test(t)) {
    const parts = t
      .split(/\s*[|｜丨]\s*/)
      .map((p) => p.trim())
      .filter((p) => p && !NOISY_TAIL_SEG_RE.test(p));
    if (parts.length >= 2) {
      const first = parts[0];
      const second = parts[1];
      if (visualWidth(first) >= 14 || first.toLowerCase().includes(second.toLowerCase())) {
        t = first;
      } else if (visualWidth(`${first} · ${second}`) <= 25) {
        t = `${first} · ${second}`;
      } else {
        t = `${first} · ${smartTrimWidth(second, Math.max(6, 24 - visualWidth(first) - 2))}`;
      }
    } else if (parts.length === 1) {
      t = parts[0];
    }
  }

  // Normalize `A - B` / `A — B` / `A :: B` into clean `A · B` (and drop noisy promotional second halves)
  const sepMatch = /^(.+?)\s+(?:[-–—]{1,2}|::)\s+(.+)$/.exec(t);
  if (sepMatch) {
    const left = sepMatch[1].trim();
    const right = sepMatch[2].trim();
    if (NOISY_TAIL_SEG_RE.test(right) || visualWidth(left) >= 15 || left.toLowerCase().includes(right.toLowerCase())) {
      t = left;
    } else if (visualWidth(`${left} · ${right}`) <= 25) {
      t = `${left} · ${right}`;
    } else {
      t = `${left} · ${smartTrimWidth(right, Math.max(6, 24 - visualWidth(left) - 2))}`;
    }
  }

  // Strip surrounding Chinese quotation marks like `「文明6」的搜索结果` -> `文明6`
  t = t.replace(/^[「“"']([^」”"']+)[」”"']的搜索结果$/i, '$1');

  // Re-check generic fallback after stripping
  const postCanonical = formatPlatformCanonical(t, rawUrl);
  if (postCanonical) return postCanonical;

  // Final uniform length cap (24 CJK-width units -> super crisp, aligned bookmark list!)
  return smartTrimWidth(t, 25) || stripInvisibleAndHtml(rawTitle) || rawUrl;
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

    // Disambiguate identical titles inside the same folder cleanly (NO ugly trailing spaces!)
    const countMap = new Map();
    for (const entry of urlNodes) {
      countMap.set(entry.cleaned, (countMap.get(entry.cleaned) || 0) + 1);
    }

    const usedInFolder = new Set();
    for (const entry of urlNodes) {
      let finalName = entry.cleaned;
      if ((countMap.get(entry.cleaned) || 0) > 1) {
        const tag = extractCleanTagFromUrl(entry.node.url);
        let withTag = finalName;
        if (tag && !finalName.toLowerCase().includes(tag.toLowerCase())) {
          const suffix = ` · ${tag}`;
          const maxBase = Math.max(10, 25 - visualWidth(suffix));
          const baseClean = finalName.replace(/…+$/, '').trim();
          const trimmedBase = visualWidth(baseClean) > maxBase ? smartTrimWidth(baseClean, maxBase).replace(/…+$/, '') : baseClean;
          withTag = `${trimmedBase.replace(/[\s·\-–—]+$/, '')}${suffix}`;
        }
        if (withTag !== finalName && !usedInFolder.has(withTag)) {
          finalName = withTag;
        } else if (!usedInFolder.has(finalName)) {
          // Keep the first identical entry crisp without a #2 suffix
          finalName = finalName;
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
        if (samples.length < 30) {
          samples.push({
            folder: folderNode.name,
            before: entry.orig.replace(INVISIBLE_RE, '').slice(0, 44),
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
