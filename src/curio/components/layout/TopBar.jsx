import React, { useEffect, useRef } from 'react';
import {
  MagnifyingGlass,
  Plus,
  Pulse,
  Sparkle,
  List,
  X,
  ArrowsLeftRight,
} from '@phosphor-icons/react';

export function TopBar({
  workspaceMode = 'gallery',
  search,
  onSearchChange,
  onOpenMobileMenu,
  onOpenAdd,
  onOpenSync,
  onStartHealthCheck,
  onStartOrganize,
  isBatchRunning,
  pendingSyncCount,
  anyBridgeOnline,
  anyLocalConnected,
  filteredCount,
}) {
  const isGallery = workspaceMode === 'gallery';
  const workspaceTitle =
    workspaceMode === 'todo'
      ? '计划与待办'
      : workspaceMode === 'stickies'
        ? '灵感便签墙'
        : workspaceMode === 'markdown'
          ? 'Markdown 笔记'
          : workspaceMode === 'calendar'
            ? '日程日历'
            : '';
  const inputRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <header className="sticky top-0 z-20 h-[68px] bg-[#FAFAFA]/85 backdrop-blur-md border-b border-black/[0.05] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
      {/* Left: Mobile menu + Search */}
      <div className="flex items-center gap-2.5 flex-1 max-w-[500px]">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-xl text-[#4B505A] hover:bg-black/[0.05] transition-colors cursor-pointer shrink-0"
          aria-label="打开菜单"
        >
          <List size={20} />
        </button>

        <div className="relative flex-1">
          <MagnifyingGlass
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8E95A2] pointer-events-none"
          />
          <input
            ref={inputRef}
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="搜索标题、概要、域名或原目录…"
            className="w-full h-10 pl-10 pr-12 rounded-full bg-white border border-black/[0.08] text-[13.5px] text-[#111214] placeholder:text-[#8E95A2] shadow-[0_1px_2px_rgba(17,18,20,0.03)] focus:outline-none focus:border-[#2563EB] focus:ring-3 focus:ring-[#2563EB]/12 transition-all"
          />
          {search ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#8E95A2] hover:text-[#111214] hover:bg-black/[0.05] cursor-pointer"
              aria-label="清除搜索"
            >
              <X size={13} />
            </button>
          ) : (
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10.5px] font-medium text-[#8E95A2] bg-[#F3F4F6] border border-black/[0.06] rounded-md absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
              /
            </kbd>
          )}
        </div>
      </div>

      {/* Right: Concise single-line actions (only in Gallery pillar) */}
      {isGallery ? (
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenSync}
          title="管理 Chrome 与 Edge 实时同步"
          className="h-9.5 px-3.5 rounded-full bg-white border border-black/[0.08] text-[13px] font-medium text-[#2A2D34] hover:bg-[#F3F4F6] hover:border-black/[0.12] active:scale-[0.98] transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              pendingSyncCount > 0
                ? 'bg-amber-500'
                : anyBridgeOnline
                  ? 'bg-[#2563EB]'
                  : anyLocalConnected
                    ? 'bg-emerald-500'
                    : 'bg-zinc-300'
            }`}
          />
          <ArrowsLeftRight size={14} className="sm:hidden" />
          <span className="hidden sm:inline">
            {pendingSyncCount > 0 ? `同步 (${pendingSyncCount})` : '多平台同步'}
          </span>
        </button>

        <button
          type="button"
          disabled={isBatchRunning || filteredCount === 0}
          onClick={onStartHealthCheck}
          title="对当前视图的待测书签批量检测可用性"
          className="h-9.5 px-3.5 rounded-full bg-white border border-black/[0.08] text-[13px] font-medium text-[#2A2D34] hover:bg-[#F3F4F6] hover:border-black/[0.12] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Pulse size={15} weight="bold" className="text-emerald-600" />
          <span className="hidden md:inline">批量测活</span>
        </button>

        <button
          type="button"
          disabled={isBatchRunning || filteredCount === 0}
          onClick={onStartOrganize}
          title="对当前视图书签抓取封面图、生成链接概要并智能分类"
          className="h-9.5 px-3.5 rounded-full bg-white border border-black/[0.08] text-[13px] font-medium text-[#2A2D34] hover:bg-[#F3F4F6] hover:border-black/[0.12] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Sparkle size={15} weight="fill" className="text-[#2563EB]" />
          <span className="hidden xl:inline">抓取与整理</span>
        </button>

        <button
          type="button"
          onClick={onOpenAdd}
          className="h-9.5 px-4 rounded-full bg-[#111214] text-white text-[13px] font-medium hover:bg-[#23252A] active:scale-[0.98] shadow-[0_2px_10px_-2px_rgba(17,18,20,0.3)] transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Plus size={15} weight="bold" />
          <span>添加链接</span>
        </button>
      </div>
      ) : (
        <div className="hidden sm:flex items-center gap-2 shrink-0 text-[12.5px] text-[#5A606B] font-medium">
          <span className="px-3 py-1 rounded-full bg-white border border-black/[0.06] text-[#111214]">
            {workspaceTitle}
          </span>
        </div>
      )}
    </header>
  );
}
