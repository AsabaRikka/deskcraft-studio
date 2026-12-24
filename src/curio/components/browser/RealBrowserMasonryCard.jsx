import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, GlobeSimple, FolderSimple } from '@phosphor-icons/react';
import { acquirePreviewSlot } from '../../utils/previewQueue.js';

const ASPECT_CLASS = {
  portrait: 'aspect-[4/4.6]',
  square: 'aspect-[4/3.8]',
  landscape: 'aspect-[16/10]',
};

/**
 * Waterfall / Masonry visual card for a real Chrome/Edge bookmark inside RealBrowserFoldersPanel.
 * Supports cached instant previews, concurrency-queued lazy capture, drag-to-folder, and batch selection.
 */
export function RealBrowserMasonryCard({
  item,
  checked,
  showFolderBadge = false,
  onToggleSelect,
  onDragStart,
}) {
  const cardRef = useRef(null);
  const previewEndpoint = item.curioId
    ? `/api/curio/preview?id=${encodeURIComponent(item.curioId)}`
    : `/api/curio/preview?url=${encodeURIComponent(item.url)}`;

  const hasInstantCover = Boolean(item.coverImage || item.hasDiskPreview);
  const [imgSrc, setImgSrc] = useState(() => (hasInstantCover ? item.coverImage || previewEndpoint : ''));
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const slotReleaseRef = useRef(null);

  useEffect(() => {
    if (hasInstantCover) {
      setImgSrc(item.coverImage || previewEndpoint);
      setImgFailed(false);
      return;
    }
    setImgSrc('');
    setImgLoaded(false);
    setImgFailed(false);
  }, [hasInstantCover, item.coverImage, previewEndpoint]);

  // Lazy-queue uncached previews only when visible in viewport
  useEffect(() => {
    if (hasInstantCover || imgSrc || imgFailed) return undefined;
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;

    let releaseSlot = null;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          obs.disconnect();
          releaseSlot = acquirePreviewSlot((release) => {
            slotReleaseRef.current = release;
            setImgSrc(previewEndpoint);
          });
        }
      },
      { rootMargin: '180px' }
    );
    obs.observe(el);

    return () => {
      obs.disconnect();
      if (releaseSlot) releaseSlot();
      if (slotReleaseRef.current) {
        slotReleaseRef.current();
        slotReleaseRef.current = null;
      }
    };
  }, [hasInstantCover, imgSrc, imgFailed, previewEndpoint]);

  const releaseSlotIfHeld = () => {
    if (slotReleaseRef.current) {
      slotReleaseRef.current();
      slotReleaseRef.current = null;
    }
  };

  const aspectCls = ASPECT_CLASS[item.aspectHint] || ASPECT_CLASS.landscape;
  const leafFolder = (item.folderPath || '').split(' / ').pop() || '';

  return (
    <div
      ref={cardRef}
      draggable
      onDragStart={onDragStart}
      onClick={onToggleSelect}
      className={`group break-inside-avoid mb-3.5 rounded-2xl bg-white border overflow-hidden cursor-pointer transition-all duration-150 ${
        checked
          ? 'border-blue-500 ring-2 ring-blue-500/25 shadow-sm'
          : 'border-black/[0.07] hover:border-black/[0.16] hover:shadow-md'
      }`}
    >
      {/* Visual Webpage Preview Area */}
      <div className={`relative w-full overflow-hidden bg-[#F5F6F8] ${!imgSrc || imgFailed ? 'aspect-[16/10]' : imgLoaded ? '' : aspectCls}`}>
        {imgSrc && !imgFailed ? (
          <img
            src={imgSrc}
            alt={item.title}
            loading="lazy"
            onLoad={() => {
              setImgLoaded(true);
              releaseSlotIfHeld();
            }}
            onError={() => {
              setImgFailed(true);
              releaseSlotIfHeld();
            }}
            className={`w-full block object-cover object-top transition-opacity duration-200 ${
              imgLoaded ? 'opacity-100 max-h-[300px]' : 'opacity-0 h-full'
            }`}
          />
        ) : null}

        {/* Graceful Fallback Card when site is uncapturable (e.g. private login wall) or loading */}
        {(!imgSrc || !imgLoaded || imgFailed) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#F8FAFC] via-[#F3F4F6] to-[#EEF2FF]">
            <div className="w-10 h-10 rounded-xl bg-white shadow-2xs border border-black/[0.06] flex items-center justify-center mb-2">
              {item.favicon ? (
                <img src={item.favicon} alt="" className="w-5 h-5 object-contain" />
              ) : (
                <GlobeSimple size={18} className="text-[#8E95A2]" />
              )}
            </div>
            <div className="text-[11px] font-mono text-[#6B7280] truncate max-w-full px-2">
              {item.domain || '网页'}
            </div>
            {!imgFailed && !imgLoaded && imgSrc && (
              <div className="mt-1 text-[10px] text-[#9CA3AF]">加载预览中…</div>
            )}
          </div>
        )}

        {/* Top-left selection checkbox */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect();
          }}
          className={`absolute top-2 left-2 w-5 h-5 rounded-md border flex items-center justify-center transition-opacity cursor-pointer shadow-xs ${
            checked
              ? 'bg-blue-600 border-blue-600 text-white opacity-100'
              : 'bg-white/90 border-black/[0.2] text-transparent opacity-0 group-hover:opacity-100'
          }`}
        >
          <Check size={11} weight="bold" />
        </button>

        {/* Top-right open link button */}
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title="在新标签页打开"
          className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-white/90 hover:bg-white border border-black/[0.08] text-[#111214] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-xs"
        >
          <ArrowUpRight size={14} weight="bold" />
        </a>
      </div>

      {/* Card Meta Body */}
      <div className="p-3 space-y-1.5">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="block text-[13px] font-semibold text-[#111214] hover:text-blue-600 leading-snug line-clamp-2"
          title={item.title}
        >
          {item.title}
        </a>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            {item.favicon ? (
              <img src={item.favicon} alt="" className="w-3.5 h-3.5 rounded-xs object-contain shrink-0" />
            ) : (
              <GlobeSimple size={12} className="text-[#8E95A2] shrink-0" />
            )}
            <span className="text-[11px] text-[#8E95A2] truncate">{item.domain}</span>
          </div>

          {showFolderBadge && leafFolder && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#F3F4F6] text-[#4B505A] text-[10px] font-medium shrink-0 max-w-[110px] truncate">
              <FolderSimple size={10} weight="duotone" className="text-amber-600 shrink-0" />
              <span className="truncate">{leafFolder}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
