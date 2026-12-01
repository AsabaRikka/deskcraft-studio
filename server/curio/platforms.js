export const PLATFORM_DEFS = {
  bilibili: { id: 'bilibili', label: 'B站', group: 'media', itemType: 'media' },
  xiaohongshu: { id: 'xiaohongshu', label: '小红书', group: 'media', itemType: 'media' },
  douyin: { id: 'douyin', label: '抖音', group: 'media', itemType: 'media' },
  gemini: { id: 'gemini', label: 'Gemini', group: 'chat', itemType: 'chat' },
  chatgpt: { id: 'chatgpt', label: 'ChatGPT', group: 'chat', itemType: 'chat' },
  muse: { id: 'muse', label: 'MuseAI', group: 'chat', itemType: 'chat' },
  doubao: { id: 'doubao', label: '豆包', group: 'chat', itemType: 'chat' },
};

export const MEDIA_PLATFORM_IDS = ['bilibili', 'xiaohongshu', 'douyin'];
export const CHAT_PLATFORM_IDS = ['gemini', 'chatgpt', 'muse', 'doubao'];
export const ALL_PLATFORM_IDS = [...MEDIA_PLATFORM_IDS, ...CHAT_PLATFORM_IDS];

export function detectPlatformFromUrl(rawUrl = '') {
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();

    if (host.includes('bilibili.com') || host === 'b23.tv') {
      return { platform: 'bilibili', itemType: 'media' };
    }
    if (host.includes('xiaohongshu.com') || host === 'xhslink.com') {
      return { platform: 'xiaohongshu', itemType: 'media' };
    }
    if (host.includes('douyin.com') || host.includes('iesdouyin.com')) {
      return { platform: 'douyin', itemType: 'media' };
    }
    if (host === 'gemini.google.com' || host.endsWith('.gemini.google.com')) {
      return { platform: 'gemini', itemType: 'chat' };
    }
    if (host === 'chatgpt.com' || host === 'chat.openai.com') {
      return { platform: 'chatgpt', itemType: 'chat' };
    }
    if (
      host.includes('museai') ||
      host === 'muse.ai' ||
      host.endsWith('.muse.ai') ||
      host.includes('muse.chat')
    ) {
      return { platform: 'muse', itemType: 'chat' };
    }
    if (host === 'doubao.com' || host.endsWith('.doubao.com')) {
      return { platform: 'doubao', itemType: 'chat' };
    }
  } catch {
    // ignore invalid URL
  }
  return { platform: null, itemType: 'bookmark' };
}

export function resolveItemPlatform(item) {
  if (item.platform && PLATFORM_DEFS[item.platform]) {
    return item.platform;
  }
  const sources = Array.isArray(item.sources) ? item.sources : [];
  for (const s of sources) {
    if (PLATFORM_DEFS[s]) return s;
  }
  return detectPlatformFromUrl(item.url).platform;
}
