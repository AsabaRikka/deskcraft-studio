export const MEDIA_PLATFORMS = [
  {
    id: 'bilibili',
    label: 'B站',
    fullLabel: '哔哩哔哩收藏夹',
    dotClass: 'bg-sky-500',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200/70',
    launchUrl: 'https://www.bilibili.com/account/favlist',
    hint: '支持公开收藏夹直连，或打开个人收藏夹页点扩展一键采集',
  },
  {
    id: 'xiaohongshu',
    label: '小红书',
    fullLabel: '小红书收藏',
    dotClass: 'bg-rose-500',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/70',
    launchUrl: 'https://www.xiaohongshu.com/explore',
    hint: '打开小红书个人主页「收藏」标签，点扩展一键同步当前列表',
  },
  {
    id: 'douyin',
    label: '抖音',
    fullLabel: '抖音收藏夹',
    dotClass: 'bg-zinc-900',
    badgeClass: 'bg-zinc-100 text-zinc-800 border-zinc-300/70',
    launchUrl: 'https://www.douyin.com/user/self?showTab=favorite_collection',
    hint: '打开抖音网页版「收藏」页，点扩展一键采集视频封面与链接',
  },
];

export const CHAT_PLATFORMS = [
  {
    id: 'gemini',
    label: 'Gemini',
    fullLabel: 'Google Gemini 对话',
    dotClass: 'bg-blue-600',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200/70',
    launchUrl: 'https://gemini.google.com/app',
    hint: '支持扩展一键采集左侧对话与当前内容，也支持 Google Takeout 导出导入',
  },
  {
    id: 'chatgpt',
    label: 'ChatGPT',
    fullLabel: 'ChatGPT 对话',
    dotClass: 'bg-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    launchUrl: 'https://chatgpt.com/',
    hint: '支持官方导出 conversations.json 全量导入，也支持扩展一键同步当前对话',
  },
  {
    id: 'muse',
    label: 'MuseAI',
    fullLabel: 'MuseAI 对话',
    dotClass: 'bg-indigo-600',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200/70',
    launchUrl: 'https://museai.cc/',
    hint: '打开 MuseAI 对话页面，点扩展一键同步历史列表与当前对话内容',
  },
  {
    id: 'doubao',
    label: '豆包',
    fullLabel: '豆包对话',
    dotClass: 'bg-cyan-600',
    badgeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200/70',
    launchUrl: 'https://www.doubao.com/chat/',
    hint: '打开豆包网页版，点扩展一键采集左侧历史会话与当前对话正文',
  },
];

export const ALL_PLATFORMS = [...MEDIA_PLATFORMS, ...CHAT_PLATFORMS];

export const PLATFORM_MAP = Object.fromEntries(ALL_PLATFORMS.map((p) => [p.id, p]));

export function getPlatformMeta(id) {
  return PLATFORM_MAP[id] || null;
}

export function needsProxyForImage(url = '') {
  return /hdslb\.com|xhscdn\.com|douyinpic\.com|bytedance\.com|bilivideo/i.test(url);
}
