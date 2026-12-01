import * as cheerio from 'cheerio';
import { store, extractDomain } from './store.js';
import { localAnalyzeBookmark } from './ai.js';
import { isValidHttpUrl } from './scraper.js';
import { PLATFORM_DEFS, detectPlatformFromUrl } from './platforms.js';

function cleanText(str = '', maxLen = 1800) {
  return String(str || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLen);
}

function buildChatExcerpt(messages = []) {
  return messages
    .slice(0, 24)
    .map((m) => `${m.role === 'user' ? '问' : '答'}：${cleanText(m.text, 500)}`)
    .join('\n')
    .slice(0, 3200);
}

/**
 * Ingest normalized items from the Curio browser extension or connectors
 */
export async function ingestPlatformItems({ platform, itemType, items }) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('没有接收到可同步的条目');
  }

  const def = PLATFORM_DEFS[platform] || null;
  const resolvedPlatform = def?.id || platform || null;
  const resolvedType = itemType || def?.itemType || 'bookmark';
  const settings = store.getSettings();

  const normalized = [];

  for (const raw of items) {
    const url = String(raw?.url || '').trim();
    if (!url || !isValidHttpUrl(url)) continue;

    const detected = detectPlatformFromUrl(url);
    const plat = resolvedPlatform || detected.platform || 'curio';
    const type = resolvedType !== 'bookmark' ? resolvedType : detected.itemType;

    const messages = Array.isArray(raw.messages)
      ? raw.messages
          .filter((m) => m && typeof m.text === 'string' && m.text.trim())
          .slice(0, 40)
          .map((m) => ({
            role: m.role === 'user' ? 'user' : 'assistant',
            text: cleanText(m.text, 2000),
            timestamp: m.timestamp || null,
          }))
      : [];

    const excerpt = raw.excerpt
      ? cleanText(raw.excerpt, 3200)
      : messages.length > 0
        ? buildChatExcerpt(messages)
        : '';

    const messageCount = Number(raw.messageCount || messages.length || 0);
    const domain = extractDomain(url);
    const title = cleanText(raw.title || domain || url, 180);

    const draft = {
      url,
      title,
      siteName: PLATFORM_DEFS[plat]?.label || raw.siteName || domain,
      domain,
      favicon: raw.favicon || `https://www.google.com/s2/favicons?domain=${domain}&sz=64`,
      coverImage: raw.coverImage && isValidHttpUrl(raw.coverImage) ? raw.coverImage : '',
      author: cleanText(raw.author || '', 60),
      collectionName: cleanText(raw.collectionName || '', 80),
      originalFolder: cleanText(raw.collectionName || raw.originalFolder || '', 80),
      description: cleanText(raw.description || '', 400),
      excerpt,
      messages,
      messageCount,
      platform: PLATFORM_DEFS[plat] ? plat : null,
      itemType: type,
      createdAt: raw.createdAt || new Date().toISOString(),
    };

    const analysis = localAnalyzeBookmark(draft, settings.categories);
    normalized.push({
      ...draft,
      summary: raw.summary ? cleanText(raw.summary, 280) : analysis.summary,
      highlights: Array.isArray(raw.highlights) && raw.highlights.length > 0
        ? raw.highlights
        : analysis.highlights,
      category: raw.category || analysis.category,
      tags: Array.isArray(raw.tags) && raw.tags.length > 0 ? raw.tags : analysis.tags,
      healthStatus: 'live',
      checkedAt: new Date().toISOString(),
    });
  }

  if (normalized.length === 0) {
    throw new Error('未解析到有效的链接条目');
  }

  return store.upsertPlatformItems(normalized, resolvedPlatform);
}

/**
 * Parse ChatGPT official export conversations.json
 */
function parseChatGptExport(json) {
  const list = Array.isArray(json) ? json : [];
  const items = [];

  for (const conv of list) {
    if (!conv || typeof conv !== 'object' || !conv.mapping) continue;

    // Walk from current_node backwards to root to get the primary linear thread
    const chain = [];
    let cursor = conv.current_node;
    const visited = new Set();

    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const node = conv.mapping[cursor];
      if (!node) break;
      if (node.message) {
        const role = node.message.author?.role;
        if (role === 'user' || role === 'assistant') {
          const parts = node.message.content?.parts;
          let text = '';
          if (Array.isArray(parts)) {
            text = parts
              .filter((p) => typeof p === 'string')
              .join('\n')
              .trim();
          } else if (typeof node.message.content?.text === 'string') {
            text = node.message.content.text.trim();
          }
          if (text) {
            const ts = node.message.create_time
              ? new Date(node.message.create_time * 1000).toISOString()
              : null;
            chain.unshift({ role, text: cleanText(text, 2000), timestamp: ts });
          }
        }
      }
      cursor = node.parent;
    }

    const convId = conv.conversation_id || conv.id || '';
    const url = convId
      ? `https://chatgpt.com/c/${convId}`
      : `https://chatgpt.com/?curio_import=${encodeURIComponent(conv.title || String(items.length))}`;
    const createdAt = conv.create_time
      ? new Date(conv.create_time * 1000).toISOString()
      : new Date().toISOString();

    items.push({
      url,
      title: cleanText(conv.title || chain[0]?.text || 'ChatGPT 对话', 140),
      platform: 'chatgpt',
      itemType: 'chat',
      messages: chain.slice(0, 40),
      messageCount: chain.length,
      collectionName: 'ChatGPT 历史对话',
      createdAt,
    });
  }

  return items;
}

/**
 * Parse Google Gemini Takeout JSON or HTML (My Activity -> Gemini Apps)
 */
function parseGeminiTakeoutJson(json) {
  const list = Array.isArray(json) ? json : [];
  const items = [];

  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (!entry || typeof entry !== 'object') continue;
    const rawTitle = String(entry.title || '');
    const promptText = rawTitle.replace(/^Prompted\s+/i, '').replace(/^提示了\s*/i, '').trim();
    const responseParts = [];

    if (Array.isArray(entry.safeHtmlItem)) {
      for (const item of entry.safeHtmlItem) {
        if (item?.html) {
          const $ = cheerio.load(item.html);
          const txt = $.text().replace(/\s+/g, ' ').trim();
          if (txt) responseParts.push(txt);
        }
      }
    }
    if (Array.isArray(entry.subtitles)) {
      for (const s of entry.subtitles) {
        if (s?.name) responseParts.push(s.name);
      }
    }

    const messages = [];
    if (promptText) messages.push({ role: 'user', text: cleanText(promptText, 1500) });
    if (responseParts.length > 0) {
      messages.push({ role: 'assistant', text: cleanText(responseParts.join('\n'), 2000) });
    }
    if (messages.length === 0) continue;

    const ts = entry.time ? new Date(entry.time).toISOString() : new Date().toISOString();
    const url =
      entry.titleUrl && isValidHttpUrl(entry.titleUrl)
        ? entry.titleUrl
        : `https://gemini.google.com/app#takeout-${encodeURIComponent(ts)}-${i}`;

    items.push({
      url,
      title: cleanText(promptText || 'Gemini 对话记录', 120),
      platform: 'gemini',
      itemType: 'chat',
      messages,
      messageCount: messages.length,
      collectionName: 'Gemini 历史记录',
      createdAt: ts,
    });
  }

  return items;
}

function parseGeminiTakeoutHtml(html) {
  const $ = cheerio.load(html);
  const items = [];

  $('.outer-cell, .content-cell').each((idx, el) => {
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    if (text.length < 15) return;
    if (!/prompted|gemini|提示了/i.test(text) && items.length > 0) return;

    const cleaned = text.replace(/^Gemini Apps\s*/i, '').replace(/^Prompted\s+/i, '').trim();
    if (!cleaned) return;
    const href = $(el).find('a[href^="http"]').first().attr('href') || '';
    const url = isValidHttpUrl(href)
      ? href
      : `https://gemini.google.com/app#html-${idx}-${encodeURIComponent(cleaned.slice(0, 24))}`;

    items.push({
      url,
      title: cleanText(cleaned, 100),
      platform: 'gemini',
      itemType: 'chat',
      messages: [{ role: 'user', text: cleanText(cleaned, 1500) }],
      messageCount: 1,
      collectionName: 'Gemini Takeout',
      createdAt: new Date().toISOString(),
    });
  });

  return items.slice(0, 500);
}

/**
 * Parse uploaded AI chat export file (ChatGPT conversations.json, Gemini Takeout JSON/HTML, or generic JSON)
 */
export async function importChatExportFile({ fileName = '', text = '', platformHint = 'auto' }) {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error('上传的文件内容为空');

  let items = [];
  let detectedPlatform = platformHint !== 'auto' ? platformHint : 'chatgpt';

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const json = JSON.parse(trimmed);
    const arr = Array.isArray(json) ? json : json.conversations || json.items || json.chats || [];

    if (arr.length > 0 && arr[0]?.mapping) {
      detectedPlatform = 'chatgpt';
      items = parseChatGptExport(arr);
    } else if (
      arr.length > 0 &&
      (arr[0]?.header === 'Gemini Apps' || arr[0]?.safeHtmlItem || /^Prompted\s/i.test(arr[0]?.title || ''))
    ) {
      detectedPlatform = 'gemini';
      items = parseGeminiTakeoutJson(arr);
    } else if (arr.length > 0) {
      // Generic JSON export (Doubao / MuseAI / custom)
      items = arr
        .map((c, idx) => {
          const msgs = Array.isArray(c.messages)
            ? c.messages.map((m) => ({
                role: m.role === 'user' ? 'user' : 'assistant',
                text: cleanText(m.text || m.content || '', 2000),
              }))
            : [];
          const fallbackBase =
            detectedPlatform === 'doubao'
              ? 'https://www.doubao.com/chat/'
              : detectedPlatform === 'muse'
                ? 'https://museai.cc/chat/'
                : detectedPlatform === 'gemini'
                  ? 'https://gemini.google.com/app/'
                  : 'https://chatgpt.com/c/';
          const url = isValidHttpUrl(c.url) ? c.url : `${fallbackBase}import-${idx}-${Date.now()}`;
          return {
            url,
            title: cleanText(c.title || msgs[0]?.text || 'AI 对话记录', 140),
            platform: PLATFORM_DEFS[c.platform]?.id || detectedPlatform,
            itemType: 'chat',
            messages: msgs,
            messageCount: msgs.length,
            collectionName: c.collectionName || `${PLATFORM_DEFS[detectedPlatform]?.label || 'AI'} 导出`,
            createdAt: c.createdAt || new Date().toISOString(),
          };
        })
        .filter((x) => x.title);
    }
  } else if (fileName.toLowerCase().endsWith('.html') || trimmed.includes('<html') || trimmed.includes('content-cell')) {
    detectedPlatform = 'gemini';
    items = parseGeminiTakeoutHtml(trimmed);
  } else {
    throw new Error('暂不支持该文件格式，请上传 ChatGPT conversations.json、Gemini Takeout JSON/HTML 或标准对话 JSON');
  }

  if (items.length === 0) {
    throw new Error('未在文件中解析到有效对话记录，请确认是否为正确的官方导出文件');
  }

  const res = await ingestPlatformItems({
    platform: detectedPlatform,
    itemType: 'chat',
    items,
  });

  return {
    platform: detectedPlatform,
    parsed: items.length,
    ...res,
  };
}

/**
 * Pull a PUBLIC Bilibili favorite folder using Bilibili's public read-only API
 */
export async function pullPublicBilibiliFavlist(input) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('请输入 B站公开收藏夹链接或 media_id（fid）');

  let mediaId = '';
  if (/^\d+$/.test(raw)) {
    mediaId = raw;
  } else {
    const match = raw.match(/[?&](?:fid|media_id)=(\d+)/i) || raw.match(/\/favlist\/(\d+)/i);
    if (match) mediaId = match[1];
  }

  if (!mediaId) {
    throw new Error('未能从链接中识别收藏夹 ID（fid），请粘贴包含 fid=数字 的链接或直接输入数字 ID');
  }

  const items = [];
  let folderTitle = 'B站收藏夹';
  const MAX_PAGES = 5;

  for (let pn = 1; pn <= MAX_PAGES; pn += 1) {
    const apiUrl = `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${mediaId}&pn=${pn}&ps=20&platform=web`;
    const res = await fetch(apiUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Referer: 'https://www.bilibili.com/',
      },
    });

    if (!res.ok) {
      throw new Error(`B站接口请求失败 (${res.status})`);
    }
    const json = await res.json();
    if (json.code !== 0) {
      if (json.code === -403 || json.code === 11016 || /私密|权限/i.test(json.message || '')) {
        throw new Error(
          '该 B站收藏夹为私密状态，无法免登录读取。请直接在浏览器打开 B站收藏夹页面，点击 Curio 扩展里的「同步当前页面」一键采集。'
        );
      }
      throw new Error(json.message || `B站接口返回错误 (${json.code})`);
    }

    if (json.data?.info?.title) {
      folderTitle = json.data.info.title;
    }

    const medias = Array.isArray(json.data?.medias) ? json.data.medias : [];
    if (medias.length === 0) break;

    for (const m of medias) {
      if (!m || m.attr === 9 || m.title === '已失效视频') continue;
      const bvid = m.bvid || m.bv_id;
      const url = bvid
        ? `https://www.bilibili.com/video/${bvid}`
        : `https://www.bilibili.com/video/av${m.id}`;

      items.push({
        url,
        title: m.title || url,
        coverImage: m.cover ? m.cover.replace(/^http:\/\//i, 'https://') : '',
        author: m.upper?.name || '',
        collectionName: folderTitle,
        description: m.intro || '',
        createdAt: m.fav_time ? new Date(m.fav_time * 1000).toISOString() : new Date().toISOString(),
      });
    }

    if (!json.data?.has_more) break;
  }

  if (items.length === 0) {
    throw new Error('该公开收藏夹中暂无有效视频');
  }

  const result = await ingestPlatformItems({
    platform: 'bilibili',
    itemType: 'media',
    items,
  });

  return {
    folderTitle,
    mediaId,
    fetched: items.length,
    ...result,
  };
}
