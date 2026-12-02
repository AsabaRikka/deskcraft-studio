/**
 * Curio Smart Real-Browser Bookmark Reorganization Engine
 * Zero external dependencies · 100% Lossless (every unique URL preserved) · Atomic Backup & Rollback.
 *
 * Consolidates messy/numbered dump folders (`常用1`~`常用5`, duplicate `导航站`, deeply nested `ACGNPM`/`研究生`)
 * into a clean 7-pillar bookmark bar hierarchy (max depth 2) with exact-URL deduplication.
 */
import crypto from 'node:crypto';
import { cleanBookmarkTitlesInRoots } from './bookmarkTitleCleaner.js';

const CHROME_EPOCH_OFFSET_US = 11644473600000000n;

function nowChromeTime() {
  return (BigInt(Date.now()) * 1000n + CHROME_EPOCH_OFFSET_US).toString();
}

export function normalizeBookmarkUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    u.hash = u.hash === '#' ? '' : u.hash;
    let out = u.href;
    if (out.endsWith('/') && u.pathname === '/' && !u.search && !u.hash) {
      out = out.slice(0, -1);
    }
    return out;
  } catch {
    return s.replace(/\/+$/, '');
  }
}

/**
 * Clean 7-pillar target folder taxonomy (fits cleanly on a single browser bookmark bar row!).
 */
const PILLAR_ORDER = [
  {
    name: '工作台与本地项目',
    subs: ['本地服务与项目', '飞书与协作文档', '账号与邮箱服务'],
  },
  {
    name: '买量与竞对分析',
    subs: ['竞对常用', '国内与待办 ADX', '海外投放与 ADX'],
  },
  {
    name: 'AI 与视觉创作',
    subs: ['AI 平台与模型排行', 'API 中转与开发文档', 'AI 绘图与 ComfyUI 工作流', '提示词与实战教程'],
  },
  {
    name: '开发与开源仓库',
    subs: ['GitHub 开源项目', '技术社区与教程'],
  },
  {
    name: '效率工具与网络',
    subs: ['实用工具与导航', '网络代理与科学上网', '系统折腾与黑苹果'],
  },
  {
    name: '游戏与 ACG 娱乐',
    subs: ['综合游戏与 Switch/PC', 'Galgame 与二次元', '游戏 MOD（法环 / 博德之门3）', '影视动漫与 B 站'],
  },
  {
    name: '学习与科研归档',
    subs: ['考公与技能学习', '气凝胶课题文献', '钴酸铁与 DFT 计算', '期刊与课题组论文', '毕业论文文献'],
  },
];

// Keep top-level pinned daily shortcuts directly on the bookmark bar root
function isPinnedRootShortcut(item) {
  if (item.origFolderPath !== '书签栏') return false;
  const hay = `${item.name} ${item.url}`.toLowerCase();
  return /(oceanengine|juliang|bilibili\.com\/?$|剪切助手|wizstar)/i.test(hay);
}

/**
 * Classify a bookmark node into `[pillar, subFolder]` using its original folder context + URL + title.
 */
function classifyBookmark(item) {
  const folder = item.origFolderName || '';
  const pathStr = item.origFolderPath || '';
  const url = (item.url || '').toLowerCase();
  const title = (item.name || '').toLowerCase();
  const hay = `${title} ${url}`;

  // 0. Idempotency guard: if already placed inside a canonical 7-pillar folder/subfolder, preserve it!
  for (const p of PILLAR_ORDER) {
    if (pathStr.includes(p.name) && p.subs.includes(folder)) {
      return [p.name, folder];
    }
  }

  // 1. Explicit Learning & Entertainment folders first (even if nested under 研究生 in Edge!)
  if (folder === '学习') {
    if (/(github\.com|gitee\.com)/i.test(url)) return ['开发与开源仓库', 'GitHub 开源项目'];
    return ['学习与科研归档', '考公与技能学习'];
  }
  if (folder === '娱乐') {
    return ['游戏与 ACG 娱乐', '影视动漫与 B 站'];
  }

  // 2. Academic & Graduate Research Archive (strictly preserve under 学习与科研归档)
  if (pathStr.includes('研究生') || pathStr.includes('科研') || pathStr.includes('毕业论文')) {
    if (['硅气凝胶课题', '聚酰亚胺', '透明气凝胶', '顶层设计', '扫盲', '气凝胶膜', '第二论文', '魏巍', '材料性能数据比较'].includes(folder)) {
      return ['学习与科研归档', '气凝胶课题文献'];
    }
    if (['期刊', '课题组发表论文', '目标'].includes(folder)) {
      return ['学习与科研归档', '期刊与课题组论文'];
    }
    if (['0914前言修改文献', '毕业论文参考文献乱序', '论文修改'].includes(folder) || pathStr.includes('毕业论文')) {
      return ['学习与科研归档', '毕业论文文献'];
    }
    if (['钴酸铁课题', 'DFT', '本科生毕业', '深度学习'].includes(folder) || pathStr.includes('科研')) {
      return ['学习与科研归档', '钴酸铁与 DFT 计算'];
    }
    return ['学习与科研归档', '毕业论文文献'];
  }

  // 3. Games, Mods, ACG & Media
  if (['法环mod', '未体验法环mod', '博得之门3MOD'].includes(folder) || /(nexusmods\.com|elden ring|法环|博得之门|博德之门)/i.test(hay)) {
    return ['游戏与 ACG 娱乐', '游戏 MOD（法环 / 博德之门3）'];
  }
  if (['Game', 'NSGAME', 'PCGAME'].includes(folder)) {
    return ['游戏与 ACG 娱乐', '综合游戏与 Switch/PC'];
  }
  if (['GALGAME', 'ACG导航', 'Picture', 'HFOLDER'].includes(folder)) {
    return ['游戏与 ACG 娱乐', 'Galgame 与二次元'];
  }

  // 4. Network Proxy, Devices & Hackintosh (pulled cleanly out of ACGNPM!)
  if (
    folder === '机场' ||
    (/(clash|v2ray|sing-box|机场|jichang|pikpak|torrent|subconverter|节点订阅|梯子|科学上网)/i.test(hay) &&
      !/(gemini|chatgpt|claude|家庭组|成品号|发卡网|pro会员|ai ultra)/i.test(hay))
  ) {
    return ['效率工具与网络', '网络代理与科学上网'];
  }
  if (['Device', '黑苹果'].includes(folder) || /(黑苹果|hackintosh|uup dump|renegade project|opencore)/i.test(hay)) {
    return ['效率工具与网络', '系统折腾与黑苹果'];
  }
  if (folder === '导航站') {
    if (/(ai工具|aibot|ai-bot|prompt|大模型|gpt)/i.test(hay)) {
      return ['AI 与视觉创作', 'AI 平台与模型排行'];
    }
    return ['效率工具与网络', '实用工具与导航'];
  }

  // 4. Competitor & UA Ad Analysis (竞对 / DataEye / AdXray / TikTok / SensorTower / 点点 / 巨量)
  if (folder === '竞对常用') return ['买量与竞对分析', '竞对常用'];
  if (folder === '海外ADX' || /(oversea-v2\.dataeye|ads\.tiktok\.com|sensortower|app\.diandian\.com)/i.test(url)) {
    return ['买量与竞对分析', '海外投放与 ADX'];
  }
  if (folder === 'ADX待办' || folder === '竞对' || /(adxray\.dataeye\.com|oceanengine|juliang|千川|巨量)/i.test(url)) {
    return ['买量与竞对分析', '国内与待办 ADX'];
  }
  if (folder === 'word') {
    return ['工作台与本地项目', '飞书与协作文档'];
  }

  // 5. AI Visual, ComfyUI, Prompts & API Relays
  if (folder === 'comfy工作流' || folder === 'ai绘图网站' || /(runninghub|comfy|liblib|civitai|midjourney|mj国内|妙思|绘图|生图|文生图|三视图|短剧资产|gpt.?image|flux|nanobanana)/i.test(hay)) {
    return ['AI 与视觉创作', 'AI 绘图与 ComfyUI 工作流'];
  }
  if (folder === '提示词技巧' || /(learningprompt|prompt|提示词|分镜|9宫格|工作流教程)/i.test(hay)) {
    return ['AI 与视觉创作', '提示词与实战教程'];
  }

  // 6. Local Services, Feishu/Docs, Accounts & Email (from 常用1-5 & root)
  if (/^https?:\/\/(localhost|127\.0\.0\.1|172\.16\.|192\.168\.|100\.)/i.test(url) || /(synology|diskstation|sunshine|portdeck|tanyunas)/i.test(hay)) {
    return ['工作台与本地项目', '本地服务与项目'];
  }
  if (/(feishu\.cn|larkoffice\.com|notion\.so|docs\.qingque\.cn|wolai|yuque|onedrive|kdocs|wps\.cn)/i.test(url)) {
    return ['工作台与本地项目', '飞书与协作文档'];
  }
  if (folder === '常用3' || /(wyx66|邮箱批发|微软邮箱|outook|outlook|邮箱管理|16688\.com\.cn|wzyp\.cn|zhanghao66|账号|发账密|2fa|号商)/i.test(hay)) {
    return ['工作台与本地项目', '账号与邮箱服务'];
  }

  // 7. GitHub / Code / Tech Forums
  if (/(github\.com|gitee\.com|gitlab\.com|huggingface\.co|npmjs\.com|pypi\.org)/i.test(url)) {
    if (/(comfy|prompt|image|mj|flux|video|short.?drama)/i.test(hay) && folder === 'AI工具站') {
      return ['AI 与视觉创作', 'AI 绘图与 ComfyUI 工作流'];
    }
    return ['开发与开源仓库', 'GitHub 开源项目'];
  }
  if (/(linux\.do|v2ex\.com|juejin\.cn|csdn\.net|cnblogs\.com|stackoverflow\.com|segmentfault|52pojie)/i.test(url)) {
    return ['开发与开源仓库', '技术社区与教程'];
  }

  // 8. AI Relays / API Docs / AI Tools
  if (/(中转|apiyi|packyapi|deepkey|ikuncode|ofox\.ai|hvoy\.ai|9527code|openrouter|volcengine|siliconflow|api\.|docs\.|token|aicc98|shuita|relay|one-api|new-api)/i.test(hay)) {
    return ['AI 与视觉创作', 'API 中转与开发文档'];
  }
  if (folder === 'AI工具站' || /(openai|chatgpt|claude|gemini|deepseek|kimi|doubao|dify|coze|livebench|lmarena|arena|antigravity|ai|llm|agent|mcp|codex|cursor|kling|可灵|即梦|vidu|runway|suno|sora)/i.test(hay)) {
    return ['AI 与视觉创作', 'AI 平台与模型排行'];
  }

  // 9. Bilibili / Video / Anime / ACGNPM fallback
  if (/(bilibili\.com|youtube\.com|youtu\.be|douyin\.com|xiaohongshu\.com|netflix|age动漫|acg)/i.test(url)) {
    return ['游戏与 ACG 娱乐', '影视动漫与 B 站'];
  }
  if (pathStr.includes('ACGNPM')) {
    return ['游戏与 ACG 娱乐', 'Galgame 与二次元'];
  }

  // 10. General useful tools & articles
  if (/(zhihu\.com|mp\.weixin\.qq\.com|medium\.com|substack\.com|sspai\.com|reddit\.com)/i.test(url)) {
    return ['开发与开源仓库', '技术社区与教程'];
  }

  return ['效率工具与网络', '实用工具与导航'];
}

/**
 * Flatten every URL bookmark from a Chromium Bookmarks JSON object along with its original folder lineage.
 */
function collectAllBookmarks(data) {
  const list = [];
  const rootMap = [
    ['bookmark_bar', '书签栏'],
    ['other', '其他书签'],
    ['synced', '移动设备书签'],
  ];

  function walk(node, folderName, folderPath) {
    if (!node) return;
    if (node.type === 'url' && node.url) {
      list.push({
        raw: node,
        name: node.name || node.url,
        url: node.url,
        date_added: node.date_added || nowChromeTime(),
        origFolderName: folderName,
        origFolderPath: folderPath,
      });
      return;
    }
    if (Array.isArray(node.children)) {
      for (const c of node.children) {
        if (c.type === 'folder') {
          const nextPath = folderPath ? `${folderPath} / ${c.name}` : c.name;
          walk(c, c.name, nextPath);
        } else {
          walk(c, folderName, folderPath);
        }
      }
    }
  }

  for (const [key, label] of rootMap) {
    if (data?.roots?.[key]) {
      walk(data.roots[key], label, label);
    }
  }
  return list;
}

function countFolders(data) {
  let count = 0;
  function walk(node) {
    if (!node || !Array.isArray(node.children)) return;
    for (const c of node.children) {
      if (c.type === 'folder') {
        count += 1;
        walk(c);
      }
    }
  }
  for (const k of ['bookmark_bar', 'other', 'synced']) {
    if (data?.roots?.[k]) walk(data.roots[k]);
  }
  return count;
}

/**
 * Transform a Chromium `Bookmarks` JSON into a clean, deduplicated 7-pillar hierarchy.
 * Guarantees ZERO unique URL loss (throws if any unique URL is missing).
 */
export function buildReorganizedBookmarksData(originalData) {
  const cloned = JSON.parse(JSON.stringify(originalData));
  const beforeFolderCount = countFolders(cloned);
  const allItems = collectAllBookmarks(cloned);

  // Deduplicate strictly by normalized URL (preferring meaningful non-empty titles & more specific folders)
  const seenUrls = new Map();
  const duplicatesRemoved = [];
  const uniqueItems = [];

  for (const item of allItems) {
    const key = normalizeBookmarkUrl(item.url);
    if (!key) continue;
    if (seenUrls.has(key)) {
      const prev = seenUrls.get(key);
      // Prefer longer/cleaner title if previous was garbled/short
      const prevClean = (prev.name || '').replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '').trim();
      const curClean = (item.name || '').replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '').trim();
      if (curClean.length > prevClean.length && !prevClean) {
        prev.name = item.name;
      }
      duplicatesRemoved.push({
        title: item.name,
        url: item.url,
        removedFrom: item.origFolderPath,
        keptIn: prev.origFolderPath,
      });
      continue;
    }
    seenUrls.set(key, item);
    uniqueItems.push(item);
  }

  // Assign fresh sequential node IDs (starting from 10 to preserve roots 1/2/3 cleanly)
  let nextId = 10;
  const allocId = () => String(nextId++);
  const nowTs = nowChromeTime();

  const makeFolder = (name) => ({
    children: [],
    date_added: nowTs,
    date_last_used: '0',
    date_modified: nowTs,
    guid: crypto.randomUUID(),
    id: allocId(),
    name,
    type: 'folder',
  });

  const makeUrlNode = (item) => ({
    date_added: item.date_added || nowTs,
    date_last_used: item.raw?.date_last_used || '0',
    guid: item.raw?.guid || crypto.randomUUID(),
    id: allocId(),
    name: item.name,
    type: 'url',
    url: item.url,
  });

  const pinnedRootNodes = [];
  const pillarMap = new Map();

  for (const p of PILLAR_ORDER) {
    const pNode = makeFolder(p.name);
    const subMap = new Map();
    for (const sName of p.subs) {
      subMap.set(sName, makeFolder(sName));
    }
    pillarMap.set(p.name, { node: pNode, subMap });
  }

  for (const item of uniqueItems) {
    if (isPinnedRootShortcut(item)) {
      pinnedRootNodes.push(makeUrlNode(item));
      continue;
    }
    const [pillarName, subName] = classifyBookmark(item);
    const pillar = pillarMap.get(pillarName);
    let targetSub = pillar?.subMap.get(subName);
    if (!targetSub) {
      targetSub = makeFolder(subName);
      pillar.subMap.set(subName, targetSub);
    }
    targetSub.children.push(makeUrlNode(item));
  }

  // Assemble non-empty sub-folders into non-empty pillars (drops empty folders cleanly!)
  const finalBarChildren = [...pinnedRootNodes];
  const summaryTree = [];

  for (const p of PILLAR_ORDER) {
    const { node: pNode, subMap } = pillarMap.get(p.name);
    const subSummaries = [];
    let pillarTotal = 0;

    for (const [subName, subNode] of subMap.entries()) {
      if (subNode.children.length === 0) continue;
      pNode.children.push(subNode);
      pillarTotal += subNode.children.length;
      subSummaries.push({ name: subName, count: subNode.children.length });
    }

    // Flatten if a pillar ended up with only 1 sub-folder
    if (pNode.children.length === 1) {
      const onlySub = pNode.children[0];
      pNode.children = onlySub.children;
    }

    if (pillarTotal > 0) {
      finalBarChildren.push(pNode);
      summaryTree.push({ name: p.name, total: pillarTotal, subs: subSummaries });
    }
  }

  cloned.roots.bookmark_bar.children = finalBarChildren;
  cloned.roots.bookmark_bar.date_modified = nowTs;
  if (cloned.roots.other) {
    cloned.roots.other.children = [];
    cloned.roots.other.date_modified = nowTs;
  }
  if (cloned.roots.synced) {
    cloned.roots.synced.children = [];
    cloned.roots.synced.date_modified = nowTs;
  }

  // Clean & disambiguate all individual bookmark titles (strip Feishu zero-width watermarks, noisy suffixes, etc.)
  const titleCleanStats = cleanBookmarkTitlesInRoots(cloned.roots);

  // Sort bookmarks inside every sub-folder by canonical site group (same favicon stacked together)
  // and natural zh-CN name order within each site group!
  for (const child of cloned.roots.bookmark_bar.children || []) {
    if (child.type === 'folder') {
      sortFolderBookmarksBySiteAndName(child);
    }
  }

  // Hard lossless invariant verification!
  const afterItems = collectAllBookmarks(cloned);
  const afterUnique = new Set(afterItems.map((i) => normalizeBookmarkUrl(i.url)));
  if (afterUnique.size !== seenUrls.size) {
    throw new Error(`安全校验失败：整理前唯一链接 ${seenUrls.size} 条，整理后 ${afterUnique.size} 条，已中止写入！`);
  }

  const afterFolderCount = countFolders(cloned);

  return {
    data: cloned,
    stats: {
      beforeTotal: allItems.length,
      beforeUnique: seenUrls.size,
      beforeFolders: beforeFolderCount,
      afterTotal: afterItems.length,
      afterUnique: afterUnique.size,
      afterFolders: afterFolderCount,
      pinnedRootCount: pinnedRootNodes.length,
      duplicatesRemovedCount: duplicatesRemoved.length,
      duplicatesSample: duplicatesRemoved.slice(0, 12),
      titlesRenamedCount: titleCleanStats.renamedCount,
      titlesSample: titleCleanStats.samples,
      tree: summaryTree,
    },
  };
}

/**
 * Derive a visual site-group key from a bookmark URL so pages from the same site/favicon
 * cluster together cleanly inside each folder.
 */
export function extractSiteGroupKey(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return 'localhost';
    if (/(?:^|\.)bilibili\.com$|^b23\.tv$/i.test(host)) return 'bilibili.com';
    if (/(?:^|\.)feishu\.cn$|(?:^|\.)larkoffice\.com$|(?:^|\.)larksuite\.com$/i.test(host)) return 'feishu.cn';
    if (/(?:^|\.)dataeye\.com$/i.test(host)) return 'dataeye.com';
    if (/(?:^|\.)diandian\.com$/i.test(host)) return 'diandian.com';
    if (/(?:^|\.)github\.com$/i.test(host)) return 'github.com';
    if (/(?:^|\.)openai\.com$|^chatgpt\.com$/i.test(host)) return 'openai.com';
    if (/(?:^|\.)nexusmods\.com$/i.test(host)) return 'nexusmods.com';
    if (/(?:^|\.)sciencedirect\.com$/i.test(host)) return 'sciencedirect.com';
    // Preserve distinct Google product favicons (Gemini / Antigravity / AI Studio / Gmail / Docs)
    if (/(?:^|\.)google\.com$/i.test(host)) return host;

    const parts = host.split('.');
    if (parts.length <= 2) return host;
    const lastTwo = parts.slice(-2).join('.');
    if (/^(com|org|net|edu|gov|co)\.(cn|jp|uk|hk|tw|au|kr)$/i.test(lastTwo) && parts.length >= 3) {
      return parts.slice(-3).join('.');
    }
    return lastTwo;
  } catch {
    return '';
  }
}

const nameCollator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

/**
 * Recursively sort URL bookmarks inside folders:
 *   1. Multi-bookmark same-site clusters first (largest clusters first, then site key A-Z),
 *      with bookmarks inside each site sorted naturally by display name.
 *   2. Single-bookmark sites follow below, sorted naturally by display name.
 * Preserves existing folder order (7-pillar taxonomy).
 */
export function sortFolderBookmarksBySiteAndName(folderNode) {
  if (!folderNode || !Array.isArray(folderNode.children)) return;

  const folders = [];
  const urls = [];
  for (const child of folderNode.children) {
    if (child.type === 'folder') {
      sortFolderBookmarksBySiteAndName(child);
      folders.push(child);
    } else if (child.type === 'url') {
      urls.push(child);
    }
  }

  if (urls.length > 1) {
    const siteCounts = new Map();
    const keyOf = new Map();
    for (const u of urls) {
      const k = extractSiteGroupKey(u.url);
      keyOf.set(u, k);
      siteCounts.set(k, (siteCounts.get(k) || 0) + 1);
    }

    urls.sort((a, b) => {
      const ka = keyOf.get(a) || '';
      const kb = keyOf.get(b) || '';
      const ca = siteCounts.get(ka) || 0;
      const cb = siteCounts.get(kb) || 0;

      const aCluster = ca > 1 ? 1 : 0;
      const bCluster = cb > 1 ? 1 : 0;
      if (aCluster !== bCluster) return bCluster - aCluster;

      if (aCluster === 1) {
        if (ca !== cb) return cb - ca;
        if (ka !== kb) return ka.localeCompare(kb, 'en');
      }
      return nameCollator.compare(a.name || '', b.name || '');
    });
  }

  folderNode.children = [...folders, ...urls];
}

/**
 * Merge Edge and Chrome bookmarks losslessly (union of all unique URLs from both browsers),
 * reorganize into the unified 7-pillar folder tree, and clean all titles with V2 rules.
 * Guarantees zero link loss: afterUnique === |Edge ∪ Chrome|.
 */
export function buildUnifiedBookmarksData(edgeJson, chromeJson) {
  const edgeItems = collectAllBookmarks(edgeJson);
  const chromeItems = collectAllBookmarks(chromeJson);

  const edgeUrls = new Set(edgeItems.map((i) => normalizeBookmarkUrl(i.url)).filter(Boolean));
  const chromeUrls = new Set(chromeItems.map((i) => normalizeBookmarkUrl(i.url)).filter(Boolean));
  const unionUrls = new Set([...edgeUrls, ...chromeUrls]);

  let sharedCount = 0;
  let edgeOnlyCount = 0;
  let chromeOnlyCount = 0;
  for (const u of edgeUrls) {
    if (chromeUrls.has(u)) sharedCount += 1;
    else edgeOnlyCount += 1;
  }
  for (const u of chromeUrls) {
    if (!edgeUrls.has(u)) chromeOnlyCount += 1;
  }

  // Deep-clone Edge as base and append Chrome's root children so every folder path & timestamp is preserved
  const merged = JSON.parse(JSON.stringify(edgeJson));
  for (const rootKey of ['bookmark_bar', 'other', 'synced']) {
    const srcChildren = chromeJson?.roots?.[rootKey]?.children;
    if (!Array.isArray(srcChildren) || srcChildren.length === 0) continue;
    if (!merged.roots[rootKey]) {
      merged.roots[rootKey] = JSON.parse(JSON.stringify(chromeJson.roots[rootKey]));
    } else {
      if (!Array.isArray(merged.roots[rootKey].children)) merged.roots[rootKey].children = [];
      merged.roots[rootKey].children.push(...JSON.parse(JSON.stringify(srcChildren)));
    }
  }

  const { data, stats } = buildReorganizedBookmarksData(merged);
  if (stats.afterUnique !== unionUrls.size) {
    throw new Error(
      `双端合并安全校验失败：Edge ∪ Chrome 唯一链接应为 ${unionUrls.size} 条，实际 ${stats.afterUnique} 条，已中止写入！`
    );
  }

  return {
    data,
    stats: {
      ...stats,
      edgeUnique: edgeUrls.size,
      chromeUnique: chromeUrls.size,
      sharedCount,
      edgeOnlyCount,
      chromeOnlyCount,
      unionUnique: unionUrls.size,
    },
  };
}
