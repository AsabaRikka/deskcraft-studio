import { motion } from 'motion/react';
import {
  SquaresFour,
  GridFour,
  ChartPieSlice,
  MagicWand,
  ArrowsClockwise,
  FolderOpen,
  ClockCounterClockwise,
  SortAscending,
  MagnifyingGlass,
  X,
  ArrowLeft,
  CaretRight,
  Sparkle,
  FilePlus,
  TerminalWindow,
} from '@phosphor-icons/react';
import type { BreadcrumbSegment, FileViewMode, SortMode, WorkspaceEntry } from '../../types';

interface TopBarProps {
  workspace: WorkspaceEntry;
  currentPath: string;
  breadcrumbs: BreadcrumbSegment[];
  onNavigateSubPath: (subPath: string) => void;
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
  onSmartClassify: () => void;
  isClassifying: boolean;
  onCreateNewFile: () => void;
  onOpenRemoteTerminal?: () => void;
  hasUndoHistory: boolean;
  onQuickUndo: () => void;
}

const VIEW_TABS: { id: FileViewMode; label: string; icon: typeof SquaresFour }[] = [
  { id: 'shelves', label: '虚拟整理', icon: SquaresFour },
  { id: 'grid', label: '桌面浏览', icon: GridFour },
  { id: 'treemap', label: '占用热图', icon: ChartPieSlice },
];

export function TopBar({
  workspace,
  currentPath,
  breadcrumbs,
  onNavigateSubPath,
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
  onSmartClassify,
  isClassifying,
  onCreateNewFile,
  onOpenRemoteTerminal,
  hasUndoHistory,
  onQuickUndo,
}: TopBarProps) {
  const isInSubfolder = breadcrumbs.length > 1;
  const parentSubPath = isInSubfolder ? breadcrumbs[breadcrumbs.length - 2].subPath : '';

  return (
    <div className="shrink-0 bg-[var(--bg-surface)]/90 backdrop-blur-md border-b border-[var(--border-subtle)] z-10">
      {/* Primary Navigation Row */}
      <header className="h-[62px] px-6 flex items-center justify-between gap-3">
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
                className={`relative px-3 py-1.5 rounded-lg text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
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
          {workspace.isRemote && onOpenRemoteTerminal && (
            <button
              onClick={onOpenRemoteTerminal}
              title={`在 ${workspace.remoteHostName || '远程电脑'} 当前目录打开远程 PowerShell 终端`}
              className="px-3 py-1.5 rounded-xl text-[12.5px] font-semibold bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white transition-all flex items-center gap-1.5 active:scale-[0.98] cursor-pointer whitespace-nowrap shadow-xs"
            >
              <TerminalWindow size={15} weight="duotone" />
              <span>远程终端</span>
            </button>
          )}

          <button
            onClick={onCreateNewFile}
            title="在当前目录新建文本文档或脚本并立即编辑"
            className="px-3 py-1.5 rounded-xl text-[12.5px] font-semibold bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-slate-50 dark:hover:bg-white/8 transition-all flex items-center gap-1.5 active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <FilePlus size={15} weight="duotone" className="text-blue-600 dark:text-blue-400" />
            <span className="hidden xl:inline">新建文档</span>
          </button>

          <button
            disabled={isClassifying}
            onClick={onSmartClassify}
            title="仅在软件内进行虚拟主题归类，完全不改动桌面真实文件与原有布局"
            className="px-3 py-1.5 rounded-xl text-[12.5px] font-semibold bg-emerald-600/10 hover:bg-emerald-600/18 border border-emerald-600/25 text-emerald-700 dark:text-emerald-300 transition-all flex items-center gap-1.5 active:scale-[0.98] cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Sparkle size={14} weight="duotone" className={isClassifying ? 'animate-spin' : ''} />
            <span>{isClassifying ? '归类中...' : '虚拟归类（不动桌面）'}</span>
          </button>

          {hasUndoHistory && (
            <button
              onClick={onQuickUndo}
              title="撤回最近一次整理或移动操作"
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
            className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-semibold shadow-sm shadow-blue-600/25 flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <MagicWand size={15} weight="duotone" />
            <span>整理方案</span>
          </button>
        </div>
      </header>

      {/* Secondary Breadcrumb & Deep Search Utility Strip */}
      <div className="px-6 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 flex flex-wrap items-center justify-between gap-3">
        {/* Interactive Folder Breadcrumbs */}
        <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar">
          {isInSubfolder && (
            <button
              onClick={() => onNavigateSubPath(parentSubPath)}
              title="返回上一级文件夹"
              className="w-7 h-7 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft size={14} weight="bold" />
            </button>
          )}

          <div className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[12px] min-w-0">
            {breadcrumbs.map((seg, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              const label = idx === 0 ? workspace.name : seg.label;
              return (
                <span key={seg.subPath} className="inline-flex items-center gap-1 shrink-0">
                  {idx > 0 && <CaretRight size={11} className="text-[var(--ink-muted)]" />}
                  <button
                    onClick={() => onNavigateSubPath(seg.subPath)}
                    className={`px-1 py-0.5 rounded transition-colors cursor-pointer ${
                      isLast
                        ? 'font-bold text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)] hover:text-blue-600 dark:hover:text-blue-400'
                    }`}
                  >
                    {label}
                  </button>
                </span>
              );
            })}
          </div>

          <button
            onClick={onOpenExplorer}
            title={`在资源管理器中打开：${currentPath}`}
            className="hidden 2xl:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-mono text-[var(--ink-muted)] hover:text-blue-600 hover:bg-blue-500/[0.06] transition-colors cursor-pointer shrink-0"
          >
            <FolderOpen size={13} weight="duotone" className="text-amber-600" />
            <span className="max-w-[220px] truncate">{currentPath}</span>
          </button>
        </div>

        {/* Deep Search Box + Sort */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative flex items-center">
            <MagnifyingGlass
              size={14}
              className="absolute left-2.5 text-blue-600 dark:text-blue-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="跨子文件夹深度搜索文件 / 脚本..."
              className="w-[220px] sm:w-[270px] pl-8 pr-7 py-1 rounded-lg text-[12.5px] bg-[var(--bg-surface)] border border-[var(--border-strong)] focus:border-blue-500 text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none transition-all shadow-2xs"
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
