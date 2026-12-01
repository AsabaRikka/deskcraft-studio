import React, { useState } from 'react';
import {
  Star,
  ArrowUpRight,
  ArrowsClockwise,
  Sparkle,
  GlobeSimple,
  ChatCircleText,
  User,
  Check,
  ListChecks,
} from '@phosphor-icons/react';
import { getHealthMeta, getImageProxyUrl, pickEditorialBg } from './healthMeta.js';
import { getPlatformMeta, needsProxyForImage } from './platformMeta.js';

export function BookmarkCard({
  bookmark,
  compact,
  selected,
  selectionMode,
  onToggleSelect,
  onSelect,
  onToggleFavorite,
  onQuickCheck,
  onQuickAddTodo,
  checkingId,
}) {
  const initialStage = !bookmark.coverImage
    ? 'none'
    : needsProxyForImage(bookmark.coverImage)
      ? 'proxy'
      : 'direct';

  const [imgStage, setImgStage] = useState(initialStage);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [faviconError, setFaviconError] = useState(false);

  const health = getHealthMeta(bookmark.healthStatus);
  const isChecking = checkingId === bookmark.id;
  const sources = Array.isArray(bookmark.sources) ? bookmark.sources : [];
  const hasChrome = sources.includes('chrome');
  const hasEdge = sources.includes('edge');
  const platformMeta = getPlatformMeta(bookmark.platform);
  const isChat = bookmark.itemType === 'chat' || platformMeta?.id === 'gemini' || platformMeta?.id === 'chatgpt' || platformMeta?.id === 'muse' || platformMeta?.id === 'doubao';

  const imgSrc =
    imgStage === 'direct'
      ? bookmark.coverImage
      : imgStage === 'proxy'
        ? getImageProxyUrl(bookmark.coverImage)
        : '';

  const handleImgError = () => {
    if (imgStage === 'direct' && bookmark.coverImage && !bookmark.coverImage.startsWith('/api/')) {
      setImgStage('proxy');
    } else {
      setImgStage('none');
    }
  };

  const healthPillText = (() => {
    if (isChecking) return '检测中…';
    if (bookmark.healthStatus === 'live') {
      return bookmark.latencyMs ? `${bookmark.latencyMs}ms` : '可用';
    }
    if (bookmark.healthStatus === 'redirect') {
      return bookmark.httpStatus ? `${bookmark.httpStatus} 重定向` : '重定向';
    }
    if (bookmark.healthStatus === 'dead') {
      return bookmark.httpStatus ? `${bookmark.httpStatus} 失效` : '失效';
    }
    if (bookmark.healthStatus === 'timeout') return '超时';
    return '待测';
  })();

  const aspectFallbackHeight =
    bookmark.aspectHint === 'portrait'
      ? 'min-h-[240px]'
      : bookmark.aspectHint === 'square'
        ? 'min-h-[200px]'
        : 'min-h-[150px]';

  return (
    <article
      onClick={() => {
        if (selectionMode) {
          onToggleSelect?.(bookmark.id);
        } else {
          onSelect(bookmark);
        }
      }}
      className={`group relative bg-white rounded-2xl border overflow-hidden cursor-pointer transition-all duration-200 ${
        selected
          ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20 shadow-[0_8px_28px_-10px_rgba(37,99,235,0.22)]'
          : 'border-black/[0.06] shadow-[0_1px_2px_rgba(17,18,20,0.03),0_8px_24px_-12px_rgba(17,18,20,0.08)] hover:shadow-[0_4px_12px_rgba(17,18,20,0.05),0_20px_38px_-16px_rgba(17,18,20,0.14)] hover:-translate-y-0.5'
      }`}
    >
      {/* Top-Left Multi-Select Checkbox */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleSelect?.(bookmark.id);
        }}
        title={selected ? '取消选中' : '选中批量操作'}
        aria-label={selected ? '取消选中' : '选中'}
        className={`absolute top-2.5 left-2.5 z-10 w-6 h-6 rounded-full flex items-center justify-center border transition-all duration-150 cursor-pointer ${
          selected
            ? 'bg-[#2563EB] border-[#2563EB] text-white opacity-100 scale-100'
            : selectionMode
              ? 'bg-white/95 border-black/[0.2] text-transparent opacity-100'
              : 'bg-white/90 border-black/[0.15] text-transparent opacity-0 group-hover:opacity-100'
        }`}
      >
        <Check size={12} weight="bold" />
      </button>
      {/* Visual Preview Header */}
      {imgSrc ? (
        <div className={`relative w-full bg-[#F3F4F6] overflow-hidden ${!imgLoaded ? aspectFallbackHeight : ''}`}>
          {!imgLoaded && (
            <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-[#F3F4F6] via-[#ECEEF2] to-[#F3F4F6]" />
          )}
          <img
            src={imgSrc}
            alt={bookmark.title}
            loading="lazy"
            onLoad={() => setImgLoaded(true)}
            onError={handleImgError}
            className={`w-full h-auto max-h-[340px] object-cover block transition-all duration-500 ease-out group-hover:scale-[1.025] ${
              imgLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />

          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/28 to-transparent opacity-65 group-hover:opacity-85 transition-opacity" />

          <div className="absolute left-3 bottom-3 flex items-center gap-1.5">
            {platformMeta && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium backdrop-blur-md border shadow-xs ${platformMeta.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${platformMeta.dotClass}`} />
                {platformMeta.label}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-medium backdrop-blur-md border shadow-xs tabular-nums ${health.pillOverlay}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${health.dotClass} ${
                  isChecking ? 'animate-ping' : ''
                }`}
              />
              <span>{healthPillText}</span>
            </span>
          </div>
        </div>
      ) : isChat ? (
        /* Dedicated Refined AI Chat Header */
        <div className="relative px-4 pt-3.5 pb-3 bg-gradient-to-br from-[#F4F7FF] via-[#F7F8FC] to-[#F1F3F8] border-b border-black/[0.045]">
          <div
            className={`flex items-center gap-1.5 pr-10 mb-2 transition-[padding] duration-150 ${
              selected || selectionMode ? 'pl-6' : 'group-hover:pl-6'
            }`}
          >
            {platformMeta && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium border ${platformMeta.badgeClass}`}
              >
                <ChatCircleText size={11} weight="fill" />
                {platformMeta.label}
              </span>
            )}
            {bookmark.messageCount > 0 && (
              <span className="text-[10.5px] text-[#5A606B] bg-white/85 border border-black/[0.06] px-2 py-0.5 rounded-full tabular-nums">
                {bookmark.messageCount} 条消息
              </span>
            )}
          </div>
          <div className="text-[11px] text-[#6B7280] truncate">
            {bookmark.collectionName || 'AI 对话知识存档'}
          </div>
        </div>
      ) : (
        /* Editorial cover for standard links without OG images */
        <div
          className={`relative px-4 pt-3.5 pb-3 bg-gradient-to-br ${pickEditorialBg(
            bookmark.domain || bookmark.id
          )} border-b border-black/[0.04]`}
        >
          <div
            className={`flex items-center gap-1.5 mb-2.5 pr-10 transition-[padding] duration-150 ${
              selected || selectionMode ? 'pl-6' : 'group-hover:pl-6'
            }`}
          >
            {platformMeta && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium border ${platformMeta.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${platformMeta.dotClass}`} />
                {platformMeta.label}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-medium border tabular-nums ${health.badgeClass}`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${health.dotClass} ${
                  isChecking ? 'animate-ping' : ''
                }`}
              />
              <span>{healthPillText}</span>
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-mono uppercase tracking-[0.05em] text-[#78808F] truncate">
              {bookmark.siteName || bookmark.domain}
            </div>
            {(bookmark.collectionName || bookmark.originalFolder) && (
              <div className="text-[10.5px] text-[#8E95A2] truncate max-w-[55%]">
                {bookmark.collectionName || bookmark.originalFolder}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Hover Floating Quick Actions */}
      <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickAddTodo?.(bookmark);
          }}
          title="加入 Microsoft To Do 计划"
          className="w-8 h-8 rounded-full bg-white/90 text-[#3F444E] border border-black/[0.08] hover:bg-white hover:text-[#2563EB] backdrop-blur-md shadow-xs flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
          aria-label="加入待办计划"
        >
          <ListChecks size={14} weight="bold" />
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onQuickCheck(bookmark);
          }}
          title="重新检测链接可用性"
          className="w-8 h-8 rounded-full bg-white/90 text-[#3F444E] border border-black/[0.08] hover:bg-white hover:text-[#111214] backdrop-blur-md shadow-xs flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
          aria-label="重新测活"
        >
          <ArrowsClockwise size={14} className={isChecking ? 'animate-spin text-[#2563EB]' : ''} />
        </button>

        <a
          href={bookmark.finalUrl || bookmark.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title={isChat ? '打开原对话' : '在新标签页打开'}
          className="w-8 h-8 rounded-full bg-white/90 text-[#3F444E] border border-black/[0.08] hover:bg-white hover:text-[#111214] backdrop-blur-md shadow-xs flex items-center justify-center transition-all duration-150 active:scale-95 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
          aria-label="打开原链接"
        >
          <ArrowUpRight size={14} weight="bold" />
        </a>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(bookmark);
          }}
          title={bookmark.favorite ? '取消星标' : '设为星标'}
          className={`w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-md border shadow-xs transition-all duration-150 active:scale-95 cursor-pointer ${
            bookmark.favorite
              ? 'bg-[#111214] text-amber-300 border-[#111214] opacity-100'
              : 'bg-white/90 text-[#3F444E] border-black/[0.08] hover:bg-white hover:text-[#111214] opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto'
          }`}
          aria-label={bookmark.favorite ? '取消星标' : '设为星标'}
        >
          <Star size={14} weight={bookmark.favorite ? 'fill' : 'regular'} />
        </button>
      </div>

      {/* Card Content */}
      <div className={compact ? 'p-3.5 space-y-2' : 'p-4 space-y-2.5'}>
        <h3 className="text-[14px] font-semibold tracking-[-0.015em] text-[#111214] leading-[1.42] line-clamp-2 group-hover:text-[#2563EB] transition-colors">
          {bookmark.title}
        </h3>

        {bookmark.author && (
          <div className="flex items-center gap-1 text-[11.5px] text-[#6B7280]">
            <User size={12} className="shrink-0 text-[#8E95A2]" />
            <span className="truncate">{bookmark.author}</span>
          </div>
        )}

        {bookmark.summary || bookmark.description ? (
          <p
            className={`text-[12.5px] text-[#5A606B] leading-[1.58] ${
              compact ? 'line-clamp-2' : 'line-clamp-3'
            }`}
          >
            {bookmark.aiGenerated && (
              <Sparkle
                size={12}
                weight="fill"
                className="inline-block mr-1 -mt-0.5 text-[#2563EB]"
                aria-label="AI 概要"
              />
            )}
            {bookmark.summary || bookmark.description}
          </p>
        ) : (
          <p className="text-[11.5px] text-[#9CA3AF] truncate">{bookmark.url}</p>
        )}

        {!compact && Array.isArray(bookmark.tags) && bookmark.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {bookmark.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="text-[11px] text-[#5A606B] bg-[#F3F4F6] px-2 py-0.5 rounded-full"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Footer: Favicon + Domain + Browser/Platform Badges + Category */}
        <div className="pt-2 border-t border-black/[0.045] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {bookmark.favicon && !faviconError ? (
              <img
                src={bookmark.favicon}
                alt=""
                loading="lazy"
                onError={() => setFaviconError(true)}
                className="w-3.5 h-3.5 rounded-[3px] shrink-0 object-contain"
              />
            ) : (
              <GlobeSimple size={14} className="text-[#8E95A2] shrink-0" />
            )}
            <span className="text-[11.5px] text-[#8E95A2] truncate">
              {platformMeta ? platformMeta.label : bookmark.domain || bookmark.siteName}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {bookmark.needsSourceCleanup && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/70">
                待清理
              </span>
            )}
            {hasChrome && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-[#F3F4F6] text-[#4B505A]">
                Chrome
              </span>
            )}
            {hasEdge && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-blue-50 text-[#2563EB]">
                Edge
              </span>
            )}
            <span className="text-[11px] font-medium text-[#3F444E] bg-[#F3F4F6]/90 px-2 py-0.5 rounded-full">
              {bookmark.category || '未分类'}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
