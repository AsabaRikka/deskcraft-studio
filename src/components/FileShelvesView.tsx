import { useState } from 'react';
import { motion } from 'motion/react';
import {
  CaretDown,
  CaretRight,
  ArrowSquareOut,
  FolderOpen,
  Trash,
  Clock,
  Sparkle,
  FolderSimplePlus,
  DotsSixVertical,
} from '@phosphor-icons/react';
import type { CustomShelf, FileCategory, FileItem, WorkspaceScanResult } from '../types';
import { FILE_CATEGORY_META, formatBytes, formatRelativeTime } from '../utils/format';
import { api } from '../api/client';
import { FileTypeIcon } from './FileTypeIcon';

interface Props {
  scan: WorkspaceScanResult;
  items: FileItem[];
  selectedItemId: string | null;
  onSelectItem: (item: FileItem) => void;
  onOpenItem: (item: FileItem) => void;
  onRevealItem: (item: FileItem) => void;
  onAssignShelf: (fileName: string, shelfId: string) => void;
  onDeleteShelf: (shelfId: string) => void;
  onOpenOrganize: () => void;
  onCreateShelf: () => void;
}

interface ShelfBucket {
  id: string;
  name: string;
  accent: string;
  isCustom: boolean;
  category?: FileCategory;
  items: FileItem[];
  totalSize: number;
}

const DEFAULT_ORDER: FileCategory[] = [
  'folders',
  'documents',
  'images',
  'code',
  'media',
  'archives',
  'shortcuts',
  'others',
];

export function FileShelvesView({
  scan,
  items,
  selectedItemId,
  onSelectItem,
  onOpenItem,
  onRevealItem,
  onAssignShelf,
  onDeleteShelf,
  onOpenOrganize,
  onCreateShelf,
}: Props) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dragOverShelf, setDragOverShelf] = useState<string | null>(null);
  const [draggingFile, setDraggingFile] = useState<string | null>(null);
  const [onlyStale, setOnlyStale] = useState(false);

  const visibleItems = onlyStale ? items.filter((i) => !i.isDirectory && i.isStale) : items;

  // Build shelves: custom shelves first, then populated default category shelves
  const buckets: ShelfBucket[] = [];
  const customIds = new Set(scan.customShelves.map((s) => s.id));

  for (const cs of scan.customShelves as CustomShelf[]) {
    const bucketItems = visibleItems.filter((i) => i.shelfId === cs.id);
    buckets.push({
      id: cs.id,
      name: cs.name,
      accent: cs.accent,
      isCustom: true,
      items: bucketItems,
      totalSize: bucketItems.reduce((a, b) => a + b.size, 0),
    });
  }

  for (const cat of DEFAULT_ORDER) {
    const bucketItems = visibleItems.filter((i) => !customIds.has(i.shelfId) && i.shelfId === cat);
    if (bucketItems.length === 0) continue;
    const meta = FILE_CATEGORY_META[cat];
    buckets.push({
      id: cat,
      name: meta.label,
      accent: meta.color,
      isCustom: false,
      category: cat,
      items: bucketItems,
      totalSize: bucketItems.reduce((a, b) => a + b.size, 0),
    });
  }

  const totalBarSize = Math.max(1, scan.stats.totalSize);
  const breakdownEntries = DEFAULT_ORDER.map((cat) => ({
    cat,
    meta: FILE_CATEGORY_META[cat],
    ...(scan.stats.categoryBreakdown[cat] || { count: 0, size: 0 }),
  })).filter((e) => e.count > 0);

  return (
    <div className="p-6 max-w-[1640px] mx-auto space-y-6">
      {/* Compact Architectural Summary Strip */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6">
            <MetricPill label="总项目" value={String(scan.stats.totalItems)} sub={`${scan.stats.totalFolders} 文件夹 · ${scan.stats.totalFiles} 文件`} />
            <div className="w-px h-8 bg-[var(--border-subtle)] hidden sm:block" />
            <MetricPill label="可见占用" value={formatBytes(scan.stats.totalSize)} sub="当前目录层级" />
            <div className="w-px h-8 bg-[var(--border-subtle)] hidden sm:block" />
            <MetricPill
              label="超 30 天未动"
              value={String(scan.stats.staleCount)}
              sub="可归档减负"
              highlight={scan.stats.staleCount > 5}
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setOnlyStale((v) => !v)}
              className={`px-3 py-1.5 rounded-xl text-[12px] font-semibold border flex items-center gap-1.5 transition-all cursor-pointer ${
                onlyStale
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                  : 'bg-[var(--bg-surface-muted)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Clock size={14} weight="duotone" />
              <span>{onlyStale ? '仅看沉淀文件' : '筛选30天未动'}</span>
            </button>
            {scan.stats.totalFiles > 6 && (
              <button
                onClick={onOpenOrganize}
                className="px-3 py-1.5 rounded-xl text-[12px] font-semibold bg-blue-600/10 text-blue-700 dark:text-blue-300 hover:bg-blue-600/16 border border-blue-600/20 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkle size={14} weight="duotone" />
                <span>一键归类 {scan.stats.totalFiles} 个散落文件</span>
              </button>
            )}
          </div>
        </div>

        {/* Multi-segment visual composition bar */}
        <div className="space-y-2">
          <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden flex gap-[2px]">
            {breakdownEntries.map((entry) => {
              const pct = Math.max(2, (entry.size / totalBarSize) * 100);
              return (
                <div
                  key={entry.cat}
                  style={{ width: `${pct}%`, backgroundColor: entry.meta.color }}
                  title={`${entry.meta.label}: ${entry.count} 项 (${formatBytes(entry.size)})`}
                  className="h-full first:rounded-l-full last:rounded-r-full opacity-90 hover:opacity-100 transition-opacity"
                />
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-[var(--ink-muted)]">
            {breakdownEntries.map((entry) => (
              <span key={entry.cat} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: entry.meta.color }}
                />
                <span className="font-medium text-[var(--ink-secondary)]">{entry.meta.label}</span>
                <span className="font-mono">{entry.count}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {buckets.length === 0 ? (
        <div className="surface-card rounded-2xl p-14 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            <FolderSimplePlus size={28} weight="duotone" />
          </div>
          <div className="text-[16px] font-bold text-[var(--ink-primary)]">
            {onlyStale ? '太棒了，没有超过 30 天未改动的沉淀文件' : '当前目录干净整洁'}
          </div>
          <p className="text-[13px] text-[var(--ink-muted)] max-w-md mx-auto">
            {onlyStale
              ? '取消筛选即可查看全部桌面与文件夹内容。'
              : '你可以新建收纳盒，或从左侧栏添加更多需要可视化整理的本地文件夹。'}
          </p>
        </div>
      ) : (
        /* Spatial Bento Shelves Grid */
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
          {buckets.map((shelf, idx) => {
            const isCollapsed = Boolean(collapsed[shelf.id]);
            const isDragTarget = dragOverShelf === shelf.id;

            return (
              <motion.section
                key={shelf.id}
                layout
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: Math.min(idx * 0.03, 0.2) }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverShelf !== shelf.id) setDragOverShelf(shelf.id);
                }}
                onDragLeave={() => {
                  if (dragOverShelf === shelf.id) setDragOverShelf(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverShelf(null);
                  const fileName = e.dataTransfer.getData('text/deskcraft-file');
                  if (fileName) {
                    onAssignShelf(fileName, shelf.id);
                  }
                  setDraggingFile(null);
                }}
                className={`surface-card rounded-2xl overflow-hidden transition-all ${
                  isDragTarget
                    ? 'ring-2 ring-blue-500 ring-offset-2 ring-offset-[var(--bg-canvas)] scale-[1.01]'
                    : ''
                }`}
              >
                {/* Shelf Header */}
                <div className="px-4 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[var(--bg-surface-muted)]/60">
                  <button
                    onClick={() =>
                      setCollapsed((prev) => ({ ...prev, [shelf.id]: !prev[shelf.id] }))
                    }
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: shelf.accent }}
                    />
                    <span className="text-[14px] font-bold text-[var(--ink-primary)] truncate">
                      {shelf.name}
                    </span>
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/10 text-[var(--ink-secondary)]">
                      {shelf.items.length}
                    </span>
                    {shelf.isCustom && (
                      <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                        自定义
                      </span>
                    )}
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11.5px] font-mono text-[var(--ink-muted)] mr-1">
                      {formatBytes(shelf.totalSize)}
                    </span>
                    {shelf.isCustom && (
                      <button
                        onClick={() => onDeleteShelf(shelf.id)}
                        title="删除自定义收纳盒（不删除实际文件）"
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash size={13} />
                      </button>
                    )}
                    <button
                      onClick={() =>
                        setCollapsed((prev) => ({ ...prev, [shelf.id]: !prev[shelf.id] }))
                      }
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                    >
                      {isCollapsed ? <CaretRight size={14} /> : <CaretDown size={14} />}
                    </button>
                  </div>
                </div>

                {/* Shelf Body */}
                {!isCollapsed && (
                  <div className="p-2.5 max-h-[370px] overflow-y-auto space-y-1">
                    {shelf.items.length === 0 ? (
                      <div className="py-8 px-4 text-center rounded-xl border border-dashed border-[var(--border-strong)] text-[12px] text-[var(--ink-muted)]">
                        拖拽任意文件卡片到此收纳盒中进行可视化分组
                      </div>
                    ) : (
                      shelf.items.map((item) => {
                        const selected = selectedItemId === item.id;
                        const isDragging = draggingFile === item.name;

                        return (
                          <div
                            key={item.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/deskcraft-file', item.name);
                              e.dataTransfer.effectAllowed = 'move';
                              setDraggingFile(item.name);
                            }}
                            onDragEnd={() => {
                              setDraggingFile(null);
                              setDragOverShelf(null);
                            }}
                            onClick={() => onSelectItem(item)}
                            onDoubleClick={() => onOpenItem(item)}
                            className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-xl border transition-all cursor-pointer ${
                              selected
                                ? 'bg-blue-600/[0.08] border-blue-500/40 shadow-2xs'
                                : 'bg-transparent border-transparent hover:bg-slate-100/80 dark:hover:bg-white/[0.05] hover:border-[var(--border-subtle)]'
                            } ${isDragging ? 'opacity-45 scale-[0.98]' : ''}`}
                          >
                            <DotsSixVertical
                              size={13}
                              className="shrink-0 text-[var(--ink-muted)] opacity-0 group-hover:opacity-60 transition-opacity cursor-grab"
                            />

                            {/* Thumbnail or File Icon */}
                            {item.canPreviewImage ? (
                              <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 border border-[var(--border-subtle)] bg-slate-100 dark:bg-white/5">
                                <img
                                  src={api.getFileImageUrl(item.path)}
                                  alt={item.name}
                                  loading="lazy"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            ) : (
                              <div
                                className="w-9 h-9 rounded-lg shrink-0 flex items-center justify-center"
                                style={{
                                  backgroundColor:
                                    FILE_CATEGORY_META[item.category]?.bgSoft ||
                                    'rgba(100,116,139,0.1)',
                                }}
                              >
                                <FileTypeIcon category={item.category} ext={item.ext} size={19} />
                              </div>
                            )}

                            {/* Name & Meta */}
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] font-medium text-[var(--ink-primary)] truncate">
                                {item.name}
                              </div>
                              <div className="flex items-center gap-2 text-[11px] text-[var(--ink-muted)] mt-0.5">
                                <span className="font-mono">
                                  {item.isDirectory
                                    ? `${item.childCount} 项`
                                    : formatBytes(item.size)}
                                </span>
                                <span>·</span>
                                <span>{formatRelativeTime(item.mtimeMs)}</span>
                                {item.isStale && !item.isDirectory && (
                                  <span className="px-1.5 py-0 rounded bg-amber-500/12 text-amber-700 dark:text-amber-300 text-[10px] font-medium">
                                    沉淀
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Quick Hover Actions */}
                            <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity shrink-0">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenItem(item);
                                }}
                                title="打开"
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-secondary)] hover:text-blue-600 hover:bg-blue-500/10 transition-colors cursor-pointer"
                              >
                                <ArrowSquareOut size={14} weight="bold" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onRevealItem(item);
                                }}
                                title="在资源管理器中定位"
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-black/6 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              >
                                <FolderOpen size={14} />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </motion.section>
            );
          })}

          {/* Create Custom Shelf Card */}
          <button
            onClick={onCreateShelf}
            className="min-h-[150px] rounded-2xl border-2 border-dashed border-[var(--border-strong)] hover:border-blue-500/60 hover:bg-blue-500/[0.03] transition-all p-6 flex flex-col items-center justify-center gap-2 text-[var(--ink-muted)] hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-slate-200/70 dark:bg-white/8 group-hover:bg-blue-500/12 flex items-center justify-center transition-colors">
              <FolderSimplePlus size={20} weight="duotone" />
            </div>
            <span className="text-[13.5px] font-semibold">新建自定义收纳盒</span>
            <span className="text-[11.5px] opacity-80">支持拖拽归组并一键同步到真实文件夹</span>
          </button>
        </div>
      )}
    </div>
  );
}

function MetricPill({
  label,
  value,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
        {label}
      </div>
      <div className="flex items-baseline gap-2 mt-0.5">
        <span
          className={`text-[20px] font-bold font-mono tracking-tight ${
            highlight ? 'text-amber-600 dark:text-amber-400' : 'text-[var(--ink-primary)]'
          }`}
        >
          {value}
        </span>
        <span className="text-[11.5px] text-[var(--ink-muted)]">{sub}</span>
      </div>
    </div>
  );
}
