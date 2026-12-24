import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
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
  Browser,
  Camera,
} from '@phosphor-icons/react';
import { getHealthMeta, getImageProxyUrl, pickEditorialBg } from './healthMeta.js';
import { getPlatformMeta, needsProxyForImage } from './platformMeta.js';
import { acquirePreviewSlot } from '../../utils/previewQueue.js';

function isLocalhostLike(url) {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/i.test(url || '');
}

function isLoginWalledDomain(url) {
  return /(feishu\.cn|larksuite\.com|notion\.so|accounts\.google|login\.)/i.test(url || '');
}

function inferWaterfallAspect(bookmark) {
  if (bookmark.aspectHint) return bookmark.aspectHint;
  const raw = `${bookmark.domain || ''} ${bookmark.url || ''}`.toLowerCase();
  if (/(xiaohongshu|reddit|zhihu|feishu|notion|yuque|juejin|substack|medium|mp\.weixin)/i.test(raw)) {
    return 'portrait';
  }
  if (/(space\.bilibili|bilibili\.com\/list|twitter|x\.com|weibo|douyin|dribbble|behance|pinterest)/i.test(raw)) {
    return 'square';
  }
  return 'landscape';
}

export const BookmarkCard = memo(function BookmarkCard({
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
  const cardRef = useRef(null);
  const platformMeta = getPlatformMeta(bookmark.platform);
  const isChat =
    bookmark.itemType === 'chat' ||
    platformMeta?.id === 'gemini' ||
    platformMeta?.id === 'chatgpt' ||
    platformMeta?.id === 'muse' ||
    platformMeta?.id === 'doubao';
  const canAutoPreview = !isChat && /^https?:\/\//i.test(bookmark.url || '');

  const [inView, setInView] = useState(Boolean(bookmark.coverImage));
  const [slotReady, setSlotReady] = useState(Boolean(bookmark.coverImage));
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const [liveIframe, setLiveIframe] = useState(false);
  const releaseSlotRef = useRef(null);
  const retryTimerRef = useRef(null);

  const initialStage = useMemo(() => {
    if (bookmark.coverImage) {
      if (bookmark.coverImage.startsWith('/api/')) return 'preview';
      return needsProxyForImage(bookmark.coverImage) ? 'proxy' : 'direct';
    }
    return canAutoPreview ? 'preview' : 'none';
  }, [bookmark.coverImage, canAutoPreview]);

  const [imgStage, setImgStage] = useState(initialStage);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [faviconError, setFaviconError] = useState(false);

  useEffect(() => {
    setImgStage(initialStage);
    setImgLoaded(false);
    setRetryCount(0);
    if (bookmark.coverImage?.startsWith('/api/')) {
      setInView(true);
      setSlotReady(true);
    }
  }, [initialStage, bookmark.id, bookmark.coverImage]);

  useEffect(() => () => {
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
  }, []);

  // Lazy-trigger real webpage preview ONLY when card approaches viewport (saves CPU on 1000+ bookmarks!)
  useEffect(() => {
    if (inView || !canAutoPreview) return;
    const el = cardRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: '360px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView, canAutoPreview]);

  // Limit simultaneous /api/curio/preview requests to 4 so HTTP/1.1 sockets never jam!
  useEffect(() => {
    if (imgStage !== 'preview' || !inView) return;
    if (bookmark.coverImage?.startsWith('/api/') && refreshNonce === 0) {
      setSlotReady(true);
      return;
    }
    let active = true;
    const cancel = acquirePreviewSlot((release) => {
      if (!active) {
        release();
        return;
      }
      releaseSlotRef.current = release;
      setSlotReady(true);
    });
    return () => {
      active = false;
      cancel();
      if (releaseSlotRef.current) {
        releaseSlotRef.current();
        releaseSlotRef.current = null;
      }
    };
  }, [imgStage, inView, bookmark.coverImage, refreshNonce]);

  const finishSlot = () => {
    if (releaseSlotRef.current) {
      releaseSlotRef.current();
      releaseSlotRef.current = null;
    }
  };

  const health = getHealthMeta(bookmark.healthStatus);
  const isChecking = checkingId === bookmark.id;
  const sources = Array.isArray(bookmark.sources) ? bookmark.sources : [];
  const hasChrome = sources.includes('chrome');
  const hasEdge = sources.includes('edge');

  const previewUrl = useMemo(() => {
    // Use clean ID-only URL (no raw third-party tracking URLs in query string -> immune to ad-blockers & busts old 404 cache!)
    const qs = new URLSearchParams({
      id: bookmark.id,
      v: '2',
    });
    if (retryCount > 0) qs.set('r', String(retryCount));
    if (refreshNonce > 0) {
      qs.set('refresh', '1');
      qs.set('_t', String(refreshNonce));
    }
    return `/api/curio/preview?${qs.toString()}`;
  }, [bookmark.id, retryCount, refreshNonce]);

  const imgSrc = useMemo(() => {
    if (imgStage === 'direct') return bookmark.coverImage;
    if (imgStage === 'proxy') return getImageProxyUrl(bookmark.coverImage);
    if (imgStage === 'preview' && inView && slotReady) return previewUrl;
    return '';
  }, [imgStage, bookmark.coverImage, inView, slotReady, previewUrl]);

  const handleImgError = () => {
    finishSlot();
    if (imgStage === 'direct' && bookmark.coverImage && !bookmark.coverImage.startsWith('/api/')) {
      setImgStage('proxy');
    } else if (imgStage === 'proxy' && canAutoPreview) {
      setImgStage('preview');
      setInView(true);
    } else if (imgStage === 'preview' && retryCount === 0 && !isLocalhostLike(bookmark.url) && !isLoginWalledDomain(bookmark.url)) {
      // Auto-retry once after 1.5s in case server just restarted or network hiccupped
      retryTimerRef.current = setTimeout(() => {
        setRetryCount(1);
      }, 1500);
    } else {
      setImgStage('none');
    }
  };

  const handleRefreshPreview = (e) => {
    e.stopPropagation();
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    finishSlot();
    setLiveIframe(false);
    setImgLoaded(false);
    setRetryCount(0);
    setSlotReady(false);
    setInView(true);
    setImgStage('preview');
    setRefreshNonce(Date.now());
  };

  const healthPillText = (() => {
    if (isChecking) return '检测中…';
    if (bookmark.healthStatus === 'live') return bookmark.latencyMs ? `${bookmark.latencyMs}ms` : '可用';
    if (bookmark.healthStatus === 'redirect') return bookmark.httpStatus ? `${bookmark.httpStatus} 重定向` : '重定向';
    if (bookmark.healthStatus === 'dead') return bookmark.httpStatus ? `${bookmark.httpStatus} 失效` : '失效';
    if (bookmark.healthStatus === 'timeout') return '超时';
    return '待测';
  })();

  const aspectKind = inferWaterfallAspect(bookmark);
  const skeletonHeightClass = compact
    ? 'h-[132px]'
    : aspectKind === 'portrait'
      ? 'h-[235px]'
      : aspectKind === 'square'
        ? 'h-[195px]'
        : 'h-[162px]';

  const maxImgHeightClass = compact
    ? 'max-h-[210px]'
    : aspectKind === 'portrait'
      ? 'max-h-[360px]'
      : aspectKind === 'square'
        ? 'max-h-[290px]'
        : 'max-h-[230px]';

  return (
    <article
      ref={cardRef}
      onClick={() => {
        if (selectionMode) onToggleSelect?.(bookmark.id);
        else onSelect(bookmark);
      }}
      className={`group perf-card relative bg-white rounded-2xl border overflow-hidden cursor-pointer transition-all duration-200 ${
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
        className={`absolute top-2.5 left-2.5 z-20 w-6 h-6 rounded-full flex items-center justify-center border transition-all duration-150 cursor-pointer ${
          selected
            ? 'bg-[#2563EB] border-[#2563EB] text-white opacity-100 scale-100'
            : selectionMode
              ? 'bg-white/95 border-black/[0.2] text-transparent opacity-100'
              : 'bg-white/90 border-black/[0.15] text-transparent opacity-0 group-hover:opacity-100'
        }`}
      >
        <Check size={12} weight="bold" />
      </button>

      {/* Visual Webpage Preview Header (Live Iframe OR Real Webpage Screenshot/OG Waterfall!) */}
      {liveIframe ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative w-full h-[260px] bg-white border-b border-black/[0.06] overflow-hidden"
        >
          <div className="h-7 px-3 bg-[#F3F4F6] border-b border-black/[0.06] flex items-center justify-between text-[10.5px] font-mono text-[#6B7280]">
            <div className="flex items-center gap-1.5 truncate">
              <span className="w-2 h-2 rounded-full bg-rose-400" />
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span className="ml-1 truncate">{bookmark.domain || bookmark.url}</span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLiveIframe(false);
              }}
              className="px-2 py-0.5 rounded bg-white border border-black/[0.08] text-[#111214] font-sans text-[10.5px] font-semibold cursor-pointer hover:bg-[#111214] hover:text-white"
            >
              退出交互
            </button>
          </div>
          <div className="relative w-full h-[233px] overflow-hidden bg-white">
            <iframe
              title={bookmark.title}
              src={bookmark.finalUrl || bookmark.url}
              sandbox="allow-scripts allow-same-origin allow-forms"
              className="w-[200%] h-[200%] origin-top-left scale-50 border-0"
            />
          </div>
        </div>
      ) : imgStage !== 'none' && !isChat ? (
        <div className={`relative w-full bg-[#F3F4F6] border-b border-black/[0.05] overflow-hidden ${!imgLoaded ? skeletonHeightClass : ''}`}>
          {/* Subtle Mini Browser Top Bar */}
          <div className="h-6 px-2.5 bg-[#F7F8FA]/95 border-b border-black/[0.05] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 min-w-0 pl-0 group-hover:pl-6 transition-[padding] duration-150">
              <span className="w-1.5 h-1.5 rounded-full bg-black/15 shrink-0" />
              <span className="w-1.5 h-1.5 rounded-full bg-black/15 shrink-0" />
              <span className="w-1.5 h-1.5 rounded-full bg-black/15 shrink-0" />
              <span className="ml-1 text-[10px] font-mono text-[#78808F] truncate">
                {bookmark.domain || bookmark.siteName}
              </span>
            </div>
            {(bookmark.collectionName || bookmark.originalFolder) && (
              <span className="text-[10px] text-[#8E95A2] truncate max-w-[42%]">
                {bookmark.collectionName || bookmark.originalFolder}
              </span>
            )}
          </div>

          <div className={`relative w-full overflow-hidden bg-[#ECEEF2] ${!imgLoaded ? 'h-full' : ''}`}>
            {!imgLoaded && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#F3F4F6] via-[#EBEEF4] to-[#F3F4F6] animate-pulse">
                <GlobeSimple size={20} className="text-[#9CA3AF]" />
                <span className="text-[10.5px] font-medium text-[#8E95A2]">
                  {inView ? '正在生成网页预览…' : '等待加载预览'}
                </span>
              </div>
            )}
            {imgSrc && (
              <img
                src={imgSrc}
                alt={bookmark.title}
                decoding="async"
                onLoad={() => {
                  finishSlot();
                  setImgLoaded(true);
                }}
                onError={handleImgError}
                className={`w-full h-auto ${maxImgHeightClass} object-cover object-top block transition-all duration-300 ease-out group-hover:scale-[1.02] ${
                  imgLoaded ? 'opacity-100' : 'opacity-0'
                }`}
              />
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/35 to-transparent opacity-70 group-hover:opacity-90 transition-opacity" />

            <div className="absolute left-2.5 bottom-2.5 flex items-center gap-1.5">
              {platformMeta && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium backdrop-blur-md border shadow-xs ${platformMeta.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${platformMeta.dotClass}`} />
                  {platformMeta.label}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-medium backdrop-blur-md border shadow-xs tabular-nums ${health.pillOverlay}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${health.dotClass} ${isChecking ? 'animate-ping' : ''}`} />
                <span>{healthPillText}</span>
              </span>
            </div>
          </div>
        </div>
      ) : isChat ? (
        <div className="relative px-4 pt-3.5 pb-3 bg-gradient-to-br from-[#F4F7FF] via-[#F7F8FC] to-[#F1F3F8] border-b border-black/[0.045]">
          <div className={`flex items-center gap-1.5 pr-10 mb-2 transition-[padding] duration-150 ${selected || selectionMode ? 'pl-6' : 'group-hover:pl-6'}`}>
            {platformMeta && (
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium border ${platformMeta.badgeClass}`}>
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
          <div className="text-[11px] text-[#6B7280] truncate">{bookmark.collectionName || 'AI 对话知识存档'}</div>
        </div>
      ) : (
        /* Graceful Mini-Browser fallback when target page is offline / local service stopped */
        <div className={`relative bg-gradient-to-br ${pickEditorialBg(bookmark.domain || bookmark.id)} border-b border-black/[0.05] overflow-hidden`}>
          <div className="h-6 px-2.5 bg-white/75 border-b border-black/[0.05] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 min-w-0 pl-0 group-hover:pl-6 transition-[padding] duration-150">
              <span className="w-1.5 h-1.5 rounded-full bg-black/15 shrink-0" />
              <span className="w-1.5 h-1.5 rounded-full bg-black/15 shrink-0" />
              <span className="w-1.5 h-1.5 rounded-full bg-black/15 shrink-0" />
              <span className="ml-1 text-[10px] font-mono text-[#78808F] truncate">
                {bookmark.siteName || bookmark.domain}
              </span>
            </div>
            {(bookmark.collectionName || bookmark.originalFolder) && (
              <span className="text-[10px] text-[#8E95A2] truncate max-w-[42%]">
                {bookmark.collectionName || bookmark.originalFolder}
              </span>
            )}
          </div>
          <div className="px-4 py-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              {platformMeta && (
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium border ${platformMeta.badgeClass}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${platformMeta.dotClass}`} />
                  {platformMeta.label}
                </span>
              )}
              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-medium border tabular-nums ${health.badgeClass}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${health.dotClass} ${isChecking ? 'animate-ping' : ''}`} />
                <span>{healthPillText}</span>
              </span>
              <span className="text-[11px] text-[#6B7280] truncate">
                {isLocalhostLike(bookmark.url)
                  ? '本地端口未启动'
                  : isLoginWalledDomain(bookmark.url)
                    ? '私密文档需登录预览'
                    : '暂无预览截图'}
              </span>
            </div>
            {canAutoPreview && (
              <button
                type="button"
                onClick={handleRefreshPreview}
                className="shrink-0 text-[11px] font-medium px-2 py-0.5 rounded-full bg-white/90 hover:bg-white border border-black/[0.08] text-[#3F444E] hover:text-[#2563EB] inline-flex items-center gap-1 cursor-pointer"
              >
                <Camera size={11} weight="bold" />
                <span>重抓</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Hover Floating Quick Actions */}
      {!liveIframe && (
        <div className="absolute top-8 right-2 z-10 flex items-center gap-1">
          {canAutoPreview && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLiveIframe(true);
                }}
                title="在卡片内打开实时网页交互预览"
                className="w-7 h-7 rounded-full bg-white/92 text-[#3F444E] border border-black/[0.08] hover:bg-white hover:text-[#2563EB] backdrop-blur-md shadow-xs flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
                aria-label="实时网页预览"
              >
                <Browser size={13} weight="bold" />
              </button>
              <button
                type="button"
                onClick={handleRefreshPreview}
                title="重新抓取网页预览截图"
                className="w-7 h-7 rounded-full bg-white/92 text-[#3F444E] border border-black/[0.08] hover:bg-white hover:text-[#111214] backdrop-blur-md shadow-xs flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
                aria-label="刷新预览图"
              >
                <Camera size={13} weight="bold" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickAddTodo?.(bookmark);
            }}
            title="加入 Microsoft To Do 计划"
            className="w-7 h-7 rounded-full bg-white/92 text-[#3F444E] border border-black/[0.08] hover:bg-white hover:text-[#2563EB] backdrop-blur-md shadow-xs flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
            aria-label="加入待办计划"
          >
            <ListChecks size={13} weight="bold" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onQuickCheck(bookmark);
            }}
            title="重新检测链接可用性"
            className="w-7 h-7 rounded-full bg-white/92 text-[#3F444E] border border-black/[0.08] hover:bg-white hover:text-[#111214] backdrop-blur-md shadow-xs flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
            aria-label="重新测活"
          >
            <ArrowsClockwise size={13} className={isChecking ? 'animate-spin text-[#2563EB]' : ''} />
          </button>

          <a
            href={bookmark.finalUrl || bookmark.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            title={isChat ? '打开原对话' : '在新标签页打开'}
            className="w-7 h-7 rounded-full bg-white/92 text-[#3F444E] border border-black/[0.08] hover:bg-white hover:text-[#111214] backdrop-blur-md shadow-xs flex items-center justify-center transition-all duration-150 active:scale-95 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto"
            aria-label="打开原链接"
          >
            <ArrowUpRight size={13} weight="bold" />
          </a>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(bookmark);
            }}
            title={bookmark.favorite ? '取消星标' : '设为星标'}
            className={`w-7 h-7 rounded-full flex items-center justify-center backdrop-blur-md border shadow-xs transition-all duration-150 active:scale-95 cursor-pointer ${
              bookmark.favorite
                ? 'bg-[#111214] text-amber-300 border-[#111214] opacity-100'
                : 'bg-white/92 text-[#3F444E] border-black/[0.08] hover:bg-white hover:text-[#111214] opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto'
            }`}
            aria-label={bookmark.favorite ? '取消星标' : '设为星标'}
          >
            <Star size={13} weight={bookmark.favorite ? 'fill' : 'regular'} />
          </button>
        </div>
      )}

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
          <p className={`text-[12.5px] text-[#5A606B] leading-[1.58] ${compact ? 'line-clamp-2' : 'line-clamp-3'}`}>
            {bookmark.aiGenerated && (
              <Sparkle size={12} weight="fill" className="inline-block mr-1 -mt-0.5 text-[#2563EB]" aria-label="AI 概要" />
            )}
            {bookmark.summary || bookmark.description}
          </p>
        ) : (
          <p className="text-[11.5px] text-[#9CA3AF] truncate">{bookmark.url}</p>
        )}

        {!compact && Array.isArray(bookmark.tags) && bookmark.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {bookmark.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="text-[11px] text-[#5A606B] bg-[#F3F4F6] px-2 py-0.5 rounded-full">
                {tag}
              </span>
            ))}
          </div>
        )}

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
});
