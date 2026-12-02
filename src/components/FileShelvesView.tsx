import { memo, useRef, useState } from 'react';
import {
  CaretDown,
  CaretRight,
  FolderOpen,
  Trash,
  Sparkle,
  FolderSimplePlus,
  DotsSixVertical,
  Eye,
  PencilSimple,
  ArrowCounterClockwise,
  ShieldCheck,
  Check,
} from '@phosphor-icons/react';
import type {
  CustomShelf,
  FileCategory,
  FileClipboardState,
  FileItem,
  SmartTopic,
  WorkspaceScanResult,
} from '../types';
import {
  FILE_CATEGORY_META,
  SMART_TOPIC_META,
  formatBytes,
  formatRelativeTime,
} from '../utils/format';
import { api } from '../api/client';
import { canEditInBrowser, canPreviewInBrowser } from '../utils/fileCapabilities';
import { FileTypeIcon } from './FileTypeIcon';

interface Props {
  scan: WorkspaceScanResult;
  items: FileItem[];
  selectedIds: Set<string>;
  onChangeSelectedIds: (next: Set<string>) => void;
  clipboard: FileClipboardState | null;
  onSelectItem: (item: FileItem) => void;
  onEnterFolder: (item: FileItem) => void;
  onOpenWorkbench: (item: FileItem, mode?: 'preview' | 'edit') => void;
  onContextMenuItem: (item: FileItem, x: number, y: number) => void;
  onContextMenuBlank: (x: number, y: number) => void;
  onOpenExternal: (item: FileItem) => void;
  onRevealItem: (item: FileItem) => void;
  onAssignShelf: (fileName: string, shelfId: string) => void;
  onDeleteShelf: (shelfId: string) => void;
  onResetShelves: () => void;
  onSmartClassify: () => void;
  isClassifying: boolean;
  onCreateShelf: () => void;
}

interface ShelfBucket {
  id: string;
  name: string;
  desc?: string;
  accent: string;
  isCustom: boolean;
  items: FileItem[];
  totalSize: number;
}

const TOPIC_ORDER: SmartTopic[] = [
  'scripts_docs',
  'video_assets',
  'design_ae',
  'code_dev',
  'packages_archive',
  'shortcuts_tools',
  'general',
];

const FORMAT_ORDER: FileCategory[] = [
  'documents',
  'media',
  'images',
  'code',
  'archives',
  'shortcuts',
  'folders',
  'others',
];

export const FileShelvesView = memo(function FileShelvesView({
  scan,
  items,
  selectedIds,
  onChangeSelectedIds,
  clipboard,
  onSelectItem,
  onEnterFolder,
  onOpenWorkbench,
  onContextMenuItem,
  onContextMenuBlank,
  onOpenExternal,
  onRevealItem,
  onAssignShelf,
  onDeleteShelf,
  onResetShelves,
  onSmartClassify,
  isClassifying,
  onCreateShelf,
}: Props) {
  const [groupMode, setGroupMode] = useState<'topic' | 'format'>('topic');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [dragOverShelf, setDragOverShelf] = useState<string | null>(null);
  const [draggingFile, setDraggingFile] = useState<string | null>(null);
  const [activeTopicFilter, setActiveTopicFilter] = useState<string>('all');
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const cutPathSet = new Set(
    clipboard && clipboard.mode === 'cut' ? clipboard.items.map((x) => x.path.toLowerCase()) : []
  );

  function handleContainerMouseDown(e: React.MouseEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (!target || target.closest('[data-file-item-id]') || target.closest('button') || target.closest('input')) {
      return;
    }
    const startX = e.clientX;
    const startY = e.clientY;
    const additive = e.ctrlKey || e.metaKey;
    const baseSelection = additive ? new Set(selectedIdsRef.current) : new Set<string>();
    let moved = false;

    function onMove(ev: MouseEvent) {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
      moved = true;
      setMarquee({ x1: startX, y1: startY, x2: ev.clientX, y2: ev.clientY });
      const left = Math.min(startX, ev.clientX);
      const right = Math.max(startX, ev.clientX);
      const top = Math.min(startY, ev.clientY);
      const bottom = Math.max(startY, ev.clientY);
      const next = new Set(baseSelection);
      containerRef.current?.querySelectorAll<HTMLElement>('[data-file-item-id]').forEach((node) => {
        const r = node.getBoundingClientRect();
        if (!(r.right < left || r.left > right || r.bottom < top || r.top > bottom) && node.dataset.fileItemId) {
          next.add(node.dataset.fileItemId);
        }
      });
      onChangeSelectedIds(next);
    }

    function onUp() {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setMarquee(null);
      if (!moved && !additive && selectedIdsRef.current.size > 0) {
        onChangeSelectedIds(new Set());
      }
    }

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  const hasCustomShelves = scan.customShelves.length > 0;
  const customIds = new Set(scan.customShelves.map((s) => s.id));

  // Build shelves clearly!
  const allBuckets: ShelfBucket[] = [];

  if (groupMode === 'topic') {
    for (const cs of scan.customShelves as CustomShelf[]) {
      const bucketItems = items.filter((i) => i.shelfId === cs.id);
      allBuckets.push({
        id: cs.id,
        name: cs.name,
        accent: cs.accent,
        isCustom: true,
        items: bucketItems,
        totalSize: bucketItems.reduce((a, b) => a + b.size, 0),
      });
    }

    for (const topic of TOPIC_ORDER) {
      const bucketItems = items.filter(
        (i) => !customIds.has(i.shelfId) && (i.shelfId === topic || i.smartTopic === topic)
      );
      if (bucketItems.length === 0) continue;
      const meta = SMART_TOPIC_META[topic];
      allBuckets.push({
        id: topic,
        name: meta.label,
        desc: meta.desc,
        accent: meta.color,
        isCustom: false,
        items: bucketItems,
        totalSize: bucketItems.reduce((a, b) => a + b.size, 0),
      });
    }
  } else {
    for (const cat of FORMAT_ORDER) {
      const bucketItems = items.filter((i) => i.category === cat);
      if (bucketItems.length === 0) continue;
      const meta = FILE_CATEGORY_META[cat];
      allBuckets.push({
        id: cat,
        name: meta.label,
        accent: meta.color,
        isCustom: false,
        items: bucketItems,
        totalSize: bucketItems.reduce((a, b) => a + b.size, 0),
      });
    }
  }

  const buckets =
    activeTopicFilter === 'all'
      ? allBuckets
      : allBuckets.filter((b) => b.id === activeTopicFilter);

  return (
    <div
      ref={containerRef}
      onMouseDown={handleContainerMouseDown}
      onContextMenu={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-file-item-id]')) return;
        e.preventDefault();
        onContextMenuBlank(e.clientX, e.clientY);
      }}
      className={`min-h-full p-6 max-w-[1640px] mx-auto space-y-5 ${marquee ? 'select-none' : ''}`}
    >
      {marquee && (
        <div
          style={{
            left: Math.min(marquee.x1, marquee.x2),
            top: Math.min(marquee.y1, marquee.y2),
            width: Math.abs(marquee.x2 - marquee.x1),
            height: Math.abs(marquee.y2 - marquee.y1),
          }}
          className="fixed pointer-events-none z-40 rounded-sm border border-blue-500 bg-blue-500/18"
        />
      )}

      {/* Non-Destructive Virtual Mode Guarantee Banner */}
      <div className="px-4 py-2.5 rounded-2xl bg-emerald-500/[0.08] border border-emerald-500/25 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12.5px] font-semibold text-emerald-800 dark:text-emerald-300">
          <ShieldCheck size={17} weight="duotone" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>零改动虚拟整理模式：分组与拖拽仅在软件视图生效，不会移动桌面任何真实文件或打乱 Windows 原有布局</span>
        </div>
        <span className="text-[11.5px] text-emerald-700/80 dark:text-emerald-300/80">
          按住空白处可框选多选 · 拖入任意盒子即归组 · Ctrl+C/X/V 直接操作文件
        </span>
      </div>

      {/* Compact Classification Control Bar */}
      <div className="surface-card rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-5">
            <MetricPill
              label="当前目录"
              value={String(scan.stats.totalItems)}
              sub={`${scan.stats.totalFolders} 文件夹 · ${scan.stats.totalFiles} 文件`}
            />
            <div className="w-px h-7 bg-[var(--border-subtle)] hidden sm:block" />
            <MetricPill
              label="智能主题数"
              value={String(allBuckets.length)}
              sub="文件夹与文件按业务主题自动聚合"
            />
            <div className="w-px h-7 bg-[var(--border-subtle)] hidden sm:block" />
            <MetricPill label="可见体积" value={formatBytes(scan.stats.totalSize)} sub="点击文件夹可直接进入" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Group Mode Toggle */}
            <div className="flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-[var(--border-subtle)]">
              <button
                onClick={() => {
                  setGroupMode('topic');
                  setActiveTopicFilter('all');
                }}
                className={`px-3 py-1 rounded-lg text-[12px] font-semibold cursor-pointer transition-colors ${
                  groupMode === 'topic'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                按智能主题
              </button>
              <button
                onClick={() => {
                  setGroupMode('format');
                  setActiveTopicFilter('all');
                }}
                className={`px-3 py-1 rounded-lg text-[12px] font-semibold cursor-pointer transition-colors ${
                  groupMode === 'format'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                按文件格式
              </button>
            </div>

            {hasCustomShelves && (
              <button
                onClick={onResetShelves}
                title="清除自定义/AI分组，恢复默认主题识别"
                className="px-2.5 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center gap-1 cursor-pointer"
              >
                <ArrowCounterClockwise size={13} />
                <span>恢复默认</span>
              </button>
            )}

            <button
              disabled={isClassifying}
              onClick={onSmartClassify}
              className="px-3 py-1.5 rounded-xl bg-blue-600/10 hover:bg-blue-600/18 text-blue-700 dark:text-blue-300 border border-blue-600/20 text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkle size={14} weight="duotone" />
              <span>{isClassifying ? '智能归类中...' : '一键智能重分类'}</span>
            </button>
          </div>
        </div>

        {/* Interactive Topic Filter Pills */}
        {allBuckets.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
            <button
              onClick={() => setActiveTopicFilter('all')}
              className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-all cursor-pointer ${
                activeTopicFilter === 'all'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                  : 'bg-[var(--bg-surface-muted)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              全部分组 ({items.length})
            </button>
            {allBuckets.map((b) => {
              const active = activeTopicFilter === b.id;
              return (
                <button
                  key={b.id}
                  onClick={() => setActiveTopicFilter(active ? 'all' : b.id)}
                  className={`px-3 py-1 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 border transition-all cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-transparent'
                      : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: b.accent }} />
                  <span>{b.name}</span>
                  <span className={`font-mono text-[11px] ${active ? 'opacity-75' : 'text-[var(--ink-muted)]'}`}>
                    {b.items.length}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Empty State */}
      {buckets.length === 0 ? (
        <div className="surface-card rounded-2xl p-14 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
            <FolderSimplePlus size={28} weight="duotone" />
          </div>
          <div className="text-[16px] font-bold text-[var(--ink-primary)]">当前文件夹为空</div>
          <p className="text-[13px] text-[var(--ink-muted)] max-w-md mx-auto">
            可点击顶部「新建文档」直接在此处创建并编辑文件，或使用上方搜索框检索其他目录。
          </p>
        </div>
      ) : (
        /* Clear Semantic Topic Shelves */
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5 items-start">
          {buckets.map((shelf) => {
            const isCollapsed = Boolean(collapsed[shelf.id]);
            const isDragTarget = dragOverShelf === shelf.id;

            return (
              <section
                key={shelf.id}
                onDragOver={(e) => {
                  if (groupMode !== 'topic') return;
                  e.preventDefault();
                  if (dragOverShelf !== shelf.id) setDragOverShelf(shelf.id);
                }}
                onDragLeave={() => {
                  if (dragOverShelf === shelf.id) setDragOverShelf(null);
                }}
                onDrop={(e) => {
                  if (groupMode !== 'topic') return;
                  e.preventDefault();
                  setDragOverShelf(null);
                  const multiRaw = e.dataTransfer.getData('application/x-deskcraft-names');
                  if (multiRaw) {
                    try {
                      const names = JSON.parse(multiRaw) as string[];
                      for (const n of names) onAssignShelf(n, shelf.id);
                      setDraggingFile(null);
                      return;
                    } catch {
                      // fallback
                    }
                  }
                  const fileName = e.dataTransfer.getData('text/deskcraft-file');
                  if (fileName) onAssignShelf(fileName, shelf.id);
                  setDraggingFile(null);
                }}
                className={`surface-card rounded-2xl overflow-hidden transition-colors ${
                  isDragTarget
                    ? 'ring-2 ring-blue-500 ring-offset-2 ring-offset-[var(--bg-canvas)]'
                    : ''
                }`}
              >
                {/* Shelf Header */}
                <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[var(--bg-surface-muted)]/60">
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
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[14px] font-bold text-[var(--ink-primary)] truncate">
                          {shelf.name}
                        </span>
                        <span className="font-mono text-[11px] px-1.5 py-0 rounded-md bg-slate-200/75 dark:bg-white/10 text-[var(--ink-secondary)]">
                          {shelf.items.length}
                        </span>
                      </div>
                      {shelf.desc && (
                        <div className="text-[11px] text-[var(--ink-muted)] truncate">
                          {shelf.desc}
                        </div>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[11px] font-mono text-[var(--ink-muted)] mr-1">
                      {formatBytes(shelf.totalSize)}
                    </span>
                    {shelf.isCustom && (
                      <button
                        onClick={() => onDeleteShelf(shelf.id)}
                        title="删除自定义分组（不删除真实文件）"
                        className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash size={13} />
                      </button>
                    )}
                    <button
                      onClick={() =>
                        setCollapsed((prev) => ({ ...prev, [shelf.id]: !prev[shelf.id] }))
                      }
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
                    >
                      {isCollapsed ? <CaretRight size={14} /> : <CaretDown size={14} />}
                    </button>
                  </div>
                </div>

                {/* Shelf Body */}
                {!isCollapsed && (
                  <div className="p-2.5 max-h-[410px] overflow-y-auto space-y-1">
                    {shelf.items.length === 0 ? (
                      <div className="py-8 px-4 text-center rounded-xl border border-dashed border-[var(--border-strong)] text-[12px] text-[var(--ink-muted)]">
                        拖拽任意文件夹或文件到此分组中
                      </div>
                    ) : (
                      shelf.items.map((item) => {
                        const selected = selectedIds.has(item.id);
                        const isCut = cutPathSet.has(item.path.toLowerCase());
                        const isDragging = draggingFile === item.name;
                        const canViewInline = canPreviewInBrowser(item);
                        const canEditInline = canEditInBrowser(item);

                        return (
                          <div
                            key={item.id}
                            data-file-item-id={item.id}
                            draggable={groupMode === 'topic'}
                            onDragStart={(e) => {
                              const dragSet = selectedIds.has(item.id)
                                ? items.filter((x) => selectedIds.has(x.id))
                                : [item];
                              e.dataTransfer.setData('text/deskcraft-file', item.name);
                              e.dataTransfer.setData(
                                'application/x-deskcraft-names',
                                JSON.stringify(dragSet.map((x) => x.name))
                              );
                              e.dataTransfer.effectAllowed = 'move';
                              setDraggingFile(item.name);
                            }}
                            onDragEnd={() => {
                              setDraggingFile(null);
                              setDragOverShelf(null);
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (e.ctrlKey || e.metaKey) {
                                const next = new Set(selectedIds);
                                if (next.has(item.id)) next.delete(item.id);
                                else next.add(item.id);
                                onChangeSelectedIds(next);
                                return;
                              }
                              onChangeSelectedIds(new Set([item.id]));
                              if (!item.isDirectory) {
                                onSelectItem(item);
                              }
                            }}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              if (item.isDirectory) onEnterFolder(item);
                              else if (canEditInline) onOpenWorkbench(item, 'edit');
                              else if (canViewInline) onOpenWorkbench(item, 'preview');
                              else onOpenExternal(item);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (!selectedIds.has(item.id)) {
                                onChangeSelectedIds(new Set([item.id]));
                              }
                              onContextMenuItem(item, e.clientX, e.clientY);
                            }}
                            className={`group perf-row flex items-center gap-2.5 px-2.5 py-2 rounded-xl border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-blue-600/[0.1] border-blue-500/50'
                                : 'bg-transparent border-transparent hover:bg-slate-100/80 dark:hover:bg-white/[0.05] hover:border-[var(--border-subtle)]'
                            } ${isDragging || isCut ? 'opacity-45' : ''}`}
                          >
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                const next = new Set(selectedIds);
                                if (next.has(item.id)) next.delete(item.id);
                                else next.add(item.id);
                                onChangeSelectedIds(next);
                              }}
                              title="多选勾选"
                              className={`w-4 h-4 rounded border shrink-0 flex items-center justify-center cursor-pointer transition-opacity ${
                                selected
                                  ? 'bg-blue-600 border-blue-600 text-white opacity-100'
                                  : 'border-[var(--border-strong)] bg-[var(--bg-surface)] opacity-0 group-hover:opacity-100'
                              }`}
                            >
                              {selected && <Check size={10} weight="bold" />}
                            </button>

                            <DotsSixVertical
                              size={12}
                              className="shrink-0 text-[var(--ink-muted)] opacity-0 group-hover:opacity-55 transition-opacity cursor-grab"
                            />

                            {item.canPreviewImage ? (
                              <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 border border-[var(--border-subtle)] bg-slate-100 dark:bg-white/5">
                                <img
                                  src={api.getFileImageUrl(item.path, item.remoteHostId)}
                                  alt={item.name}
                                  loading="lazy"
                                  decoding="async"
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

                            {/* Name & Content Hint */}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                  {item.name}
                                </span>
                                {item.isDirectory && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0 rounded bg-amber-500/12 text-amber-700 dark:text-amber-300 shrink-0">
                                    文件夹
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)] mt-0.5 truncate">
                                <span className="font-mono">
                                  {item.isDirectory
                                    ? item.summaryHint || `${item.childCount} 项`
                                    : formatBytes(item.size)}
                                </span>
                                <span>·</span>
                                <span>{formatRelativeTime(item.mtimeMs)}</span>
                              </div>
                            </div>

                            {/* Direct Action Pill */}
                            <div className="flex items-center gap-1 shrink-0">
                              {item.isDirectory ? (
                                <span className="opacity-65 group-hover:opacity-100 px-2 py-1 rounded-lg bg-slate-200/70 dark:bg-white/10 group-hover:bg-blue-600 group-hover:text-white text-[11px] font-semibold inline-flex items-center gap-0.5 transition-colors">
                                  <span>进入</span>
                                  <CaretRight size={11} weight="bold" />
                                </span>
                              ) : canViewInline ? (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenWorkbench(item, canEditInline ? 'edit' : 'preview');
                                  }}
                                  title={canEditInline ? '在线编辑文件内容' : '在线预览'}
                                  className="opacity-0 group-hover:opacity-100 px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-all cursor-pointer"
                                >
                                  {canEditInline ? (
                                    <PencilSimple size={11} weight="bold" />
                                  ) : (
                                    <Eye size={11} weight="bold" />
                                  )}
                                  <span>{canEditInline ? '编辑' : '预览'}</span>
                                </button>
                              ) : null}

                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onRevealItem(item);
                                }}
                                title="在资源管理器中定位"
                                className="opacity-0 group-hover:opacity-100 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-black/6 dark:hover:bg-white/10 transition-all cursor-pointer"
                              >
                                <FolderOpen size={13} />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </section>
            );
          })}

          {/* Create Custom Shelf Card */}
          {groupMode === 'topic' && activeTopicFilter === 'all' && (
            <button
              onClick={onCreateShelf}
              className="min-h-[146px] rounded-2xl border-2 border-dashed border-[var(--border-strong)] hover:border-blue-500/60 hover:bg-blue-500/[0.03] transition-all p-6 flex flex-col items-center justify-center gap-2 text-[var(--ink-muted)] hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer group"
            >
              <div className="w-10 h-10 rounded-xl bg-slate-200/70 dark:bg-white/8 group-hover:bg-blue-500/12 flex items-center justify-center transition-colors">
                <FolderSimplePlus size={20} weight="duotone" />
              </div>
              <span className="text-[13.5px] font-semibold">新建自定义主题盒</span>
              <span className="text-[11.5px] opacity-80">支持将任意文件夹与文件拖拽归组</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
});

function MetricPill({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
        {label}
      </div>
      <div className="flex items-baseline gap-2 mt-0.5">
        <span className="text-[19px] font-bold font-mono tracking-tight text-[var(--ink-primary)]">
          {value}
        </span>
        <span className="text-[11.5px] text-[var(--ink-muted)]">{sub}</span>
      </div>
    </div>
  );
}
