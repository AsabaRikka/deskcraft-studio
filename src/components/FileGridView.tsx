import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowSquareOut, FolderOpen, Clock, PencilSimple, Eye, CaretRight } from '@phosphor-icons/react';
import type { FileItem, SmartTopic } from '../types';
import { SMART_TOPIC_META, formatBytes } from '../utils/format';
import { canEditInBrowser, canPreviewInBrowser } from '../utils/fileCapabilities';
import { api } from '../api/client';
import { FileTypeIcon } from './FileTypeIcon';

interface Props {
  items: FileItem[];
  selectedItemId: string | null;
  onSelectItem: (item: FileItem) => void;
  onEnterFolder: (item: FileItem) => void;
  onOpenWorkbench: (item: FileItem, mode?: 'preview' | 'edit') => void;
  onContextMenuItem: (item: FileItem, x: number, y: number) => void;
  onOpenExternal: (item: FileItem) => void;
  onRevealItem: (item: FileItem) => void;
}

const FILTER_ORDER: ('all' | SmartTopic | 'stale')[] = [
  'all',
  'scripts_docs',
  'video_assets',
  'design_ae',
  'code_dev',
  'packages_archive',
  'shortcuts_tools',
  'general',
  'stale',
];

export function FileGridView({
  items,
  selectedItemId,
  onSelectItem,
  onEnterFolder,
  onOpenWorkbench,
  onContextMenuItem,
  onOpenExternal,
  onRevealItem,
}: Props) {
  const [filter, setFilter] = useState<'all' | SmartTopic | 'stale'>('all');

  const counts: Record<string, number> = {
    all: items.length,
    stale: items.filter((i) => !i.isDirectory && i.isStale).length,
  };
  for (const item of items) {
    counts[item.smartTopic] = (counts[item.smartTopic] || 0) + 1;
  }

  const filtered = items.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'stale') return !item.isDirectory && item.isStale;
    return item.smartTopic === filter;
  });

  return (
    <div className="p-6 max-w-[1640px] mx-auto space-y-5">
      {/* Smart Topic Filter Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTER_ORDER.map((key) => {
          const count = counts[key] || 0;
          if (key !== 'all' && count === 0) return null;
          const active = filter === key;
          const label =
            key === 'all'
              ? '全部'
              : key === 'stale'
                ? '30天未改动'
                : SMART_TOPIC_META[key].label;
          const dotColor =
            key === 'all'
              ? '#2563EB'
              : key === 'stale'
                ? '#D97706'
                : SMART_TOPIC_META[key].color;

          return (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold flex items-center gap-2 border transition-all cursor-pointer ${
                active
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-transparent shadow-xs'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {key !== 'all' && (
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: dotColor }} />
              )}
              <span>{label}</span>
              <span
                className={`font-mono text-[11px] ${
                  active ? 'opacity-75' : 'text-[var(--ink-muted)]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Visual Gallery Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-4">
        {filtered.map((item, idx) => {
          const selected = selectedItemId === item.id;
          const topicMeta = SMART_TOPIC_META[item.smartTopic] || SMART_TOPIC_META.general;
          const canViewInline = canPreviewInBrowser(item);
          const canEditInline = canEditInBrowser(item);

          return (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: Math.min(idx * 0.015, 0.25) }}
              onClick={() => (item.isDirectory ? onEnterFolder(item) : onSelectItem(item))}
              onDoubleClick={() => {
                if (item.isDirectory) onEnterFolder(item);
                else if (canEditInline) onOpenWorkbench(item, 'edit');
                else if (canViewInline) onOpenWorkbench(item, 'preview');
                else onOpenExternal(item);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onContextMenuItem(item, e.clientX, e.clientY);
              }}
              className={`group surface-card rounded-2xl overflow-hidden flex flex-col cursor-pointer transition-all hover:-translate-y-0.5 ${
                selected
                  ? 'ring-2 ring-blue-600 border-blue-600/40'
                  : 'hover:border-[var(--border-strong)]'
              }`}
            >
              {/* Visual Preview Top */}
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-surface-muted)] flex items-center justify-center border-b border-[var(--border-subtle)]">
                {item.canPreviewImage ? (
                  <img
                    src={api.getFileImageUrl(item.path, item.remoteHostId)}
                    alt={item.name}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div
                    className="w-full h-full flex flex-col items-center justify-center gap-2 relative"
                    style={{
                      background: `radial-gradient(circle at 50% 35%, ${topicMeta.bgSoft}, transparent 75%)`,
                    }}
                  >
                    <div className="w-12 h-12 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-xs flex items-center justify-center group-hover:scale-105 transition-transform">
                      <FileTypeIcon category={item.category} ext={item.ext} size={26} />
                    </div>
                    <span className="font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-[var(--bg-surface)]/90 border border-[var(--border-subtle)] text-[var(--ink-secondary)] max-w-[90%] truncate">
                      {item.isDirectory
                        ? item.summaryHint || `${item.childCount} 项`
                        : item.ext.replace('.', '').toUpperCase() || 'FILE'}
                    </span>
                  </div>
                )}

                {item.isStale && !item.isDirectory && (
                  <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/90 text-white text-[10px] font-semibold shadow-xs">
                    <Clock size={10} weight="bold" />
                    <span>30d+</span>
                  </span>
                )}

                {/* Hover Quick Buttons */}
                <div className="opacity-0 group-hover:opacity-100 absolute top-2 right-2 flex items-center gap-1 transition-opacity">
                  {item.isDirectory ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onEnterFolder(item);
                      }}
                      title="进入文件夹"
                      className="px-2 h-7 rounded-lg bg-blue-600 text-white text-[11px] font-semibold flex items-center gap-0.5 shadow-xs cursor-pointer"
                    >
                      <span>进入</span>
                      <CaretRight size={11} weight="bold" />
                    </button>
                  ) : canViewInline ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenWorkbench(item, canEditInline ? 'edit' : 'preview');
                      }}
                      title={canEditInline ? '在线编辑' : '在线预览'}
                      className="px-2 h-7 rounded-lg bg-blue-600 text-white text-[11px] font-semibold flex items-center gap-1 shadow-xs cursor-pointer"
                    >
                      {canEditInline ? <PencilSimple size={11} weight="bold" /> : <Eye size={11} weight="bold" />}
                      <span>{canEditInline ? '编辑' : '预览'}</span>
                    </button>
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenExternal(item);
                      }}
                      title="系统打开"
                      className="w-7 h-7 rounded-lg bg-slate-900/75 text-white hover:bg-blue-600 flex items-center justify-center backdrop-blur-sm cursor-pointer"
                    >
                      <ArrowSquareOut size={13} weight="bold" />
                    </button>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRevealItem(item);
                    }}
                    title="在资源管理器中定位"
                    className="w-7 h-7 rounded-lg bg-slate-900/75 text-white hover:bg-slate-800 flex items-center justify-center backdrop-blur-sm transition-colors cursor-pointer"
                  >
                    <FolderOpen size={13} />
                  </button>
                </div>
              </div>

              {/* Card Body */}
              <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
                <div
                  className="text-[13px] font-semibold text-[var(--ink-primary)] truncate"
                  title={item.name}
                >
                  {item.name}
                </div>
                <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                  <span
                    className="font-medium truncate max-w-[100px]"
                    style={{ color: topicMeta.color }}
                  >
                    {topicMeta.label}
                  </span>
                  <span className="font-mono shrink-0">
                    {item.isDirectory ? `${item.childCount}项` : formatBytes(item.size)}
                  </span>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
