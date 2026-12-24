export const HEALTH_META = {
  live: {
    label: '可用',
    short: '正常',
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
    pillOverlay: 'bg-white/90 text-emerald-700 border-black/[0.06]',
  },
  redirect: {
    label: '已重定向',
    short: '重定向',
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200/70',
    pillOverlay: 'bg-white/90 text-amber-700 border-black/[0.06]',
  },
  dead: {
    label: '已失效',
    short: '失效',
    dotClass: 'bg-rose-500',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/70',
    pillOverlay: 'bg-white/90 text-rose-700 border-black/[0.06]',
  },
  timeout: {
    label: '连接超时',
    short: '超时',
    dotClass: 'bg-rose-400',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/70',
    pillOverlay: 'bg-white/90 text-rose-700 border-black/[0.06]',
  },
  unchecked: {
    label: '待检测',
    short: '待测',
    dotClass: 'bg-zinc-300',
    badgeClass: 'bg-zinc-100 text-zinc-600 border-zinc-200/70',
    pillOverlay: 'bg-white/90 text-zinc-600 border-black/[0.06]',
  },
};

export function getHealthMeta(status) {
  return HEALTH_META[status] || HEALTH_META.unchecked;
}

export function formatRelativeTime(iso) {
  if (!iso) return '未检测';
  const diff = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diff)) return '刚刚';
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return '刚刚';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} 天前`;
  return new Date(iso).toLocaleDateString('zh-CN');
}

export function getImageProxyUrl(url) {
  if (!url) return '';
  return `/api/image-proxy?url=${encodeURIComponent(url)}`;
}

// Deterministic subtle light architectural gradients for cover-less editorial cards
const EDITORIAL_BACKGROUNDS = [
  'from-[#F4F5F7] via-[#ECEFF4] to-[#E6EAF2]',
  'from-[#F3F4F6] via-[#EFF2F6] to-[#E8EDF5]',
  'from-[#F5F6F8] via-[#EDF0F5] to-[#E5E9F0]',
  'from-[#F6F6F7] via-[#EFEFF2] to-[#E7E8EE]',
];

export function pickEditorialBg(seed = '') {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return EDITORIAL_BACKGROUNDS[hash % EDITORIAL_BACKGROUNDS.length];
}
