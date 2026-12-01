import { motion } from 'motion/react';
import {
  SquaresFour,
  GridFour,
  ChartPieSlice,
  MagicWand,
  ArrowsClockwise,
  FolderOpen,
  Plus,
  ClockCounterClockwise,
  SortAscending,
  MagnifyingGlass,
  X,
} from '@phosphor-icons/react';
import type { FileViewMode, SortMode, WorkspaceEntry } from '../types';

interface TopBarProps {
  workspace: WorkspaceEntry;
  viewMode: FileViewMode;
  onChangeViewMode: (mode: FileViewMode) => void;
  sortMode: SortMode;
  onChangeSortMode: (sort: SortMode) => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  onOpenExplorer: () => void;
  onOpenOrganize: () => void;
  onCreateShelf: () => void;
  hasUndoHistory: boolean;
  onQuickUndo: () => void;
}

const VIEW_TABS: { id: FileViewMode; label: string; icon: typeof SquaresFour }[] = [
  { id: 'shelves', label: '空间收纳', icon: SquaresFour },
  { id: 'grid', label: '视觉画廊', icon: GridFour },
  { id: 'treemap', label: '占用热图', icon: ChartPieSlice },
];

export function TopBar({
  workspace,
  viewMode,
  onChangeViewMode,
  sortMode,
  onChangeSortMode,
  searchQuery,
  onChangeSearchQuery,
  onRefresh,
  isRefreshing,
  onOpenExplorer,
  onOpenOrganize,
  onCreateShelf,
  hasUndoHistory,
  onQuickUndo,
}: TopBarProps) {
  return (
    <div className="shrink-0 bg-[var(--bg-surface)]/90 backdrop-blur-md border-b border-[var(--border-subtle)] z-10">
      {/* Primary Navigation Row */}
      <header className="h-[62px] px-6 flex items-center justify-between gap-4">
        {/* Left: Workspace Title */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <div
            className="w-2.5 h-7 rounded-full shrink-0"
            style={{ backgroundColor: workspace.accent || '#2563EB' }}
          />
          <h1 className="text-[17px] font-bold tracking-tight text-[var(--ink-primary)] whitespace-nowrap">
            {workspace.name}
          </h1>
        </div>

        {/* Center: Segmented View Switcher */}
        <div className="flex items-center p-1 rounded-xl bg-slate-100/90 dark:bg-white/[0.06] border border-[var(--border-subtle)] shrink-0">
          {VIEW_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onChangeViewMode(tab.id)}
                className={`relative px-3.5 py-1.5 rounded-lg text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-[var(--ink-primary)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]'
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="file-view-mode-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-xs border border-[var(--border-subtle)]"
                  />
                )}
                <Icon size={15} weight={active ? 'duotone' : 'regular'} className="relative z-10" />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right: Primary Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {viewMode === 'shelves' && (
            <button
              onClick={onCreateShelf}
              title="新建自定义桌面收纳盒"
              className="px-3 py-1.5 rounded-xl text-[12.5px] font-semibold bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-slate-50 dark:hover:bg-white/8 transition-all flex items-center gap-1.5 active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              <Plus size={14} weight="bold" />
              <span>收纳盒</span>
            </button>
          )}

          {hasUndoHistory && (
            <button
              onClick={onQuickUndo}
              title="撤回最近一次整理操作"
              className="w-8 h-8 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 flex items-center justify-center transition-colors active:scale-95 cursor-pointer"
            >
              <ClockCounterClockwise size={16} weight="bold" />
            </button>
          )}

          <button
            onClick={onRefresh}
            title="重新扫描本地目录"
            className="w-8 h-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] flex items-center justify-center transition-colors active:scale-95 cursor-pointer"
          >
            <ArrowsClockwise size={15} className={isRefreshing ? 'animate-spin' : ''} />
          </button>

          <button
            onClick={onOpenOrganize}
            className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold shadow-sm shadow-blue-600/25 flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <MagicWand size={15} weight="duotone" />
            <span>智能整理</span>
          </button>
        </div>
      </header>

      {/* Secondary Path & Filter Utility Strip */}
      <div className="px-6 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 flex items-center justify-between gap-3">
        <button
          onClick={onOpenExplorer}
          title="点击在 Windows 资源管理器中打开此目录"
          className="inline-flex items-center gap-1.5 min-w-0 max-w-[460px] px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-blue-600/[0.06] border border-[var(--border-subtle)] text-[11.5px] font-mono text-[var(--ink-secondary)] hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
        >
          <FolderOpen size={14} weight="duotone" className="shrink-0 text-amber-600" />
          <span className="truncate">{workspace.path}</span>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative flex items-center">
            <MagnifyingGlass
              size={14}
              className="absolute left-2.5 text-[var(--ink-muted)] pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="筛选当前目录文件..."
              className="w-[180px] sm:w-[220px] pl-8 pr-7 py-1 rounded-lg text-[12px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-blue-500/50 text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => onChangeSearchQuery('')}
                className="absolute right-2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="relative flex items-center">
            <SortAscending
              size={14}
              className="absolute left-2.5 text-[var(--ink-muted)] pointer-events-none"
            />
            <select
              value={sortMode}
              onChange={(e) => onChangeSortMode(e.target.value as SortMode)}
              aria-label="排序方式"
              className="pl-7 pr-6 py-1 rounded-lg text-[12px] font-medium bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] outline-none cursor-pointer hover:border-[var(--border-strong)]"
            >
              <option value="mtime">最近修改</option>
              <option value="size">体积大小</option>
              <option value="name">文件名称</option>
              <option value="category">文件类型</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
