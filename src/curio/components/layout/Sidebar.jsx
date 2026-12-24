import React from 'react';
import {
  SquaresFour,
  Star,
  Sparkle,
  Pulse,
  SlidersHorizontal,
  FolderSimple,
  X,
  ArrowsLeftRight,
  Browsers,
  PlayCircle,
  ChatCircleText,
  ListChecks,
  Broom,
  NotePencil,
  FileMd,
  CalendarBlank,
} from '@phosphor-icons/react';
import { MEDIA_PLATFORMS, CHAT_PLATFORMS } from '../gallery/platformMeta.js';
import { SuiteSwitcher } from '../../../components/layout/SuiteSwitcher.tsx';

export function Sidebar({
  open,
  onClose,
  workspaceMode,
  onSelectWorkspace,
  openTodoCount,
  stickiesCount = 0,
  mdNotesCount = 0,
  eventsCount = 0,
  msTodoConnected,
  stats,
  categories,
  activeView,
  onSelectView,
  activeSource,
  onSelectSource,
  activePlatform,
  onSelectPlatform,
  activeCategory,
  onSelectCategory,
  activeHealth,
  onSelectHealth,
  aiEnabled,
  syncStatus,
  classifyMode,
  onSelectClassifyMode,
  onOpenRealBrowser,
  onOpenSync,
  onOpenSettings,
  onSwitchSuite,
}) {
  const activeSuite = workspaceMode === 'gallery' ? 'gallery' : 'workspace';
  const deadTotal = (stats?.byHealth?.dead || 0) + (stats?.byHealth?.timeout || 0);
  const chromeInfo = syncStatus?.browsers?.find((b) => b.id === 'chrome');
  const edgeInfo = syncStatus?.browsers?.find((b) => b.id === 'edge');
  const pendingCount = syncStatus?.pendingOps?.length || 0;
  const anyBridgeOnline = Boolean(chromeInfo?.bridgeOnline || edgeInfo?.bridgeOnline);
  const anyLocalConnected = Boolean(
    syncStatus?.syncConfig?.connections?.chrome?.enabled ||
      syncStatus?.syncConfig?.connections?.edge?.enabled
  );

  const navItemClass = (isActive) =>
    `w-full flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-xl text-[13px] transition-all duration-150 cursor-pointer select-none ${
      isActive
        ? 'bg-[#111214] text-white font-medium shadow-[0_2px_10px_-2px_rgba(17,18,20,0.22)]'
        : 'text-[#4B505A] hover:bg-black/[0.04] hover:text-[#111214]'
    }`;

  const countClass = (isActive) =>
    `text-[11px] tabular-nums px-1.5 py-0.5 rounded-full ${
      isActive ? 'bg-white/15 text-white/90' : 'text-[#8E95A2]'
    }`;

  const isVirtual = classifyMode !== 'real';

  const isAllClean =
    isVirtual &&
    activeView === 'all' &&
    activeSource === 'all' &&
    !activePlatform &&
    !activeCategory &&
    activeHealth === 'all';

  const resetAllFilters = () => {
    onSelectWorkspace('gallery');
    onSelectClassifyMode?.('virtual');
    onSelectView('all');
    onSelectSource('all');
    onSelectPlatform(null);
    onSelectCategory(null);
    onSelectHealth('all');
    onClose?.();
  };

  const enterGallery = () => {
    if (workspaceMode !== 'gallery') onSelectWorkspace('gallery');
  };

  const content = (
    <div className="flex flex-col h-full bg-white border-r border-black/[0.06]">
      {/* Brand header */}
      <div className="h-[68px] px-5 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={resetAllFilters}
          className="flex items-center gap-2.5 text-left group cursor-pointer"
        >
          <div className="w-8 h-8 rounded-xl bg-[#111214] flex items-center justify-center shadow-xs group-hover:scale-[0.97] transition-transform">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="5" height="6.5" rx="1.4" fill="#FFFFFF" />
              <rect x="9" y="2" width="5" height="4" rx="1.4" fill="#FFFFFF" fillOpacity="0.55" />
              <rect x="2" y="10.5" width="5" height="3.5" rx="1.4" fill="#FFFFFF" fillOpacity="0.55" />
              <rect x="9" y="8" width="5" height="6" rx="1.4" fill="#FFFFFF" />
            </svg>
          </div>
          <div>
            <div className="text-[15px] font-semibold tracking-[-0.02em] text-[#111214] leading-tight">
              {activeSuite === 'workspace' ? '效率工作台' : 'Curio'}
            </div>
            <div className="text-[11px] text-[#8E95A2] leading-tight mt-0.5">
              {activeSuite === 'workspace' ? '计划 · 便签 · 笔记 · 日历' : '全平台知识画廊'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={onClose}
          className="lg:hidden p-1.5 rounded-lg text-[#5A606B] hover:bg-black/[0.05] cursor-pointer"
          aria-label="关闭侧边栏"
        >
          <X size={18} />
        </button>
      </div>

      {/* Top 3-Pillar Switcher: 1. 效率 (计划/便签/笔记/日历) | 2. 桌面 | 3. 画廊 */}
      <SuiteSwitcher activeSuite={activeSuite} onSwitchSuite={onSwitchSuite} variant="curio" />

      {/* Scrollable navigation: Clean Pillar-Scoped Sidebar */}
      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-4">
        {activeSuite === 'workspace' ? (
          <div className="space-y-4 pt-1">
            <div>
              <div className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#8E95A2]">
                日常与知识效率
              </div>
              <div className="space-y-1">
                {[
                  {
                    id: 'todo',
                    label: '计划与待办',
                    desc: msTodoConnected ? 'Microsoft To Do 已同步' : '每日清单与任务',
                    Icon: ListChecks,
                    count: openTodoCount,
                    accent: msTodoConnected ? 'text-emerald-600' : 'text-[#2563EB]',
                  },
                  {
                    id: 'stickies',
                    label: '灵感便签',
                    desc: '随手速记与彩色便签墙',
                    Icon: NotePencil,
                    count: stickiesCount,
                    accent: 'text-amber-600',
                  },
                  {
                    id: 'markdown',
                    label: 'Markdown 笔记',
                    desc: '深度写作与双栏预览',
                    Icon: FileMd,
                    count: mdNotesCount,
                    accent: 'text-teal-600',
                  },
                  {
                    id: 'calendar',
                    label: '日程日历',
                    desc: '月历视图与日程规划',
                    Icon: CalendarBlank,
                    count: eventsCount,
                    accent: 'text-rose-600',
                  },
                ].map(({ id, label, desc, Icon, count, accent }) => {
                  const active = workspaceMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        onSelectWorkspace(id);
                        onClose?.();
                      }}
                      className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left transition-all cursor-pointer select-none ${
                        active
                          ? 'bg-[#111214] text-white shadow-[0_2px_10px_-2px_rgba(17,18,20,0.22)]'
                          : 'text-[#2A2D34] hover:bg-black/[0.04]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          size={18}
                          weight={active ? 'fill' : 'duotone'}
                          className={active ? 'text-white shrink-0' : `${accent} shrink-0`}
                        />
                        <span className="min-w-0">
                          <span className="block text-[13.5px] font-semibold leading-tight truncate">
                            {label}
                          </span>
                          <span
                            className={`block text-[11px] leading-tight mt-0.5 truncate ${
                              active ? 'text-white/65' : 'text-[#8E95A2]'
                            }`}
                          >
                            {desc}
                          </span>
                        </span>
                      </span>
                      <span className={countClass(active)}>{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <>
        {/* Primary Views */}
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={resetAllFilters}
            className={navItemClass(workspaceMode === 'gallery' && isAllClean)}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <SquaresFour
                size={16}
                weight={workspaceMode === 'gallery' && isAllClean ? 'fill' : 'regular'}
              />
              <span className="truncate">全部收藏</span>
            </span>
            <span className={countClass(workspaceMode === 'gallery' && isAllClean)}>
              {stats?.total ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              enterGallery();
              onSelectClassifyMode?.('virtual');
              onSelectView('favorites');
              onSelectSource('all');
              onSelectPlatform(null);
              onSelectCategory(null);
              onSelectHealth('all');
              onClose?.();
            }}
            className={navItemClass(workspaceMode === 'gallery' && isVirtual && activeView === 'favorites')}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Star
                size={16}
                weight={workspaceMode === 'gallery' && isVirtual && activeView === 'favorites' ? 'fill' : 'regular'}
              />
              <span className="truncate">星标精选</span>
            </span>
            <span className={countClass(workspaceMode === 'gallery' && isVirtual && activeView === 'favorites')}>
              {stats?.favorites ?? 0}
            </span>
          </button>

          {(stats?.needsCleanup || 0) > 0 && (
            <button
              type="button"
              onClick={() => {
                enterGallery();
                onSelectClassifyMode?.('virtual');
                onSelectView('cleanup');
                onSelectSource('all');
                onSelectPlatform(null);
                onSelectCategory(null);
                onSelectHealth('all');
                onClose?.();
              }}
              className={navItemClass(workspaceMode === 'gallery' && isVirtual && activeView === 'cleanup')}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Broom size={16} className={isVirtual && activeView === 'cleanup' ? 'text-white' : 'text-amber-600'} />
                <span className="truncate">原平台待清理</span>
              </span>
              <span className={countClass(workspaceMode === 'gallery' && isVirtual && activeView === 'cleanup')}>
                {stats.needsCleanup}
              </span>
            </button>
          )}
        </div>

        {/* Browser Bookmarks */}
        <div>
          <div className="px-3 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#8E95A2] tracking-[0.04em] flex items-center gap-1.5">
              <Browsers size={12} weight="bold" />
              真实浏览器收藏夹
            </span>
            <button
              type="button"
              onClick={() => {
                onOpenSync('browsers');
                onClose?.();
              }}
              className="text-[11px] text-[#2563EB] hover:text-[#1D4ED8] font-medium cursor-pointer"
            >
              同步
            </button>
          </div>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                enterGallery();
                onOpenRealBrowser?.(activeSource === 'edge' ? 'edge' : 'chrome');
                onClose?.();
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 mb-1 rounded-xl text-[12.5px] font-semibold transition-all cursor-pointer border ${
                workspaceMode === 'gallery' && classifyMode === 'real'
                  ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                  : 'bg-blue-50/70 text-[#1D4ED8] border-blue-200/70 hover:bg-blue-100/70'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <FolderSimple size={15} weight="duotone" />
                <span className="truncate">真实分类整理（直改浏览器）</span>
              </span>
            </button>
            {[
              {
                key: 'chrome',
                label: 'Google Chrome',
                count: stats?.bySource?.chrome || 0,
                online: chromeInfo?.bridgeOnline,
                connected: Boolean(syncStatus?.syncConfig?.connections?.chrome?.enabled),
              },
              {
                key: 'edge',
                label: 'Microsoft Edge',
                count: stats?.bySource?.edge || 0,
                online: edgeInfo?.bridgeOnline,
                connected: Boolean(syncStatus?.syncConfig?.connections?.edge?.enabled),
              },
              {
                key: 'both',
                label: '双端共有',
                count: stats?.bySource?.both || 0,
                online: false,
                connected: false,
              },
            ].map((item) => {
              const isActive = isVirtual && activeSource === item.key && !activePlatform;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    enterGallery();
                    if (!isVirtual && (item.key === 'chrome' || item.key === 'edge')) {
                      onOpenRealBrowser?.(item.key);
                      onClose?.();
                      return;
                    }
                    onSelectClassifyMode?.('virtual');
                    onSelectView('all');
                    onSelectPlatform(null);
                    onSelectSource(isActive ? 'all' : item.key);
                    onClose?.();
                  }}
                  className={navItemClass(isActive)}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {item.key === 'both' ? (
                      <ArrowsLeftRight size={14} className="shrink-0" />
                    ) : (
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          item.online
                            ? 'bg-[#2563EB]'
                            : item.connected
                              ? 'bg-emerald-500'
                              : 'bg-zinc-300'
                        }`}
                      />
                    )}
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className={countClass(isActive)}>{item.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Media Favorites (Bilibili / Xiaohongshu / Douyin) */}
        <div>
          <div className="px-3 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#8E95A2] tracking-[0.04em] flex items-center gap-1.5">
              <PlayCircle size={12} weight="bold" />
              内容平台收藏
            </span>
            <button
              type="button"
              onClick={() => {
                onOpenSync('media');
                onClose?.();
              }}
              className="text-[11px] text-[#2563EB] hover:text-[#1D4ED8] font-medium cursor-pointer"
            >
              接入
            </button>
          </div>
          <div className="space-y-0.5">
            {MEDIA_PLATFORMS.map((p) => {
              const isActive = isVirtual && activePlatform === p.id;
              const count = stats?.byPlatform?.[p.id] || 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    enterGallery();
                    onSelectClassifyMode?.('virtual');
                    onSelectView('all');
                    onSelectSource('all');
                    onSelectPlatform(isActive ? null : p.id);
                    onClose?.();
                  }}
                  className={navItemClass(isActive)}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${p.dotClass}`} />
                    <span className="truncate">{p.label}收藏夹</span>
                  </span>
                  <span className={countClass(isActive)}>{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* AI Chat History (Gemini / ChatGPT / MuseAI / Doubao) */}
        <div>
          <div className="px-3 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#8E95A2] tracking-[0.04em] flex items-center gap-1.5">
              <ChatCircleText size={12} weight="bold" className="text-[#2563EB]" />
              AI 对话记录
            </span>
            <button
              type="button"
              onClick={() => {
                onOpenSync('chats');
                onClose?.();
              }}
              className="text-[11px] text-[#2563EB] hover:text-[#1D4ED8] font-medium cursor-pointer"
            >
              导入
            </button>
          </div>
          <div className="space-y-0.5">
            {CHAT_PLATFORMS.map((p) => {
              const isActive = isVirtual && activePlatform === p.id;
              const count = stats?.byPlatform?.[p.id] || 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    enterGallery();
                    onSelectClassifyMode?.('virtual');
                    onSelectView('all');
                    onSelectSource('all');
                    onSelectPlatform(isActive ? null : p.id);
                    onClose?.();
                  }}
                  className={navItemClass(isActive)}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${p.dotClass}`} />
                    <span className="truncate">{p.label}</span>
                  </span>
                  <span className={countClass(isActive)}>{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Virtual Smart Categories (Web-Only, Never Modifies Browser Folders!) */}
        <div>
          <div className="px-3 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#8E95A2] tracking-[0.04em] flex items-center gap-1.5">
              <Sparkle size={12} weight="fill" className="text-emerald-600" />
              虚拟分类
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 font-medium">
              不改浏览器
            </span>
          </div>
          <div className="space-y-0.5">
            {categories.map((cat) => {
              const isActive = classifyMode === 'virtual' && activeCategory === cat;
              const count = stats?.byCategory?.[cat] || 0;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    enterGallery();
                    onSelectClassifyMode?.('virtual');
                    onSelectView('all');
                    onSelectCategory(isActive ? null : cat);
                    onClose?.();
                  }}
                  className={navItemClass(isActive)}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <FolderSimple size={15} weight={isActive ? 'fill' : 'regular'} />
                    <span className="truncate">{cat}</span>
                  </span>
                  <span className={countClass(isActive)}>{count}</span>
                </button>
              );
            })}

            {(stats?.byCategory?.['未分类'] || 0) > 0 && (
              <button
                type="button"
                onClick={() => {
                  enterGallery();
                  onSelectClassifyMode?.('virtual');
                  onSelectView('all');
                  onSelectCategory(isVirtual && activeCategory === '未分类' ? null : '未分类');
                  onClose?.();
                }}
                className={navItemClass(isVirtual && activeCategory === '未分类')}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <FolderSimple size={15} />
                  <span className="truncate">未分类</span>
                </span>
                <span className={countClass(isVirtual && activeCategory === '未分类')}>
                  {stats?.byCategory?.['未分类'] || 0}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Link Health Filter */}
        <div>
          <div className="px-3 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium text-[#8E95A2] tracking-[0.04em] flex items-center gap-1.5">
              <Pulse size={12} weight="bold" />
              链接体检
            </span>
          </div>
          <div className="space-y-0.5">
            {[
              { key: 'live', label: '正常可用', count: stats?.byHealth?.live || 0, dot: 'bg-emerald-500' },
              { key: 'redirect', label: '已重定向', count: stats?.byHealth?.redirect || 0, dot: 'bg-amber-500' },
              { key: 'dead', label: '失效 / 超时', count: deadTotal, dot: 'bg-rose-500' },
              { key: 'unchecked', label: '待检测', count: stats?.byHealth?.unchecked || 0, dot: 'bg-zinc-300' },
            ].map(({ key, label, count, dot }) => {
              const isActive = isVirtual && activeHealth === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    enterGallery();
                    onSelectClassifyMode?.('virtual');
                    onSelectView('all');
                    onSelectHealth(isActive ? 'all' : key);
                    onClose?.();
                  }}
                  className={navItemClass(isActive)}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
                    <span className="truncate">{label}</span>
                  </span>
                  <span
                    className={`text-[11px] tabular-nums px-1.5 py-0.5 rounded-full ${
                      isActive
                        ? 'bg-white/15 text-white/90'
                        : key === 'dead' && count > 0
                          ? 'bg-rose-50 text-rose-600 font-medium'
                          : 'text-[#8E95A2]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
          </>
        )}
      </div>

      {/* Bottom utility actions */}
      <div className="p-3 border-t border-black/[0.06] space-y-1 shrink-0 bg-white">
        {activeSuite === 'gallery' && (
        <button
          type="button"
          onClick={() => {
            onOpenSync('browsers');
            onClose?.();
          }}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] text-[#111214] font-medium hover:bg-black/[0.04] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <ArrowsLeftRight size={16} className="text-[#2563EB] shrink-0" />
            <span className="truncate whitespace-nowrap">多平台同步中心</span>
          </span>
          {pendingCount > 0 ? (
            <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200/80 tabular-nums shrink-0">
              待写回 {pendingCount}
            </span>
          ) : (
            <span
              className={`inline-flex items-center gap-1 text-[10.5px] px-2 py-0.5 rounded-full border shrink-0 ${
                anyBridgeOnline
                  ? 'bg-blue-50 text-[#2563EB] border-blue-200/70'
                  : anyLocalConnected
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70'
                    : 'bg-zinc-100 text-[#6B7280] border-black/[0.05]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  anyBridgeOnline
                    ? 'bg-[#2563EB]'
                    : anyLocalConnected
                      ? 'bg-emerald-500'
                      : 'bg-zinc-400'
                }`}
              />
              {anyBridgeOnline ? '扩展在线' : anyLocalConnected ? '已直连' : '配置'}
            </span>
          )}
        </button>
        )}

        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onClose?.();
          }}
          className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] text-[#4B505A] hover:bg-black/[0.04] hover:text-[#111214] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal size={16} className="shrink-0" />
            <span className="truncate whitespace-nowrap">AI 引擎与设置</span>
          </span>
          <span
            className={`inline-flex items-center gap-1 text-[10.5px] px-2 py-0.5 rounded-full border shrink-0 ${
              aiEnabled
                ? 'bg-blue-50 text-[#2563EB] border-blue-200/70'
                : 'bg-zinc-100 text-[#6B7280] border-black/[0.05]'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${aiEnabled ? 'bg-[#2563EB]' : 'bg-zinc-400'}`} />
            {aiEnabled ? 'AI 已启用' : '本地模式'}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[258px] shrink-0 h-dvh sticky top-0 z-20">
        {content}
      </aside>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/25 backdrop-blur-[2px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <div className="relative w-[276px] max-w-[85vw] h-full shadow-2xl z-10">
            {content}
          </div>
        </div>
      )}
    </>
  );
}
