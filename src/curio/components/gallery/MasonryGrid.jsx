import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkCard } from './BookmarkCard.jsx';

const INITIAL_BATCH = 32;
const STEP_BATCH = 28;

function estimateCardWeight(bm, compact) {
  let weight = compact ? 130 : 175;
  const raw = `${bm.domain || ''} ${bm.url || ''}`.toLowerCase();
  const isChat = bm.itemType === 'chat';
  if (!isChat) {
    const aspect =
      bm.aspectHint ||
      (/(xiaohongshu|reddit|zhihu|feishu|notion|yuque|juejin|substack|medium|mp\.weixin)/i.test(raw)
        ? 'portrait'
        : /(space\.bilibili|bilibili\.com\/list|twitter|x\.com|weibo|douyin|dribbble|behance|pinterest)/i.test(raw)
          ? 'square'
          : 'landscape');
    if (aspect === 'portrait') weight += compact ? 190 : 285;
    else if (aspect === 'square') weight += compact ? 165 : 230;
    else weight += compact ? 140 : 185;
  } else {
    weight += 64;
  }
  const summaryLen = (bm.summary || bm.description || '').length;
  weight += Math.min(80, Math.ceil(summaryLen / 28) * 18);
  if (!compact && bm.tags?.length) weight += 24;
  return weight;
}

export function MasonryGrid({
  bookmarks,
  compact,
  selectedIds,
  selectionMode,
  onToggleSelect,
  onSelect,
  onToggleFavorite,
  onQuickCheck,
  onQuickAddTodo,
  checkingId,
}) {
  const containerRef = useRef(null);
  const sentinelRef = useRef(null);
  const [colCount, setColCount] = useState(3);
  const [visibleCount, setVisibleCount] = useState(INITIAL_BATCH);

  // Reset visible window when the underlying list length/identity changes significantly
  const listKey = `${bookmarks.length}:${bookmarks[0]?.id || ''}`;
  useEffect(() => {
    setVisibleCount(INITIAL_BATCH);
  }, [listKey]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const computeCols = (width) => {
      if (width < 560) return 1;
      if (width < 880) return 2;
      if (width < 1240) return compact ? 4 : 3;
      if (width < 1620) return compact ? 5 : 4;
      return compact ? 6 : 5;
    };

    setColCount(computeCols(el.clientWidth));

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setColCount(computeCols(entry.contentRect.width));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [compact]);

  // Progressive infinite scroll for large Chrome + Edge libraries
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || visibleCount >= bookmarks.length) return;

    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(bookmarks.length, prev + STEP_BATCH));
        }
      },
      { rootMargin: '600px 0px' }
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [visibleCount, bookmarks.length]);

  const visibleBookmarks = useMemo(
    () => bookmarks.slice(0, visibleCount),
    [bookmarks, visibleCount]
  );

  const columns = useMemo(() => {
    const cols = Array.from({ length: colCount }, () => ({ items: [], height: 0 }));
    for (const bm of visibleBookmarks) {
      let shortest = cols[0];
      for (let i = 1; i < cols.length; i += 1) {
        if (cols[i].height < shortest.height) {
          shortest = cols[i];
        }
      }
      shortest.items.push(bm);
      shortest.height += estimateCardWeight(bm, compact);
    }
    return cols;
  }, [visibleBookmarks, colCount, compact]);

  return (
    <div className="space-y-8">
      <div
        ref={containerRef}
        className="grid items-start gap-5"
        style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
      >
        {columns.map((col, colIdx) => (
          <div key={colIdx} className="flex flex-col gap-5 min-w-0">
            {col.items.map((bm) => (
              <BookmarkCard
                key={bm.id}
                bookmark={bm}
                compact={compact}
                selected={Boolean(selectedIds?.has(bm.id))}
                selectionMode={selectionMode}
                onToggleSelect={onToggleSelect}
                onSelect={onSelect}
                onToggleFavorite={onToggleFavorite}
                onQuickCheck={onQuickCheck}
                onQuickAddTodo={onQuickAddTodo}
                checkingId={checkingId}
              />
            ))}
          </div>
        ))}
      </div>

      {visibleCount < bookmarks.length && (
        <div ref={sentinelRef} className="flex flex-col items-center justify-center gap-2 py-4">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => Math.min(bookmarks.length, prev + STEP_BATCH))}
            className="h-9 px-5 rounded-full bg-white border border-black/[0.08] hover:bg-[#F3F4F6] text-[12.5px] font-medium text-[#4B505A] cursor-pointer"
          >
            加载更多（已显示 {visibleCount} / {bookmarks.length}）
          </button>
        </div>
      )}
    </div>
  );
}
