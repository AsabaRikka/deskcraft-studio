import React from 'react';
import {
  SquaresFour,
  Rows,
  Trash,
  ArrowsClockwise,
  X,
  SortAscending,
  Tag,
  CheckSquare,
  ArrowUpRight,
  ShieldCheck,
  Browsers,
  Sparkle,
} from '@phosphor-icons/react';
import { MasonryGrid } from './MasonryGrid.jsx';
import { RealBrowserFoldersPanel } from '../browser/RealBrowserFoldersPanel.jsx';
import { EmptyState } from '../layout/EmptyState.jsx';

export function GalleryMainView({
  filters,
  stats,
  loading,
  activeTask,
  previewEpoch,
  onBumpPreviewEpoch,
  selectionMode,
  selectedIds,
  onToggleSelectionMode,
  onToggleSelectCard,
  onSelectBookmark,
  onToggleFavorite,
  onQuickCheck,
  onQuickAddTodo,
  checkingId,
  onOpenAdd,
  onOpenSync,
  onReloadData,
  onStartHealthCheck,
  onBulkCleanDead,
  onBulkMarkCleanup,
  showToast,
}) {
  const {
    activeView,
    classifyMode,
    setClassifyMode,
    realBrowser,
    setRealBrowser,
    activeSource,
    activeHealth,
    activeTag,
    setActiveTag,
    sortBy,
    setSortBy,
    compact,
    setCompact,
    filteredBookmarks,
    deadBookmarks,
    hasFilters,
    clearFilters,
    headingTitle,
  } = filters;

  return (
    <main className="flex-1 px-4 sm:px-6 lg:px-8 pt-5 pb-24 max-w-[1680px] w-full mx-auto">
      {/* Virtual vs Real Classification Mode Switcher Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white border border-black/[0.06] px-3.5 py-2.5 shadow-[0_1px_4px_rgba(17,18,20,0.03)]">
        <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F5F7] border border-black/[0.04]">
          <button
            type="button"
            onClick={() => setClassifyMode('virtual')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-all cursor-pointer ${
              classifyMode === 'virtual'
                ? 'bg-[#111214] text-white shadow-xs'
                : 'text-[#5A606B] hover:text-[#111214]'
            }`}
          >
            <Sparkle
              size={14}
              weight={classifyMode === 'virtual' ? 'fill' : 'regular'}
              className={classifyMode === 'virtual' ? 'text-emerald-400' : 'text-emerald-600'}
            />
            <span>虚拟分类</span>
            <span
              className={`text-[10.5px] px-1.5 py-0.5 rounded-full font-medium ${
                classifyMode === 'virtual'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              仅前端 · 不改浏览器
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeSource === 'edge') setRealBrowser('edge');
              else if (activeSource === 'chrome') setRealBrowser('chrome');
              setClassifyMode('real');
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-all cursor-pointer ${
              classifyMode === 'real'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-[#5A606B] hover:text-[#111214]'
            }`}
          >
            <Browsers size={14} weight={classifyMode === 'real' ? 'fill' : 'regular'} />
            <span>真实分类</span>
            <span
              className={`text-[10.5px] px-1.5 py-0.5 rounded-full font-medium ${
                classifyMode === 'real' ? 'bg-white/20 text-white' : 'bg-blue-50 text-[#2563EB]'
              }`}
            >
              直改 Chrome / Edge 收藏夹
            </span>
          </button>
        </div>

        {classifyMode === 'virtual' ? (
          <div className="inline-flex items-center gap-1.5 text-[12px] text-emerald-800 bg-emerald-50/80 border border-emerald-200/70 rounded-xl px-3 py-1.5">
            <ShieldCheck size={15} weight="fill" className="text-emerald-600 shrink-0" />
            <span>
              当前为<strong>虚拟分类模式</strong>：分组、标签与 AI 整理仅保存在 Web 前端，绝不修改浏览器原有收藏夹文件夹结构
            </span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 text-[12px] text-blue-900 bg-blue-50/85 border border-blue-200/80 rounded-xl px-3 py-1.5">
            <Browsers size={15} weight="fill" className="text-[#2563EB] shrink-0" />
            <span>
              当前为<strong>真实分类模式</strong>：直接操作浏览器真实文件夹（新建 / 重命名 / 删除 / 拖拽移动），每次修改前自动备份可一键还原
            </span>
          </div>
        )}
      </div>

      {classifyMode === 'real' ? (
        <RealBrowserFoldersPanel
          initialBrowser={realBrowser}
          onBrowserChange={setRealBrowser}
          onChanged={onReloadData}
          onOpenSync={onOpenSync}
          showToast={showToast}
        />
      ) : (
        <>
          {/* Gallery Sub-header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
            <div className="flex items-baseline gap-3 flex-wrap">
              <h1 className="text-[24px] sm:text-[26px] font-semibold tracking-[-0.025em] text-[#111214] leading-tight">
                {headingTitle}
              </h1>
              <span className="text-[13px] text-[#8E95A2] tabular-nums">
                {filteredBookmarks.length} 项
              </span>
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-[12px] text-[#2563EB] hover:text-[#1D4ED8] inline-flex items-center gap-1 cursor-pointer"
                >
                  <X size={12} />
                  清除筛选
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={onBumpPreviewEpoch}
                title="重新加载所有卡片的网页预览截图"
                className="h-8.5 px-3 rounded-full text-[12.5px] font-medium border bg-white text-[#4B505A] border-black/[0.07] hover:bg-[#F3F4F6] hover:text-[#111214] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowsClockwise size={14} />
                <span>刷新预览图</span>
              </button>

              <button
                type="button"
                onClick={onToggleSelectionMode}
                className={`h-8.5 px-3 rounded-full text-[12.5px] font-medium border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  selectionMode || selectedIds.size > 0
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-white text-[#4B505A] border-black/[0.07] hover:bg-[#F3F4F6]'
                }`}
              >
                <CheckSquare size={14} weight={selectionMode ? 'fill' : 'regular'} />
                <span>{selectionMode ? '退出批量' : '批量管理'}</span>
              </button>

              <div className="inline-flex items-center gap-1.5 h-8.5 px-3 rounded-full bg-white border border-black/[0.07] text-[12.5px] text-[#4B505A]">
                <SortAscending size={14} className="text-[#8E95A2]" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="bg-transparent focus:outline-none cursor-pointer text-[12.5px] text-[#2A2D34]"
                  aria-label="排序方式"
                >
                  <option value="newest">最新收藏</option>
                  <option value="latency">响应速度</option>
                  <option value="domain">站点域名</option>
                </select>
              </div>

              <div className="inline-flex items-center p-0.5 rounded-full bg-white border border-black/[0.07]">
                <button
                  type="button"
                  onClick={() => setCompact(false)}
                  title="画廊视图"
                  className={`h-7.5 px-2.5 rounded-full text-[12px] inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    !compact ? 'bg-[#111214] text-white' : 'text-[#5A606B] hover:text-[#111214]'
                  }`}
                >
                  <SquaresFour size={14} />
                  <span className="hidden sm:inline">画廊</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompact(true)}
                  title="紧凑瀑布流"
                  className={`h-7.5 px-2.5 rounded-full text-[12px] inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    compact ? 'bg-[#111214] text-white' : 'text-[#5A606B] hover:text-[#111214]'
                  }`}
                >
                  <Rows size={14} />
                  <span className="hidden sm:inline">紧凑</span>
                </button>
              </div>
            </div>
          </div>

          {/* Horizontal Tag Filter Strip */}
          {stats?.topTags?.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-4 mb-2">
              <span className="inline-flex items-center gap-1 text-[11.5px] text-[#8E95A2] pr-1.5 shrink-0">
                <Tag size={13} />
                标签
              </span>
              {stats.topTags.slice(0, 16).map((t) => {
                const isActive = activeTag === t.name;
                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => setActiveTag(isActive ? null : t.name)}
                    className={`px-3 py-1 rounded-full text-[12px] whitespace-nowrap transition-all cursor-pointer border ${
                      isActive
                        ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                        : 'bg-white text-[#4B505A] border-black/[0.06] hover:border-black/[0.14] hover:text-[#111214]'
                    }`}
                  >
                    {t.name}
                    <span
                      className={`ml-1.5 text-[10.5px] tabular-nums ${
                        isActive ? 'text-white/80' : 'text-[#9CA3AF]'
                      }`}
                    >
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Contextual Source-Platform Cleanup Banner */}
          {activeView === 'cleanup' && filteredBookmarks.length > 0 && (
            <div className="mb-6 rounded-2xl bg-amber-50/75 border border-amber-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[13px] text-amber-950">
                这里汇总了你标记需要在原平台（B站 / 小红书 / 抖音 / AI 对话）手动取消收藏或删除的 <strong>{filteredBookmarks.length}</strong> 条记录，可逐条打开确认后清理。
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    filteredBookmarks.slice(0, 5).forEach((b) => window.open(b.url, '_blank', 'noopener'));
                  }}
                  className="h-8.5 px-3.5 rounded-full bg-white border border-amber-300/80 text-amber-900 text-[12.5px] font-medium hover:bg-amber-100/50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>打开前 5 条原页核对</span>
                  <ArrowUpRight size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => onBulkMarkCleanup(false, filteredBookmarks.map((b) => b.id))}
                  className="h-8.5 px-3.5 rounded-full bg-[#111214] text-white text-[12.5px] font-medium hover:bg-[#23252A] cursor-pointer"
                >
                  清空待清理标记
                </button>
              </div>
            </div>
          )}

          {/* Contextual Dead-Link Cleanup Banner */}
          {activeHealth === 'dead' && deadBookmarks.length > 0 && (
            <div className="mb-6 rounded-2xl bg-rose-50/70 border border-rose-200/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[13px] text-rose-900">
                当前检测到 <strong>{deadBookmarks.length}</strong> 条失效或超时书签，清理后将同步加入浏览器移除队列。
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activeTask?.status === 'running'}
                  onClick={() => onStartHealthCheck({ ids: deadBookmarks.map((b) => b.id) })}
                  className="h-8.5 px-3.5 rounded-full bg-white border border-rose-200 text-rose-800 text-[12.5px] font-medium hover:bg-rose-100/50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowsClockwise size={13} />
                  重新复测
                </button>
                <button
                  type="button"
                  onClick={onBulkCleanDead}
                  className="h-8.5 px-3.5 rounded-full bg-rose-600 text-white text-[12.5px] font-medium hover:bg-rose-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash size={13} />
                  一键清理失效书签
                </button>
              </div>
            </div>
          )}

          {/* Masonry Content / Skeleton / Empty */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-white rounded-2xl border border-black/[0.05] overflow-hidden animate-pulse"
                >
                  <div
                    className={`bg-[#EFEFF2] ${
                      i % 3 === 0 ? 'h-[220px]' : i % 2 === 0 ? 'h-[160px]' : 'h-[190px]'
                    }`}
                  />
                  <div className="p-4 space-y-2.5">
                    <div className="h-4 bg-[#EFEFF2] rounded-md w-4/5" />
                    <div className="h-3 bg-[#F3F4F6] rounded-md w-full" />
                    <div className="h-3 bg-[#F3F4F6] rounded-md w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredBookmarks.length === 0 ? (
            <EmptyState
              hasFilters={hasFilters}
              onClearFilters={clearFilters}
              onOpenAdd={onOpenAdd}
              onOpenImport={() => onOpenSync('browsers')}
            />
          ) : (
            <MasonryGrid
              key={`grid-${previewEpoch}`}
              bookmarks={filteredBookmarks}
              compact={compact}
              selectedIds={selectedIds}
              selectionMode={selectionMode || selectedIds.size > 0}
              onToggleSelect={onToggleSelectCard}
              onSelect={onSelectBookmark}
              onToggleFavorite={onToggleFavorite}
              onQuickCheck={onQuickCheck}
              onQuickAddTodo={onQuickAddTodo}
              checkingId={checkingId}
            />
          )}
        </>
      )}
    </main>
  );
}
