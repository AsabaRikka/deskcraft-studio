const API_BASE = 'http://127.0.0.1:3001';
const statusEl = document.getElementById('status');
const descEl = document.getElementById('desc');
const syncBtn = document.getElementById('syncBtn');
const detectedTag = document.getElementById('detectedTag');
const platformSelect = document.getElementById('platformSelect');
const collectBtn = document.getElementById('collectBtn');
const collectResult = document.getElementById('collectResult');

const browserName = /Edg\//i.test(navigator.userAgent) ? 'Microsoft Edge' : 'Google Chrome';

const PLATFORM_LABELS = {
  bilibili: 'B站',
  xiaohongshu: '小红书',
  douyin: '抖音',
  gemini: 'Gemini',
  chatgpt: 'ChatGPT',
  muse: 'MuseAI',
  doubao: '豆包',
};

function detectPlatformFromUrl(url = '') {
  const lower = url.toLowerCase();
  if (lower.includes('bilibili.com')) return 'bilibili';
  if (lower.includes('xiaohongshu.com')) return 'xiaohongshu';
  if (lower.includes('douyin.com')) return 'douyin';
  if (lower.includes('gemini.google.com')) return 'gemini';
  if (lower.includes('chatgpt.com') || lower.includes('chat.openai.com')) return 'chatgpt';
  if (lower.includes('museai') || lower.includes('muse.ai') || lower.includes('muse.chat')) return 'muse';
  if (lower.includes('doubao.com')) return 'doubao';
  return null;
}

function showResult(text, ok = true) {
  collectResult.textContent = text;
  collectResult.className = `result ${ok ? 'ok' : 'err'}`;
}

async function checkServer() {
  try {
    const res = await fetch(`${API_BASE}/api/health`);
    if (res.ok) {
      statusEl.textContent = '已连接';
      statusEl.classList.add('online');
      descEl.textContent = `${browserName} 书签实时双向同步在线。`;
      return true;
    }
    throw new Error();
  } catch {
    statusEl.textContent = '未运行';
    statusEl.classList.remove('online');
    descEl.textContent = '本地 Curio 服务未启动，请在项目目录运行 npm run dev。';
    return false;
  }
}

async function inspectCurrentTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) {
      detectedTag.textContent = '未识别';
      return null;
    }
    const plat = detectPlatformFromUrl(tab.url);
    if (plat) {
      detectedTag.textContent = PLATFORM_LABELS[plat];
      detectedTag.classList.add('online');
      platformSelect.value = plat;
    } else {
      detectedTag.textContent = '普通网页';
    }
    return tab;
  } catch {
    detectedTag.textContent = '普通网页';
    return null;
  }
}

/**
 * Injected directly into the active user-opened tab ONLY when user clicks "同步当前页面到 Curio".
 * Reads visible DOM elements already loaded in the browser; never bypasses auth or anti-bot gates.
 */
function collectVisiblePageItems(platformOverride) {
  const href = location.href;
  const host = location.hostname.toLowerCase();

  const absUrl = (u) => {
    if (!u) return '';
    try {
      const resolved = new URL(u, location.href);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') return resolved.href;
    } catch {}
    return '';
  };

  const pickImg = (root) => {
    const img = root.querySelector('img');
    if (!img) return '';
    const src = img.currentSrc || img.getAttribute('src') || img.getAttribute('data-src') || '';
    if (!src || src.startsWith('data:')) return '';
    return absUrl(src.startsWith('//') ? `https:${src}` : src);
  };

  const clean = (s = '') => String(s).replace(/\s+/g, ' ').trim();

  let platform = platformOverride && platformOverride !== 'auto' ? platformOverride : null;
  if (!platform) {
    if (host.includes('bilibili.com')) platform = 'bilibili';
    else if (host.includes('xiaohongshu.com')) platform = 'xiaohongshu';
    else if (host.includes('douyin.com')) platform = 'douyin';
    else if (host.includes('gemini.google.com')) platform = 'gemini';
    else if (host.includes('chatgpt.com') || host.includes('chat.openai.com')) platform = 'chatgpt';
    else if (host.includes('museai') || host.includes('muse.ai') || host.includes('muse.chat')) platform = 'muse';
    else if (host.includes('doubao.com')) platform = 'doubao';
  }

  const items = [];
  const seen = new Set();
  const pushItem = (obj) => {
    const url = absUrl(obj.url);
    if (!url || seen.has(url)) return;
    seen.add(url);
    items.push({ ...obj, url });
  };

  // ---- 1. Bilibili ----
  if (platform === 'bilibili') {
    const folderName =
      clean(document.querySelector('.fav-name, .fav-info-title, .active .text, .fav-sidenav .cur')?.textContent) ||
      'B站收藏夹';

    const cards = document.querySelectorAll(
      '.bili-video-card, .fav-video-list li, .small-item, [class*="fav-list"] [class*="video-card"]'
    );
    cards.forEach((card) => {
      const a = card.querySelector('a[href*="/video/"], a[href*="bvid="]');
      if (!a) return;
      const url = absUrl(a.getAttribute('href'));
      const title =
        clean(a.getAttribute('title')) ||
        clean(card.querySelector('.title, .bili-video-card__info--tit, h3')?.textContent) ||
        clean(a.textContent);
      if (!title || title === '已失效视频') return;
      const author = clean(
        card.querySelector('.bili-video-card__info--author, .up-name, .author')?.textContent
      );
      pushItem({
        url,
        title,
        coverImage: pickImg(card),
        author,
        collectionName: folderName,
      });
    });

    if (items.length === 0) {
      document.querySelectorAll('a[href*="/video/BV"]').forEach((a) => {
        const title = clean(a.getAttribute('title') || a.textContent);
        if (title.length < 3) return;
        const wrap = a.closest('li, article, div') || a;
        pushItem({
          url: a.getAttribute('href'),
          title,
          coverImage: pickImg(wrap),
          collectionName: folderName,
        });
      });
    }

    if (items.length === 0) {
      const ogImg = document.querySelector('meta[property="og:image"]')?.content || '';
      pushItem({
        url: href,
        title: clean(document.title.replace(/_哔哩哔哩.*$/, '')),
        coverImage: absUrl(ogImg),
        author: clean(document.querySelector('.up-name')?.textContent),
        description: clean(document.querySelector('meta[name="description"]')?.content),
        collectionName: folderName,
      });
    }
    return { platform: 'bilibili', itemType: 'media', items };
  }

  // ---- 2. Xiaohongshu ----
  if (platform === 'xiaohongshu') {
    const cards = document.querySelectorAll('section.note-item, [class*="note-item"]');
    cards.forEach((card) => {
      const a =
        card.querySelector('a.cover[href], a[href*="/explore/"], a[href*="/discovery/item/"], a[href*="/user/profile/"]') ||
        card.querySelector('a[href]');
      if (!a) return;
      const url = absUrl(a.getAttribute('href'));
      if (!url || !url.includes('xiaohongshu.com')) return;
      const title =
        clean(card.querySelector('.title, .footer .title, span[class*="title"]')?.textContent) ||
        clean(a.getAttribute('title')) ||
        clean(card.querySelector('img')?.getAttribute('alt'));
      if (!title) return;
      const author = clean(card.querySelector('.author .name, .author-wrapper .name, .name')?.textContent);
      pushItem({
        url,
        title,
        coverImage: pickImg(card),
        author,
        collectionName: '小红书收藏',
      });
    });

    if (items.length === 0) {
      document.querySelectorAll('a[href*="/explore/"], a[href*="/discovery/item/"]').forEach((a) => {
        const card = a.closest('section, li, div') || a;
        const title = clean(a.textContent || card.querySelector('img')?.alt);
        if (title.length < 2) return;
        pushItem({
          url: a.getAttribute('href'),
          title,
          coverImage: pickImg(card),
          collectionName: '小红书收藏',
        });
      });
    }

    if (items.length === 0) {
      pushItem({
        url: href,
        title: clean(document.querySelector('#detail-title')?.textContent || document.title),
        coverImage: absUrl(document.querySelector('meta[property="og:image"]')?.content || ''),
        description: clean(document.querySelector('#detail-desc')?.textContent || ''),
        author: clean(document.querySelector('.username')?.textContent || ''),
        collectionName: '小红书收藏',
      });
    }
    return { platform: 'xiaohongshu', itemType: 'media', items };
  }

  // ---- 3. Douyin ----
  if (platform === 'douyin') {
    document.querySelectorAll('a[href*="/video/"], a[href*="/note/"]').forEach((a) => {
      const card = a.closest('li, article, div') || a;
      const title =
        clean(card.querySelector('p, [class*="title"], [class*="desc"]')?.textContent) ||
        clean(a.getAttribute('title')) ||
        clean(card.querySelector('img')?.getAttribute('alt')) ||
        clean(a.textContent);
      if (!title || title.length < 2) return;
      const author = clean(card.querySelector('[class*="author"], [class*="nickname"]')?.textContent);
      pushItem({
        url: a.getAttribute('href'),
        title: title.slice(0, 140),
        coverImage: pickImg(card),
        author,
        collectionName: '抖音收藏夹',
      });
    });

    if (items.length === 0) {
      pushItem({
        url: href,
        title: clean(document.title.replace(/\s*-\s*抖音.*$/, '')),
        coverImage: absUrl(document.querySelector('meta[property="og:image"]')?.content || ''),
        collectionName: '抖音收藏夹',
      });
    }
    return { platform: 'douyin', itemType: 'media', items };
  }

  // ---- 4. ChatGPT ----
  if (platform === 'chatgpt') {
    // Active conversation messages
    const activeMsgs = [];
    document.querySelectorAll('[data-message-author-role]').forEach((el) => {
      const role = el.getAttribute('data-message-author-role');
      if (role !== 'user' && role !== 'assistant') return;
      const text = (el.innerText || '').trim();
      if (text) activeMsgs.push({ role, text: text.slice(0, 2000) });
    });

    if (activeMsgs.length > 0) {
      pushItem({
        url: href,
        title: clean(document.title.replace(/\s*[-|]\s*ChatGPT.*$/i, '')) || activeMsgs[0].text.slice(0, 60),
        messages: activeMsgs.slice(0, 40),
        messageCount: activeMsgs.length,
        collectionName: 'ChatGPT 对话',
      });
    }

    // Sidebar conversation history links
    document.querySelectorAll('nav a[href*="/c/"]').forEach((a) => {
      const title = clean(a.textContent);
      if (!title) return;
      pushItem({
        url: a.getAttribute('href'),
        title,
        collectionName: 'ChatGPT 侧边栏历史',
      });
    });

    return { platform: 'chatgpt', itemType: 'chat', items };
  }

  // ---- 5. Gemini ----
  if (platform === 'gemini') {
    const activeMsgs = [];
    document
      .querySelectorAll('user-query, model-response, [class*="query-text"], [class*="response-container-content"]')
      .forEach((el) => {
        const tag = el.tagName.toLowerCase();
        const isUser = tag === 'user-query' || /query/i.test(el.className || '');
        const text = (el.innerText || '').trim();
        if (text && text.length > 1) {
          activeMsgs.push({ role: isUser ? 'user' : 'assistant', text: text.slice(0, 2000) });
        }
      });

    if (activeMsgs.length > 0) {
      pushItem({
        url: href,
        title: clean(document.title.replace(/\s*[-|]\s*Google Gemini.*$/i, '')) || activeMsgs[0].text.slice(0, 60),
        messages: activeMsgs.slice(0, 40),
        messageCount: activeMsgs.length,
        collectionName: 'Gemini 对话',
      });
    }

    document.querySelectorAll('a[href*="/app/"]').forEach((a) => {
      const u = absUrl(a.getAttribute('href'));
      if (!u || u.endsWith('/app') || u.endsWith('/app/')) return;
      const title = clean(a.textContent);
      if (!title || title.length < 2) return;
      pushItem({
        url: u,
        title,
        collectionName: 'Gemini 侧边栏历史',
      });
    });

    if (items.length === 0) {
      pushItem({
        url: href,
        title: clean(document.title) || 'Gemini 对话',
        collectionName: 'Gemini 对话',
      });
    }

    return { platform: 'gemini', itemType: 'chat', items };
  }

  // ---- 6. Doubao ----
  if (platform === 'doubao') {
    const activeMsgs = [];
    document
      .querySelectorAll('[data-testid*="message_text"], [data-testid*="send_message"], [data-testid*="receive_message"], [class*="message-block"]')
      .forEach((el) => {
        const tid = el.getAttribute('data-testid') || el.className || '';
        const text = (el.innerText || '').trim();
        if (!text || text.length < 2) return;
        const isUser = /send|user|human|self/i.test(tid);
        activeMsgs.push({ role: isUser ? 'user' : 'assistant', text: text.slice(0, 2000) });
      });

    if (activeMsgs.length > 0) {
      pushItem({
        url: href,
        title: clean(document.title.replace(/\s*[-|]\s*豆包.*$/, '')) || activeMsgs[0].text.slice(0, 60),
        messages: activeMsgs.slice(0, 40),
        messageCount: activeMsgs.length,
        collectionName: '豆包对话',
      });
    }

    document.querySelectorAll('a[href*="/chat/"]').forEach((a) => {
      const u = absUrl(a.getAttribute('href'));
      if (!u || /\/chat\/?$/.test(u)) return;
      const title = clean(a.textContent);
      if (!title || title.length < 2) return;
      pushItem({
        url: u,
        title,
        collectionName: '豆包侧边栏历史',
      });
    });

    if (items.length === 0) {
      pushItem({
        url: href,
        title: clean(document.title) || '豆包对话',
        collectionName: '豆包对话',
      });
    }

    return { platform: 'doubao', itemType: 'chat', items };
  }

  // ---- 7. MuseAI ----
  if (platform === 'muse') {
    const activeMsgs = [];
    document
      .querySelectorAll('[data-role], [class*="message-item"], [class*="chat-message"], [class*="bubble"], article')
      .forEach((el) => {
        const cls = `${el.getAttribute('data-role') || ''} ${el.className || ''}`;
        const text = (el.innerText || '').trim();
        if (!text || text.length < 2 || text.length > 6000) return;
        const isUser = /user|human|prompt|question|self|right/i.test(cls);
        activeMsgs.push({ role: isUser ? 'user' : 'assistant', text: text.slice(0, 2000) });
      });

    if (activeMsgs.length > 0) {
      pushItem({
        url: href,
        title: clean(document.title.replace(/\s*[-|]\s*Muse.*$/i, '')) || activeMsgs[0].text.slice(0, 60),
        messages: activeMsgs.slice(0, 40),
        messageCount: activeMsgs.length,
        coverImage: absUrl(document.querySelector('meta[property="og:image"]')?.content || ''),
        collectionName: 'MuseAI 对话',
      });
    }

    document
      .querySelectorAll('a[href*="/chat"], a[href*="/c/"], a[href*="/session"], a[href*="/conversation"], a[href*="/thread"]')
      .forEach((a) => {
        const u = absUrl(a.getAttribute('href'));
        const title = clean(a.textContent);
        if (!u || !title || title.length < 2) return;
        pushItem({
          url: u,
          title,
          collectionName: 'MuseAI 历史记录',
        });
      });

    if (items.length === 0) {
      pushItem({
        url: href,
        title: clean(document.title) || 'MuseAI 对话',
        coverImage: absUrl(document.querySelector('meta[property="og:image"]')?.content || ''),
        collectionName: 'MuseAI 对话',
      });
    }

    return { platform: 'muse', itemType: 'chat', items };
  }

  // Generic single-page fallback
  pushItem({
    url: href,
    title: clean(document.title) || href,
    coverImage: absUrl(document.querySelector('meta[property="og:image"]')?.content || ''),
    description: clean(document.querySelector('meta[name="description"]')?.content || ''),
  });
  return { platform: null, itemType: 'bookmark', items };
}

collectBtn.addEventListener('click', async () => {
  collectBtn.disabled = true;
  collectBtn.textContent = '正在采集当前页面…';
  collectResult.style.display = 'none';

  try {
    const serverUp = await checkServer();
    if (!serverUp) {
      throw new Error('本地 Curio 服务未启动，请先运行 npm run dev');
    }

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url || !/^https?:\/\//i.test(tab.url)) {
      throw new Error('当前标签页不是普通网页，无法采集');
    }

    const selectedPlat = platformSelect.value;
    const injected = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: collectVisiblePageItems,
      args: [selectedPlat],
    });

    const payload = injected?.[0]?.result;
    if (!payload || !Array.isArray(payload.items) || payload.items.length === 0) {
      throw new Error('未在当前页面检测到可采集的内容，请确认页面列表已加载完成');
    }

    const res = await fetch(`${API_BASE}/api/connectors/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '写入 Curio 失败');

    const platName = PLATFORM_LABELS[payload.platform] || '网页';
    showResult(
      `已同步 ${platName} 内容到 Curio：共采集 ${payload.items.length} 条（新增 ${data.addedCount}，更新 ${data.updatedCount}）`,
      true
    );
  } catch (err) {
    showResult(err?.message || '采集失败', false);
  } finally {
    collectBtn.disabled = false;
    collectBtn.textContent = '同步当前页面到 Curio';
  }
});

syncBtn.addEventListener('click', () => {
  syncBtn.textContent = '同步中…';
  chrome.runtime.sendMessage({ type: 'SYNC_NOW' }, () => {
    syncBtn.textContent = '已触发';
    checkServer();
    setTimeout(() => {
      syncBtn.textContent = '同步书签';
    }, 1200);
  });
});

checkServer();
inspectCurrentTab();
