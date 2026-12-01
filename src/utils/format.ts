import type { FileCategory, SmartTopic, SoftwareCategory } from '../types';

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, i);
  return `${value >= 100 || i === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

export function formatRelativeTime(ms: number): string {
  if (!ms) return '未知时间';
  const diff = Date.now() - ms;
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} 天前`;
  const month = Math.floor(day / 30);
  if (month < 12) return `${month} 个月前`;
  return `${Math.floor(month / 12)} 年前`;
}

export function formatDateShort(ms: number): string {
  if (!ms) return '-';
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatInstallDate(raw: string): string {
  if (!raw || raw.length !== 8) return '未知';
  return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

export function formatUptime(totalSec: number): string {
  if (!totalSec || totalSec < 60) return '刚刚启动';
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}天 ${hours}小时`;
  if (hours > 0) return `${hours}小时 ${mins}分`;
  return `${mins} 分钟`;
}

export function formatCpuSeconds(sec: number): string {
  if (!sec || sec < 0.1) return '0.0s';
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export const PRIORITY_LABELS: Record<string, { label: string; tone: string }> = {
  High: { label: '高优先', tone: 'text-rose-600 dark:text-rose-400 bg-rose-500/12' },
  AboveNormal: { label: '较高', tone: 'text-amber-700 dark:text-amber-300 bg-amber-500/12' },
  Normal: { label: '标准', tone: 'text-[var(--ink-secondary)] bg-slate-100 dark:bg-white/[0.06]' },
  BelowNormal: { label: '较低', tone: 'text-sky-700 dark:text-sky-300 bg-sky-500/12' },
  Idle: { label: '低优先', tone: 'text-[var(--ink-muted)] bg-slate-100 dark:bg-white/[0.05]' },
};

export const FILE_CATEGORY_META: Record<
  FileCategory,
  { label: string; short: string; color: string; bgSoft: string; order: number }
> = {
  folders: {
    label: '文件夹',
    short: '目录',
    color: '#D97706',
    bgSoft: 'rgba(217, 119, 6, 0.11)',
    order: 0,
  },
  documents: {
    label: '文档与资料',
    short: '文档',
    color: '#2563EB',
    bgSoft: 'rgba(37, 99, 235, 0.10)',
    order: 1,
  },
  images: {
    label: '图片与设计',
    short: '图片',
    color: '#E11D48',
    bgSoft: 'rgba(225, 29, 72, 0.10)',
    order: 2,
  },
  code: {
    label: '代码与配置',
    short: '代码',
    color: '#059669',
    bgSoft: 'rgba(5, 150, 105, 0.10)',
    order: 3,
  },
  media: {
    label: '影音与素材',
    short: '影音',
    color: '#EA580C',
    bgSoft: 'rgba(234, 88, 12, 0.10)',
    order: 4,
  },
  archives: {
    label: '压缩与安装包',
    short: '安装包',
    color: '#0D9488',
    bgSoft: 'rgba(13, 148, 136, 0.10)',
    order: 5,
  },
  shortcuts: {
    label: '快捷方式',
    short: '快捷',
    color: '#0284C7',
    bgSoft: 'rgba(2, 132, 199, 0.10)',
    order: 6,
  },
  others: {
    label: '其他文件',
    short: '其他',
    color: '#64748B',
    bgSoft: 'rgba(100, 116, 139, 0.11)',
    order: 7,
  },
};

export const SMART_TOPIC_META: Record<
  SmartTopic,
  { label: string; desc: string; color: string; bgSoft: string; order: number }
> = {
  scripts_docs: {
    label: '文案与文档',
    desc: '脚本文案、文档、笔记与表格',
    color: '#2563EB',
    bgSoft: 'rgba(37, 99, 235, 0.10)',
    order: 0,
  },
  video_assets: {
    label: '视频与买量素材',
    desc: '成片、素材库、音频与录屏',
    color: '#EA580C',
    bgSoft: 'rgba(234, 88, 12, 0.10)',
    order: 1,
  },
  design_ae: {
    label: 'AE 工程与视觉设计',
    desc: 'AE/PR 工程、九图、封面与设计图',
    color: '#E11D48',
    bgSoft: 'rgba(225, 29, 72, 0.10)',
    order: 2,
  },
  code_dev: {
    label: '代码与开发工程',
    desc: '代码项目、脚本工具与配置',
    color: '#059669',
    bgSoft: 'rgba(5, 150, 105, 0.10)',
    order: 3,
  },
  packages_archive: {
    label: '安装包与归档',
    desc: '压缩包、下载目录与备份归档',
    color: '#0D9488',
    bgSoft: 'rgba(13, 148, 136, 0.10)',
    order: 4,
  },
  shortcuts_tools: {
    label: '快捷方式与工具',
    desc: '桌面快捷方式与网页入口',
    color: '#0284C7',
    bgSoft: 'rgba(2, 132, 199, 0.10)',
    order: 5,
  },
  general: {
    label: '通用资料与其他',
    desc: '其他目录与未归类文件',
    color: '#64748B',
    bgSoft: 'rgba(100, 116, 139, 0.11)',
    order: 6,
  },
};

export const SOFTWARE_CATEGORY_META: Record<
  SoftwareCategory,
  { label: string; color: string }
> = {
  all: { label: '全部软件', color: '#2563EB' },
  pinned: { label: '常用置顶', color: '#D97706' },
  dev: { label: '开发工具', color: '#059669' },
  design: { label: '设计创意', color: '#E11D48' },
  productivity: { label: '效率办公', color: '#2563EB' },
  network: { label: '浏览与网络', color: '#0284C7' },
  media: { label: '影音娱乐', color: '#EA580C' },
  system: { label: '系统实用', color: '#0D9488' },
  other: { label: '其他应用', color: '#64748B' },
};

export const WORKSPACE_ACCENTS = [
  '#2563EB',
  '#0D9488',
  '#059669',
  '#D97706',
  '#E11D48',
  '#0284C7',
  '#EA580C',
  '#475569',
];

export function getInitials(name: string): string {
  const trimmed = (name || '').trim();
  if (!trimmed) return 'AP';
  const words = trimmed.split(/[\s\-_]+/).filter(Boolean);
  if (words.length >= 2 && /^[A-Za-z]/.test(words[0]) && /^[A-Za-z]/.test(words[1])) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return trimmed.slice(0, 2).toUpperCase();
}
