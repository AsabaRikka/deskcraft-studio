import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowSquareOut,
  FolderOpen,
  Clock,
  PencilSimple,
  Eye,
  CaretRight,
  Check,
  SquaresFour,
  GridFour,
  DotsNine,
  ListBullets,
} from '@phosphor-icons/react';
import type { FileClipboardState, FileItem, GridLayoutMode, SmartTopic } from '../types';
import { SMART_TOPIC_META, formatBytes, formatDateShort } from '../utils/format';
import { canEditInBrowser, canPreviewInBrowser } from '../utils/fileCapabilities';
import { api } from '../api/client';
import { FileTypeIcon } from './FileTypeIcon';

interface Props {
  items: FileItem[];
  layoutMode: GridLayoutMode;
  onChangeLayoutMode: (mode: GridLayoutMode) => void;
  selectedIds: Set<string>;
  onChangeSelectedIds: (next: Set<string>) => void;
  clipboard: FileClipboardState | null;
  onSelectItem: (item: FileItem) => void;
  onEnterFolder: (item: FileItem) => void;
  onOpenWorkbench: (item: FileItem, mode?: 'preview' | 'edit') => void;
  onContextMenuItem: (item: FileItem, x: number, y: number) => void;
  onContextMenuBlank: (x: number, y: number) => void;
  onMoveItemsToDir: (fromPaths: string[], toDir: string, folderName: string) => void;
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

const LAYOUT_OPTIONS: { id: GridLayoutMode; label: string; Icon: typeof GridFour }[] = [
  { id: 'large', label: '大图标', Icon: SquaresFour },
  { id: 'medium', label: '中图标', Icon: GridFour },
  { id: 'compact', label: '小图标', Icon: DotsNine },
  { id: 'list', label: '详细列表', Icon: ListBullets },
];

const PAGE_SIZE = 80;

interface MarqueeRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const FileGridView = memo(function FileGridView({
  items,
  layoutMode,
  onChangeLayoutMode,
  selectedIds,
  onChangeSelectedIds,
  clipboard,
  onSelectItem,
  onEnterFolder,
  onOpenWorkbench,
  onContextMenuItem,
  onContextMenuBlank,
  onMoveItemsToDir,
  onOpenExternal,
  onRevealItem,
}: Props) {
  const [filter, setFilter] = useState<'all' | SmartTopic | 'stale'>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [dropFolderId, setDropFolderId] = useState<string | null>(null);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const lastClickedIdxRef = useRef<number>(-1);
  const suppressNextClickRef = useRef(false);
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;

  const cutPathSet = useMemo(() => {
    if (!clipboard || clipboard.mode !== 'cut') return new Set<string>();
    return new Set(clipboard.items.map((x) => x.path.toLowerCase()));
  }, [clipboard]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: items.length, stale: 0 };
    for (const item of items) {
      if (!item.isDirectory && item.isStale) map.stale += 1;
      map[item.smartTopic] = (map[item.smartTopic] || 0) + 1;
    }
    return map;
  }, [items]);

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        if (filter === 'all') return true;
        if (filter === 'stale') return !item.isDirectory && item.isStale;
        return item.smartTopic === filter;
      }),
    [items, filter]
  );

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    lastClickedIdxRef.current = -1;
  }, [items, filter]);

  useEffect(() => {
    if (visibleCount >= filtered.length) return;
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(filtered.length, prev + PAGE_SIZE));
        }
      },
      { rootMargin: '360px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visibleCount, filtered.length]);

  const visibleItems = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);

  // Windows-style Rubber-Band Marquee Drag Multi-Selection!
  const handleContainerMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Ignore drags starting on file items, buttons, inputs, or interactive controls
      if (
        target.closest('[data-file-item-id]') ||
        target.closest('button') ||
        target.closest('input') ||
        target.closest('a')
      ) {
        return;
      }

      const startX = e.clientX;
      const startY = e.clientY;
      const additive = e.ctrlKey || e.metaKey;
      const baseSelection = additive ? new Set(selectedIdsRef.current) : new Set<string>();
      let moved = false;

      function onMouseMove(ev: MouseEvent) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        moved = true;

        const rect: MarqueeRect = { x1: startX, y1: startY, x2: ev.clientX, y2: ev.clientY };
        setMarquee(rect);

        const left = Math.min(rect.x1, rect.x2);
        const right = Math.max(rect.x1, rect.x2);
        const top = Math.min(rect.y1, rect.y2);
        const bottom = Math.max(rect.y1, rect.y2);

        const root = containerRef.current;
        if (!root) return;
        const next = new Set(baseSelection);
        const nodes = root.querySelectorAll<HTMLElement>('[data-file-item-id]');
        nodes.forEach((node) => {
          const r = node.getBoundingClientRect();
          const hit = !(r.right < left || r.left > right || r.bottom < top || r.top > bottom);
          const id = node.dataset.fileItemId;
          if (hit && id) next.add(id);
        });
        onChangeSelectedIds(next);
      }

      function onMouseUp() {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        setMarquee(null);
        if (moved) {
          suppressNextClickRef.current = true;
          window.setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 50);
        } else if (!additive && selectedIdsRef.current.size > 0) {
          onChangeSelectedIds(new Set());
        }
      }

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [onChangeSelectedIds]
  );

  function handleItemClick(e: React.MouseEvent, item: FileItem, idx: number) {
    e.stopPropagation();
    if (suppressNextClickRef.current) return;

    // Ctrl/Meta toggle multi-select (no preview popup!)
    if (e.ctrlKey || e.metaKey) {
      const next = new Set(selectedIds);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      onChangeSelectedIds(next);
      lastClickedIdxRef.current = idx;
      return;
    }

    // Shift range select (just like Windows Explorer!)
    if (e.shiftKey && lastClickedIdxRef.current >= 0) {
      const lo = Math.min(lastClickedIdxRef.current, idx);
      const hi = Math.max(lastClickedIdxRef.current, idx);
      const next = new Set(selectedIds);
      for (let i = lo; i <= hi; i += 1) {
        if (visibleItems[i]) next.add(visibleItems[i].id);
      }
      onChangeSelectedIds(next);
      return;
    }

    lastClickedIdxRef.current = idx;
    onChangeSelectedIds(new Set([item.id]));

    // Native desktop feel: single-click folder selects it (double-click enters), single-click file previews!
    if (!item.isDirectory) {
      onSelectItem(item);
    }
  }

  function handleToggleCheckbox(e: React.MouseEvent, item: FileItem, idx: number) {
    e.stopPropagation();
    const next = new Set(selectedIds);
    if (next.has(item.id)) next.delete(item.id);
    else next.add(item.id);
    onChangeSelectedIds(next);
    lastClickedIdxRef.current = idx;
  }

  function handleItemDoubleClick(e: React.MouseEvent, item: FileItem) {
    e.stopPropagation();
    const canViewInline = canPreviewInBrowser(item);
    const canEditInline = canEditInBrowser(item);
    if (item.isDirectory) onEnterFolder(item);
    else if (canEditInline) onOpenWorkbench(item, 'edit');
    else if (canViewInline) onOpenWorkbench(item, 'preview');
    else onOpenExternal(item);
  }

  function handleItemDragStart(e: React.DragEvent, item: FileItem) {
    const dragItems = selectedIds.has(item.id)
      ? items.filter((x) => selectedIds.has(x.id))
      : [item];
    e.dataTransfer.setData(
      'application/x-deskcraft-paths',
      JSON.stringify(dragItems.map((x) => x.path))
    );
    e.dataTransfer.setData('text/plain', item.name);
    e.dataTransfer.effectAllowed = 'move';
  }

  function handleFolderDrop(e: React.DragEvent, folder: FileItem) {
    e.preventDefault();
    e.stopPropagation();
    setDropFolderId(null);
    const raw = e.dataTransfer.getData('application/x-deskcraft-paths');
    if (!raw) return;
    try {
      const paths = (JSON.parse(raw) as string[]).filter((p) => p !== folder.path);
      if (paths.length > 0) {
        onMoveItemsToDir(paths, folder.path, folder.name);
      }
    } catch {
      // ignore
    }
  }

  const gridClass =
    layoutMode === 'large'
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5'
      : layoutMode === 'compact'
        ? 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-9 gap-2.5'
        : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3.5';

  const marqueeStyle = marquee
    ? {
        left: Math.min(marquee.x1, marquee.x2),
        top: Math.min(marquee.y1, marquee.y2),
        width: Math.abs(marquee.x2 - marquee.x1),
        height: Math.abs(marquee.y2 - marquee.y1),
      }
    : null;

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
      className={`min-h-full p-6 max-w-[1680px] mx-auto space-y-4 ${marquee ? 'select-none' : ''}`}
    >
      {/* Marquee Selection Box Overlay */}
      {marqueeStyle && (
        <div
          style={marqueeStyle}
          className="fixed pointer-events-none z-40 rounded-sm border border-blue-500 bg-blue-500/18 shadow-xs"
        />
      )}

      {/* Top Filter Strip + Explorer Layout Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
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
                className={`px-3 py-1.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-transparent'
                    : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {key !== 'all' && (
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: dotColor }} />
                )}
                <span>{label}</span>
                <span className={`font-mono text-[11px] ${active ? 'opacity-75' : 'text-[var(--ink-muted)]'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Native Explorer Browse View Switcher */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden lg:inline text-[11.5px] text-[var(--ink-muted)]">
            按住空白处拖拽可框选多选 · Ctrl+C/X/V 复制粘贴
          </span>
          <div className="flex items-center p-0.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
            {LAYOUT_OPTIONS.map(({ id, label, Icon }) => {
              const active = layoutMode === id;
              return (
                <button
                  key={id}
                  onClick={() => onChangeLayoutMode(id)}
                  title={label}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon size={14} weight={active ? 'fill' : 'regular'} />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* LIST VIEW (Detailed Windows Explorer Table) */}
      {layoutMode === 'list' ? (
        <div className="surface-card rounded-2xl overflow-hidden border border-[var(--border-subtle)]">
          <div className="grid grid-cols-[32px_minmax(220px,1fr)_140px_100px_120px_92px] items-center gap-2 px-4 py-2.5 text-[11.5px] font-semibold text-[var(--ink-muted)] bg-[var(--bg-surface-muted)]/70 border-b border-[var(--border-subtle)]">
            <button
              onClick={() => {
                if (selectedIds.size === filtered.length && filtered.length > 0) {
                  onChangeSelectedIds(new Set());
                } else {
                  onChangeSelectedIds(new Set(filtered.map((x) => x.id)));
                }
              }}
              title="全选 / 取消全选 (Ctrl+A)"
              className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer ${
                selectedIds.size > 0 && selectedIds.size === filtered.length
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
              }`}
            >
              {selectedIds.size > 0 && selectedIds.size === filtered.length && <Check size={10} weight="bold" />}
            </button>
            <span>名称</span>
            <span>智能分类</span>
            <span className="text-right">大小</span>
            <span className="text-right">修改日期</span>
            <span className="text-right">操作</span>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {visibleItems.map((item, idx) => {
              const selected = selectedIds.has(item.id);
              const isCut = cutPathSet.has(item.path.toLowerCase());
              const isDropTarget = dropFolderId === item.id;
              const topicMeta = SMART_TOPIC_META[item.smartTopic] || SMART_TOPIC_META.general;
              const canViewInline = canPreviewInBrowser(item);
              const canEditInline = canEditInBrowser(item);

              return (
                <div
                  key={item.id}
                  data-file-item-id={item.id}
                  draggable
                  onDragStart={(e) => handleItemDragStart(e, item)}
                  onDragOver={(e) => {
                    if (!item.isDirectory) return;
                    e.preventDefault();
                    setDropFolderId(item.id);
                  }}
                  onDragLeave={() => {
                    if (dropFolderId === item.id) setDropFolderId(null);
                  }}
                  onDrop={(e) => item.isDirectory && handleFolderDrop(e, item)}
                  onClick={(e) => handleItemClick(e, item, idx)}
                  onDoubleClick={(e) => handleItemDoubleClick(e, item)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!selectedIds.has(item.id)) {
                      onChangeSelectedIds(new Set([item.id]));
                    }
                    onContextMenuItem(item, e.clientX, e.clientY);
                  }}
                  className={`group perf-row grid grid-cols-[32px_minmax(220px,1fr)_140px_100px_120px_92px] items-center gap-2 px-4 py-2.5 text-[13px] cursor-pointer transition-colors ${
                    isDropTarget
                      ? 'bg-blue-600/15 ring-2 ring-inset ring-blue-500'
                      : selected
                        ? 'bg-blue-600/10'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                  } ${isCut ? 'opacity-50' : ''}`}
                >
                  <button
                    onClick={(e) => handleToggleCheckbox(e, item, idx)}
                    className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-colors ${
                      selected
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-[var(--border-strong)] bg-[var(--bg-surface)] opacity-40 group-hover:opacity-100'
                    }`}
                  >
                    {selected && <Check size={10} weight="bold" />}
                  </button>

                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.canPreviewImage ? (
                      <img
                        src={api.getFileImageUrl(item.path, item.remoteHostId)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="w-7 h-7 rounded-md object-cover border border-[var(--border-subtle)] shrink-0"
                      />
                    ) : (
                      <div className="w-7 h-7 rounded-lg bg-[var(--bg-surface-muted)] flex items-center justify-center shrink-0">
                        <FileTypeIcon category={item.category} ext={item.ext} size={17} />
                      </div>
                    )}
                    <span className="font-medium text-[var(--ink-primary)] truncate" title={item.name}>
                      {item.name}
                    </span>
                    {item.isDirectory && item.summaryHint && (
                      <span className="hidden xl:inline text-[11px] text-[var(--ink-muted)] truncate">
                        · {item.summaryHint}
                      </span>
                    )}
                  </div>

                  <span className="text-[11.5px] font-medium truncate" style={{ color: topicMeta.color }}>
                    {topicMeta.label}
                  </span>

                  <span className="text-right font-mono text-[12px] text-[var(--ink-secondary)]">
                    {item.isDirectory ? `${item.childCount} 项` : formatBytes(item.size)}
                  </span>

                  <span className="text-right font-mono text-[11.5px] text-[var(--ink-muted)]">
                    {formatDateShort(item.mtimeMs)}
                  </span>

                  <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    {item.isDirectory ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onEnterFolder(item);
                        }}
                        title="进入文件夹"
                        className="px-2 py-1 rounded-md bg-blue-600 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        进入
                      </button>
                    ) : canViewInline ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenWorkbench(item, canEditInline ? 'edit' : 'preview');
                        }}
                        title={canEditInline ? '在线编辑' : '在线预览'}
                        className="w-7 h-7 rounded-lg bg-blue-600/12 text-blue-600 hover:bg-blue-600 hover:text-white flex items-center justify-center cursor-pointer"
                      >
                        {canEditInline ? <PencilSimple size={13} /> : <Eye size={13} />}
                      </button>
                    ) : null}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onRevealItem(item);
                      }}
                      title="在资源管理器中定位"
                      className="w-7 h-7 rounded-lg hover:bg-black/6 dark:hover:bg-white/10 text-[var(--ink-secondary)] flex items-center justify-center cursor-pointer"
                    >
                      <FolderOpen size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* GRID VIEWS (Large / Medium / Compact Desktop Icons) */
        <div className={gridClass}>
          {visibleItems.map((item, idx) => {
            const selected = selectedIds.has(item.id);
            const isCut = cutPathSet.has(item.path.toLowerCase());
            const isDropTarget = dropFolderId === item.id;
            const topicMeta = SMART_TOPIC_META[item.smartTopic] || SMART_TOPIC_META.general;
            const canViewInline = canPreviewInBrowser(item);
            const canEditInline = canEditInBrowser(item);

            if (layoutMode === 'compact') {
              return (
                <div
                  key={item.id}
                  data-file-item-id={item.id}
                  draggable
                  onDragStart={(e) => handleItemDragStart(e, item)}
                  onDragOver={(e) => {
                    if (!item.isDirectory) return;
                    e.preventDefault();
                    setDropFolderId(item.id);
                  }}
                  onDragLeave={() => {
                    if (dropFolderId === item.id) setDropFolderId(null);
                  }}
                  onDrop={(e) => item.isDirectory && handleFolderDrop(e, item)}
                  onClick={(e) => handleItemClick(e, item, idx)}
                  onDoubleClick={(e) => handleItemDoubleClick(e, item)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!selectedIds.has(item.id)) {
                      onChangeSelectedIds(new Set([item.id]));
                    }
                    onContextMenuItem(item, e.clientX, e.clientY);
                  }}
                  className={`group perf-card relative rounded-xl p-2.5 flex flex-col items-center text-center gap-1.5 cursor-pointer border transition-colors ${
                    isDropTarget
                      ? 'bg-blue-600/15 border-blue-500 ring-2 ring-blue-500'
                      : selected
                        ? 'bg-blue-600/10 border-blue-500 ring-1 ring-blue-500/40'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-muted)]/50'
                  } ${isCut ? 'opacity-50 border-dashed' : ''}`}
                >
                  {/* Multi-select Checkbox */}
                  <button
                    onClick={(e) => handleToggleCheckbox(e, item, idx)}
                    className={`absolute top-1.5 left-1.5 w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-opacity ${
                      selected
                        ? 'bg-blue-600 border-blue-600 text-white opacity-100'
                        : 'bg-[var(--bg-surface)]/90 border-[var(--border-strong)] opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {selected && <Check size={10} weight="bold" />}
                  </button>

                  {item.canPreviewImage ? (
                    <img
                      src={api.getFileImageUrl(item.path, item.remoteHostId)}
                      alt={item.name}
                      loading="lazy"
                      decoding="async"
                      className="w-14 h-14 rounded-xl object-cover border border-[var(--border-subtle)]"
                    />
                  ) : (
                    <div
                      className="w-14 h-14 rounded-xl flex items-center justify-center border border-[var(--border-subtle)]"
                      style={{ backgroundColor: topicMeta.bgSoft }}
                    >
                      <FileTypeIcon category={item.category} ext={item.ext} size={28} />
                    </div>
                  )}

                  <div
                    className="w-full text-[11.5px] font-medium leading-tight text-[var(--ink-primary)] line-clamp-2 break-all"
                    title={item.name}
                  >
                    {item.name}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                data-file-item-id={item.id}
                draggable
                onDragStart={(e) => handleItemDragStart(e, item)}
                onDragOver={(e) => {
                  if (!item.isDirectory) return;
                  e.preventDefault();
                  setDropFolderId(item.id);
                }}
                onDragLeave={() => {
                  if (dropFolderId === item.id) setDropFolderId(null);
                }}
                onDrop={(e) => item.isDirectory && handleFolderDrop(e, item)}
                onClick={(e) => handleItemClick(e, item, idx)}
                onDoubleClick={(e) => handleItemDoubleClick(e, item)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!selectedIds.has(item.id)) {
                    onChangeSelectedIds(new Set([item.id]));
                  }
                  onContextMenuItem(item, e.clientX, e.clientY);
                }}
                className={`group perf-card surface-card rounded-2xl overflow-hidden flex flex-col cursor-pointer transition-transform duration-150 hover:-translate-y-0.5 ${
                  isDropTarget
                    ? 'ring-2 ring-blue-500 border-blue-500 bg-blue-500/[0.06]'
                    : selected
                      ? 'ring-2 ring-blue-600 border-blue-600/50 bg-blue-500/[0.03]'
                      : 'hover:border-[var(--border-strong)]'
                } ${isCut ? 'opacity-50 border-dashed' : ''}`}
              >
                {/* Visual Preview Top */}
                <div
                  className={`relative w-full overflow-hidden bg-[var(--bg-surface-muted)] flex items-center justify-center border-b border-[var(--border-subtle)] ${
                    layoutMode === 'large' ? 'aspect-[16/10]' : 'aspect-[16/10]'
                  }`}
                >
                  {item.canPreviewImage ? (
                    <img
                      src={api.getFileImageUrl(item.path, item.remoteHostId)}
                      alt={item.name}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover pointer-events-none"
                    />
                  ) : (
                    <div
                      className="w-full h-full flex flex-col items-center justify-center gap-2 relative"
                      style={{
                        background: `radial-gradient(circle at 50% 35%, ${topicMeta.bgSoft}, transparent 75%)`,
                      }}
                    >
                      <div
                        className={`${
                          layoutMode === 'large' ? 'w-14 h-14' : 'w-12 h-12'
                        } rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center`}
                      >
                        <FileTypeIcon
                          category={item.category}
                          ext={item.ext}
                          size={layoutMode === 'large' ? 30 : 25}
                        />
                      </div>
                      <span className="font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-[var(--bg-surface)]/90 border border-[var(--border-subtle)] text-[var(--ink-secondary)] max-w-[90%] truncate">
                        {item.isDirectory
                          ? item.summaryHint || `${item.childCount} 项`
                          : item.ext.replace('.', '').toUpperCase() || 'FILE'}
                      </span>
                    </div>
                  )}

                  {/* Top-left Multi-Select Checkbox */}
                  <button
                    onClick={(e) => handleToggleCheckbox(e, item, idx)}
                    title={selected ? '取消选中' : '多选勾选'}
                    className={`absolute top-2 left-2 w-5 h-5 rounded-md border flex items-center justify-center cursor-pointer transition-all z-10 ${
                      selected
                        ? 'bg-blue-600 border-blue-600 text-white opacity-100 shadow-xs'
                        : 'bg-[var(--bg-surface)]/90 border-[var(--border-strong)] opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {selected && <Check size={12} weight="bold" />}
                  </button>

                  {item.isStale && !item.isDirectory && !selected && (
                    <span className="group-hover:opacity-0 absolute top-2 left-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/90 text-white text-[10px] font-semibold transition-opacity">
                      <Clock size={10} weight="bold" />
                      <span>30d+</span>
                    </span>
                  )}

                  {/* Drop Target Banner */}
                  {isDropTarget && (
                    <div className="absolute inset-0 bg-blue-600/20 backdrop-blur-[1px] flex items-center justify-center">
                      <span className="px-3 py-1 rounded-full bg-blue-600 text-white text-[12px] font-bold shadow">
                        松手移入「{item.name}」
                      </span>
                    </div>
                  )}

                  {/* Hover Quick Buttons */}
                  <div className="opacity-0 group-hover:opacity-100 absolute top-2 right-2 flex items-center gap-1 transition-opacity duration-100">
                    {item.isDirectory ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onEnterFolder(item);
                        }}
                        title="进入文件夹"
                        className="px-2 h-7 rounded-lg bg-blue-600 text-white text-[11px] font-semibold flex items-center gap-0.5 cursor-pointer"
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
                        className="px-2 h-7 rounded-lg bg-blue-600 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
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
                        className="w-7 h-7 rounded-lg bg-slate-900/80 text-white hover:bg-blue-600 flex items-center justify-center cursor-pointer"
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
                      className="w-7 h-7 rounded-lg bg-slate-900/80 text-white hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                    >
                      <FolderOpen size={13} />
                    </button>
                  </div>
                </div>

                {/* Card Body */}
                <div className={layoutMode === 'large' ? 'p-3.5 flex-1 flex flex-col justify-between gap-2' : 'p-3 flex-1 flex flex-col justify-between gap-1.5'}>
                  <div
                    className={`${
                      layoutMode === 'large' ? 'text-[13.5px]' : 'text-[12.5px]'
                    } font-semibold text-[var(--ink-primary)] truncate`}
                    title={item.name}
                  >
                    {item.name}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                    <span
                      className="font-medium truncate max-w-[115px]"
                      style={{ color: topicMeta.color }}
                    >
                      {topicMeta.label}
                    </span>
                    <span className="font-mono shrink-0">
                      {item.isDirectory ? `${item.childCount}项` : formatBytes(item.size)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Progressive Scroll Sentinel */}
      {visibleCount < filtered.length && (
        <div ref={sentinelRef} className="py-4 text-center">
          <button
            onClick={() => setVisibleCount((prev) => Math.min(filtered.length, prev + PAGE_SIZE))}
            className="px-4 py-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[12px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            加载更多（已显示 {visibleCount} / {filtered.length}）
          </button>
        </div>
      )}
    </div>
  );
});
