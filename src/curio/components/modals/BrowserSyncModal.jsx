import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ArrowsClockwise,
  ArrowsLeftRight,
  CloudArrowUp,
  Copy,
  Check,
  PuzzlePiece,
  WarningCircle,
  CheckCircle,
  UploadSimple,
  CircleNotch,
  FolderOpen,
  Browsers,
  PlayCircle,
  ChatCircleText,
  ArrowUpRight,
  FileArrowUp,
} from '@phosphor-icons/react';
import { formatRelativeTime } from '../gallery/healthMeta.js';
import { MEDIA_PLATFORMS, CHAT_PLATFORMS } from '../gallery/platformMeta.js';

function BrowserMark({ id }) {
  if (id === 'chrome') {
    return (
      <div className="w-9 h-9 rounded-xl bg-[#F3F4F6] border border-black/[0.06] flex items-center justify-center shrink-0">
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="10" fill="#EA4335" />
          <path d="M12 7h9.2A10 10 0 0 1 12 22l4.3-7.5A5 5 0 0 0 12 7z" fill="#FBBC05" />
          <path d="M12 22A10 10 0 0 1 3.3 7l4.4 7.5A5 5 0 0 0 12 17v5z" fill="#34A853" />
          <circle cx="12" cy="12" r="4.6" fill="#FFFFFF" />
          <circle cx="12" cy="12" r="3.6" fill="#4285F4" />
        </svg>
      </div>
    );
  }
  return (
    <div className="w-9 h-9 rounded-xl bg-[#F3F4F6] border border-black/[0.06] flex items-center justify-center shrink-0">
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <defs>
          <linearGradient id="edgeG" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0C59A4" />
            <stop offset="55%" stopColor="#1B9CE2" />
            <stop offset="100%" stopColor="#35D07F" />
          </linearGradient>
        </defs>
        <path
          d="M21.2 14.3c-.6 3.7-3.8 6.9-8.1 7.4-4.7.5-9.1-2.2-10.5-6.6-1.5-4.7.9-9.8 5.4-11.8 4.4-1.9 9.7-.3 12.1 3.8.8 1.4 1.1 3 .9 4.5-.2 1.2-1.2 2.2-2.5 2.2H11c.2 1.8 1.8 3.2 3.8 3.2 1.5 0 2.9-.5 4-1.3.9-.6 2.6-2.3 2.4-1.4z"
          fill="url(#edgeG)"
        />
      </svg>
    </div>
  );
}

export function BrowserSyncModal({
  open,
  initialTab = 'browsers',
  syncStatus,
  stats,
  onClose,
  onRefreshStatus,
  onUpdateConfig,
  onPull,
  onPush,
  onAlign,
  onPullBilibiliPublic,
  onImportChatFile,
  onOpenManualImport,
}) {
  const [tab, setTab] = useState(initialTab);
  const [busyKey, setBusyKey] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [copied, setCopied] = useState(false);

  // Media tab state (Bilibili public favlist)
  const [biliInput, setBiliInput] = useState('');

  // Chat tab state (ChatGPT / Gemini export import)
  const [chatPlatformHint, setChatPlatformHint] = useState('auto');
  const chatFileRef = useRef(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab || 'browsers');
      setFeedback(null);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const browsers = syncStatus?.browsers || [];
  const syncConfig = syncStatus?.syncConfig || { connections: {}, syncEditsBack: true };
  const pendingOps = syncStatus?.pendingOps || [];
  const extensionPath = syncStatus?.extensionPath || '';

  const runAction = async (key, fn) => {
    setBusyKey(key);
    setFeedback(null);
    try {
      const msg = await fn();
      if (msg) setFeedback({ ok: true, text: msg });
    } catch (err) {
      setFeedback({ ok: false, text: err?.message || '操作失败' });
    } finally {
      setBusyKey('');
    }
  };

  const handleCopyPath = async () => {
    if (!extensionPath) return;
    try {
      await navigator.clipboard.writeText(extensionPath);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleBiliPull = (e) => {
    e.preventDefault();
    if (!biliInput.trim()) return;
    runAction('bili-public', async () => {
      const res = await onPullBilibiliPublic(biliInput.trim());
      setBiliInput('');
      return `已同步 B站公开收藏夹「${res.folderTitle}」：共拉取 ${res.fetched} 条（新增 ${res.addedCount}，更新 ${res.updatedCount}）`;
    });
  };

  const handleChatUpload = (file) => {
    if (!file) return;
    runAction('import-chat', async () => {
      const res = await onImportChatFile(file, chatPlatformHint);
      return `对话导入完成：解析 ${res.parsed} 条对话（新增 ${res.addedCount}，更新 ${res.updatedCount}），已自动分类并提炼概要`;
    });
  };

  const tabButton = (id, label, Icon) => {
    const active = tab === id;
    return (
      <button
        type="button"
        onClick={() => {
          setTab(id);
          setFeedback(null);
        }}
        className={`h-9 px-3.5 rounded-full text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
          active
            ? 'bg-[#111214] text-white shadow-xs'
            : 'text-[#5A606B] hover:text-[#111214] hover:bg-black/[0.04]'
        }`}
      >
        <Icon size={14} weight={active ? 'fill' : 'regular'} />
        <span>{label}</span>
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/25 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative z-10 w-full max-w-[780px] max-h-[90dvh] bg-white rounded-2xl border border-black/[0.08] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-[16px] font-semibold text-[#111214] tracking-[-0.015em]">
              多平台同步与接入中心
            </h2>
            <p className="text-[12px] text-[#8E95A2] mt-0.5">
              统一接入 Chrome / Edge、B站 / 小红书 / 抖音收藏夹，以及 Gemini / ChatGPT / MuseAI / 豆包对话
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full text-[#5A606B] hover:bg-black/[0.05] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="关闭同步中心"
          >
            <X size={17} />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="px-6 py-2.5 border-b border-black/[0.05] bg-[#FAFAFA] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar shrink-0">
          <div className="flex items-center gap-1.5">
            {tabButton('browsers', 'Chrome / Edge', Browsers)}
            {tabButton('media', 'B站 / 小红书 / 抖音', PlayCircle)}
            {tabButton('chats', 'AI 对话记录 (4平台)', ChatCircleText)}
          </div>

          {tab === 'browsers' && (
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={() =>
                runAction('pull-all', async () => {
                  const res = await onPull('all');
                  const cAdd = res?.result?.chrome?.addedCount ?? 0;
                  const eAdd = res?.result?.edge?.addedCount ?? 0;
                  return `双端同步完成（Chrome 新增 ${cAdd}，Edge 新增 ${eAdd}）`;
                })
              }
              className="h-8.5 px-3 rounded-full bg-white border border-black/[0.1] hover:bg-[#F3F4F6] text-[#111214] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
            >
              <ArrowsClockwise size={13} className={busyKey === 'pull-all' ? 'animate-spin' : ''} />
              <span>立即拉取双端</span>
            </button>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {feedback && (
            <div
              className={`rounded-xl px-4 py-3 text-[12.5px] flex items-start gap-2.5 border ${
                feedback.ok
                  ? 'bg-emerald-50/75 text-emerald-900 border-emerald-200/80'
                  : 'bg-amber-50/85 text-amber-950 border-amber-200/80'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle size={17} weight="fill" className="text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <WarningCircle size={17} weight="fill" className="text-amber-600 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{feedback.text}</span>
            </div>
          )}

          {/* TAB 1: Chrome & Edge */}
          {tab === 'browsers' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {browsers.map((b) => {
                  const conn = syncConfig.connections?.[b.id] || {
                    enabled: false,
                    profile: b.profiles?.[0]?.profile || 'Default',
                    autoWatch: true,
                  };
                  const browserOps = pendingOps.filter((o) => o.browser === b.id);
                  const selectedProfile =
                    b.profiles.find((p) => p.profile === conn.profile) || b.profiles[0];

                  return (
                    <div
                      key={b.id}
                      className="rounded-2xl border border-black/[0.07] bg-[#FAFAFA] p-4 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <BrowserMark id={b.id} />
                            <div>
                              <div className="text-[14px] font-semibold text-[#111214] leading-tight">
                                {b.name}
                              </div>
                              <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                {b.bridgeOnline ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-blue-50 text-[#2563EB] border border-blue-200/80">
                                    <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] animate-pulse" />
                                    实时双向扩展在线
                                  </span>
                                ) : conn.enabled && b.installed ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                    本地直连监听中
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium bg-zinc-100 text-zinc-500 border border-black/[0.06]">
                                    {b.installed ? '未启用' : '未检测到安装'}
                                  </span>
                                )}
                                {b.installed && (
                                  <span className="text-[10.5px] text-[#8E95A2]">
                                    {b.running ? '运行中' : '已关闭'}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {b.installed && (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={conn.enabled}
                              onClick={() =>
                                runAction(`toggle-${b.id}`, async () => {
                                  await onUpdateConfig({
                                    connections: {
                                      [b.id]: {
                                        ...conn,
                                        enabled: !conn.enabled,
                                        profile: conn.profile || b.profiles[0]?.profile || 'Default',
                                      },
                                    },
                                  });
                                  if (!conn.enabled) {
                                    await onPull(b.id, conn.profile || b.profiles[0]?.profile);
                                    return `已连接并同步 ${b.name} 收藏夹`;
                                  }
                                  return `已暂停 ${b.name} 自动同步`;
                                })
                              }
                              className={`w-10 h-5.5 rounded-full transition-colors relative shrink-0 cursor-pointer ${
                                conn.enabled ? 'bg-[#111214]' : 'bg-zinc-300'
                              }`}
                            >
                              <span
                                className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform absolute top-[3px] ${
                                  conn.enabled ? 'translate-x-[21px]' : 'translate-x-[3px]'
                                }`}
                              />
                            </button>
                          )}
                        </div>

                        {b.installed && b.profiles.length > 0 && (
                          <div className="space-y-2">
                            <select
                              value={conn.profile || b.profiles[0].profile}
                              onChange={(e) =>
                                runAction(`profile-${b.id}`, async () => {
                                  const nextProfile = e.target.value;
                                  await onUpdateConfig({
                                    connections: {
                                      [b.id]: { ...conn, enabled: true, profile: nextProfile },
                                    },
                                  });
                                  await onPull(b.id, nextProfile);
                                  return `已切换至 ${b.name} (${nextProfile}) 并完成拉取`;
                                })
                              }
                              className="w-full h-9 px-3 rounded-xl bg-white border border-black/[0.08] text-[12.5px] text-[#111214] focus:outline-none focus:border-[#2563EB]"
                            >
                              {b.profiles.map((p) => (
                                <option key={p.profile} value={p.profile}>
                                  档案：{p.displayName} ({p.bookmarkCount} 条书签)
                                </option>
                              ))}
                            </select>

                            <div className="flex items-center justify-between text-[11.5px] text-[#6B7280] px-0.5">
                              <span>
                                本地收藏夹：
                                <strong className="text-[#111214] tabular-nums">
                                  {selectedProfile?.bookmarkCount ?? 0}
                                </strong>{' '}
                                条
                              </span>
                              <span>
                                {b.lastSync?.syncedAt
                                  ? `同步于 ${formatRelativeTime(b.lastSync.syncedAt)}`
                                  : '等待首次同步'}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>

                      {b.installed && (
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-black/[0.05]">
                          <button
                            type="button"
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              runAction(`pull-${b.id}`, async () => {
                                const res = await onPull(b.id, conn.profile);
                                const info = res?.result?.[b.id];
                                return `${b.name} 拉取完成：共 ${info?.totalInBrowser ?? 0} 条，新增 ${info?.addedCount ?? 0} 条`;
                              })
                            }
                            className="h-8.5 px-3 rounded-xl bg-white border border-black/[0.09] hover:bg-[#F3F4F6] text-[12px] font-medium text-[#111214] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <ArrowsClockwise
                              size={13}
                              className={busyKey === `pull-${b.id}` ? 'animate-spin' : ''}
                            />
                            <span>拉取最新</span>
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              runAction(`push-${b.id}`, async () => {
                                const res = await onPush({
                                  browser: b.id,
                                  organizeByCategory: browserOps.length === 0,
                                });
                                return res?.result?.message || `已同步写回 ${b.name}`;
                              })
                            }
                            className="h-8.5 px-3 rounded-xl bg-white border border-black/[0.09] hover:bg-[#F3F4F6] text-[12px] font-medium text-[#111214] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {busyKey === `push-${b.id}` ? (
                              <CircleNotch size={13} className="animate-spin" />
                            ) : (
                              <CloudArrowUp size={14} className="text-[#2563EB]" />
                            )}
                            <span>
                              {browserOps.length > 0
                                ? `写回变更 (${browserOps.length})`
                                : '回写智能分类'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl border border-black/[0.06] bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
                    <ArrowsLeftRight size={16} weight="bold" />
                  </div>
                  <div>
                    <div className="text-[13px] font-semibold text-[#111214]">
                      Chrome ↔ Edge 跨浏览器书签互通
                    </div>
                    <div className="text-[11.5px] text-[#8E95A2] mt-0.5">
                      把一端独有的收藏一键加入另一端同步队列
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={() =>
                      runAction('align-edge', async () => {
                        const res = await onAlign({ sourceBrowser: 'chrome', targetBrowser: 'edge' });
                        return res.queuedCount > 0
                          ? `已将 Chrome 独有的 ${res.queuedCount} 条书签加入 Edge 同步队列`
                          : 'Edge 已包含全部 Chrome 书签';
                      })
                    }
                    className="h-8.5 px-3 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[12px] font-medium text-[#111214] cursor-pointer"
                  >
                    Chrome → Edge
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    onClick={() =>
                      runAction('align-chrome', async () => {
                        const res = await onAlign({ sourceBrowser: 'edge', targetBrowser: 'chrome' });
                        return res.queuedCount > 0
                          ? `已将 Edge 独有的 ${res.queuedCount} 条书签加入 Chrome 同步队列`
                          : 'Chrome 已包含全部 Edge 书签';
                      })
                    }
                    className="h-8.5 px-3 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[12px] font-medium text-[#111214] cursor-pointer"
                  >
                    Edge → Chrome
                  </button>
                </div>
              </div>
            </>
          )}

          {/* TAB 2: Media Favorites (Bilibili / Xiaohongshu / Douyin) */}
          {tab === 'media' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {MEDIA_PLATFORMS.map((p) => {
                  const count = stats?.byPlatform?.[p.id] || 0;
                  return (
                    <div
                      key={p.id}
                      className="rounded-2xl border border-black/[0.07] bg-[#FAFAFA] p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[#111214]">
                            <span className={`w-2.5 h-2.5 rounded-full ${p.dotClass}`} />
                            {p.fullLabel}
                          </span>
                          <span className="text-[11.5px] font-medium text-[#5A606B] tabular-nums bg-white px-2 py-0.5 rounded-full border border-black/[0.06]">
                            {count} 条
                          </span>
                        </div>
                        <p className="text-[12px] text-[#6B7280] leading-relaxed mt-2">
                          {p.hint}
                        </p>
                      </div>

                      <a
                        href={p.launchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8.5 px-3 rounded-xl bg-white border border-black/[0.09] hover:bg-[#F3F4F6] text-[12px] font-medium text-[#111214] inline-flex items-center justify-center gap-1.5"
                      >
                        <span>打开收藏页去同步</span>
                        <ArrowUpRight size={13} weight="bold" />
                      </a>
                    </div>
                  );
                })}
              </div>

              {/* Direct Bilibili Public Favlist Pull */}
              <div className="rounded-2xl border border-black/[0.07] bg-white p-4 space-y-3">
                <div>
                  <div className="text-[13.5px] font-semibold text-[#111214]">
                    B站公开收藏夹免插件直连拉取
                  </div>
                  <p className="text-[12px] text-[#8E95A2] mt-0.5">
                    粘贴任意 B站公开收藏夹链接（含 <code className="px-1 rounded bg-[#F3F4F6]">fid=数字</code>）或直接输入收藏夹 ID，一键拉取视频封面、UP主和简介；私密收藏夹请直接在页面用下方扩展一键同步。
                  </p>
                </div>

                <form onSubmit={handleBiliPull} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={biliInput}
                    onChange={(e) => setBiliInput(e.target.value)}
                    placeholder="https://space.bilibili.com/.../favlist?fid=123456789 或纯数字 ID"
                    className="flex-1 h-10 px-3.5 rounded-xl bg-[#FAFAFA] border border-black/[0.09] text-[13px] text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB]"
                  />
                  <button
                    type="submit"
                    disabled={busyKey === 'bili-public' || !biliInput.trim()}
                    className="h-10 px-5 rounded-xl bg-[#111214] hover:bg-[#23252A] text-white text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {busyKey === 'bili-public' ? (
                      <CircleNotch size={14} className="animate-spin" />
                    ) : (
                      <ArrowsClockwise size={14} />
                    )}
                    <span>拉取收藏夹</span>
                  </button>
                </form>
              </div>
            </>
          )}

          {/* TAB 3: AI Chats (Gemini / ChatGPT / MuseAI / Doubao) */}
          {tab === 'chats' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {CHAT_PLATFORMS.map((p) => {
                  const count = stats?.byPlatform?.[p.id] || 0;
                  return (
                    <div
                      key={p.id}
                      className="rounded-2xl border border-black/[0.07] bg-[#FAFAFA] p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-[14px] font-semibold text-[#111214]">
                            <span className={`w-2.5 h-2.5 rounded-full ${p.dotClass}`} />
                            {p.fullLabel}
                          </span>
                          <span className="text-[11.5px] font-medium text-[#5A606B] tabular-nums bg-white px-2 py-0.5 rounded-full border border-black/[0.06]">
                            {count} 条
                          </span>
                        </div>
                        <p className="text-[12px] text-[#6B7280] leading-relaxed mt-1.5">
                          {p.hint}
                        </p>
                      </div>

                      <a
                        href={p.launchUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8.5 px-3 rounded-xl bg-white border border-black/[0.09] hover:bg-[#F3F4F6] text-[12px] font-medium text-[#111214] inline-flex items-center justify-center gap-1.5"
                      >
                        <span>打开 {p.label} 页面同步</span>
                        <ArrowUpRight size={13} weight="bold" />
                      </a>
                    </div>
                  );
                })}
              </div>

              {/* Official Export Package Import (ChatGPT conversations.json / Gemini Takeout) */}
              <div className="rounded-2xl border border-black/[0.07] bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[13.5px] font-semibold text-[#111214]">
                      官方历史对话导出包全量导入
                    </div>
                    <p className="text-[12px] text-[#8E95A2] mt-0.5">
                      支持 ChatGPT 官方 <code className="px-1 rounded bg-[#F3F4F6]">conversations.json</code>、Google Gemini Takeout（JSON/HTML）以及标准对话 JSON
                    </p>
                  </div>

                  <select
                    value={chatPlatformHint}
                    onChange={(e) => setChatPlatformHint(e.target.value)}
                    className="h-8.5 px-3 rounded-full bg-[#FAFAFA] border border-black/[0.08] text-[12px] text-[#111214] focus:outline-none"
                  >
                    <option value="auto">自动识别平台</option>
                    <option value="chatgpt">指定为 ChatGPT</option>
                    <option value="gemini">指定为 Gemini</option>
                    <option value="muse">指定为 MuseAI</option>
                    <option value="doubao">指定为 豆包</option>
                  </select>
                </div>

                <div
                  onClick={() => chatFileRef.current?.click()}
                  className="rounded-xl border-2 border-dashed border-black/[0.1] bg-[#FAFAFA] hover:border-black/[0.2] hover:bg-[#F3F4F6]/70 px-4 py-6 text-center cursor-pointer transition-all"
                >
                  <input
                    ref={chatFileRef}
                    type="file"
                    accept=".json,.html,.htm"
                    className="hidden"
                    onChange={(e) => {
                      handleChatUpload(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[#111214]">
                    {busyKey === 'import-chat' ? (
                      <CircleNotch size={18} className="animate-spin text-[#2563EB]" />
                    ) : (
                      <FileArrowUp size={18} className="text-[#2563EB]" />
                    )}
                    <span>
                      {busyKey === 'import-chat'
                        ? '正在解析历史对话并自动提炼概要…'
                        : '点击选择 conversations.json / Takeout 对话导出文件'}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-[#8E95A2] mt-1">
                    导入后保留每轮 Q&amp;A 全文，支持搜索与详情抽屉阅读，并可一键跳回原对话
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Shared Companion Extension Banner (works across all 3 tabs!) */}
          <div className="rounded-2xl border border-black/[0.07] bg-[#FAFAFA] p-4 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#111214] text-white flex items-center justify-center shrink-0 mt-0.5">
                <PuzzlePiece size={16} weight="fill" />
              </div>
              <div>
                <div className="text-[13px] font-semibold text-[#111214]">
                  一个扩展搞定全平台：Chrome/Edge 实时双向同步 + 7 大平台页面一键采集
                </div>
                <p className="text-[12px] text-[#5A606B] leading-relaxed mt-0.5">
                  在 Chrome / Edge 加载下方扩展目录后，打开 <strong>B站、小红书、抖音收藏夹</strong> 或 <strong>Gemini、ChatGPT、MuseAI、豆包对话页</strong>，点右上角 Curio 扩展里的「同步当前页面」即可一键把当前页列表/对话收进 Curio，零风控且保留封面与原文。
                </p>
              </div>
            </div>

            {extensionPath && (
              <div className="flex items-center gap-2 bg-white border border-black/[0.08] rounded-xl px-3 py-2">
                <FolderOpen size={15} className="text-[#8E95A2] shrink-0" />
                <code className="text-[12px] text-[#111214] flex-1 truncate font-mono">
                  {extensionPath}
                </code>
                <button
                  type="button"
                  onClick={handleCopyPath}
                  className="h-7.5 px-3 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[11.5px] font-medium text-[#111214] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check size={13} className="text-emerald-600" />
                      已复制
                    </>
                  ) : (
                    <>
                      <Copy size={13} />
                      复制路径
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="text-[11.5px] text-[#6B7280] leading-relaxed">
              打开 <code className="px-1 py-0.5 rounded bg-black/[0.05] text-[#111214]">chrome://extensions</code> 或{' '}
              <code className="px-1 py-0.5 rounded bg-black/[0.05] text-[#111214]">edge://extensions</code> → 打开「开发者模式」→「加载已解压的扩展程序」选择上方目录（如之前已加载，点击扩展卡片的刷新图标即可更新到 7 平台采集版）。
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-black/[0.06] bg-white flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenManualImport();
            }}
            className="text-[12.5px] text-[#5A606B] hover:text-[#111214] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UploadSimple size={14} />
            <span>手动导入书签 HTML</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefreshStatus}
              className="h-9 px-3.5 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[12.5px] font-medium text-[#111214] cursor-pointer"
            >
              刷新状态
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-5 rounded-full bg-[#111214] text-white text-[12.5px] font-medium hover:bg-[#23252A] cursor-pointer"
            >
              完成
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
