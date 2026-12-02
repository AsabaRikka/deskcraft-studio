import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  ArrowUpRight,
  Star,
  Trash,
  ArrowsClockwise,
  Sparkle,
  LinkSimple,
  Check,
  Plus,
  GlobeSimple,
  Pulse,
  FolderSimple,
  ChatCircleText,
  User,
  ListChecks,
  FileMd,
  Broom,
  PaperPlaneTilt,
  CircleNotch,
} from '@phosphor-icons/react';
import {
  formatRelativeTime,
  getHealthMeta,
  getImageProxyUrl,
  pickEditorialBg,
} from './healthMeta.js';
import { getPlatformMeta, needsProxyForImage } from './platformMeta.js';

export function DetailDrawer({
  bookmark,
  categories,
  onClose,
  onUpdate,
  onDelete,
  onCheck,
  onEnrich,
  onFollowup,
  onAddTodo,
  onAddExtractedTasks,
  onSaveToMdNote,
}) {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [savedTip, setSavedTip] = useState(false);
  const [imgStage, setImgStage] = useState('none');
  const [notice, setNotice] = useState('');
  const [followupInput, setFollowupInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractedTasks, setExtractedTasks] = useState([]);

  useEffect(() => {
    if (!bookmark) return;
    setTitle(bookmark.title || '');
    setSummary(bookmark.summary || '');
    setCategory(bookmark.category || '未分类');
    setTags(Array.isArray(bookmark.tags) ? bookmark.tags : []);
    setNotes(bookmark.notes || '');
    setTagInput('');
    setImgStage(
      bookmark.coverImage
        ? bookmark.coverImage.startsWith('/api/')
          ? 'preview'
          : needsProxyForImage(bookmark.coverImage)
            ? 'proxy'
            : 'direct'
        : bookmark.itemType !== 'chat' && /^https?:\/\//i.test(bookmark.url || '')
          ? 'preview'
          : 'none'
    );
    setNotice('');
    setFollowupInput('');
    setExtractedTasks([]);
  }, [bookmark]);

  useEffect(() => {
    if (!bookmark) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [bookmark, onClose]);

  const handleSave = async () => {
    if (!bookmark) return;
    setSaving(true);
    try {
      await onUpdate(bookmark.id, {
        title: title.trim() || bookmark.title,
        summary: summary.trim(),
        category,
        tags,
        notes,
      });
      setSavedTip(true);
      setTimeout(() => setSavedTip(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleAddTag = (e) => {
    e.preventDefault();
    const cleaned = tagInput.replace(/^#/, '').trim();
    if (!cleaned) return;
    if (!tags.includes(cleaned)) {
      const next = [...tags, cleaned];
      setTags(next);
      onUpdate(bookmark.id, { tags: next });
    }
    setTagInput('');
  };

  const handleRemoveTag = (target) => {
    const next = tags.filter((t) => t !== target);
    setTags(next);
    onUpdate(bookmark.id, { tags: next });
  };

  const handleCheckNow = async () => {
    setChecking(true);
    setNotice('');
    try {
      await onCheck(bookmark.id);
    } finally {
      setChecking(false);
    }
  };

  const handleEnrichNow = async () => {
    setEnriching(true);
    setNotice('');
    try {
      const res = await onEnrich(bookmark.id);
      if (res?.aiWarning) {
        setNotice(res.aiWarning);
      }
    } finally {
      setEnriching(false);
    }
  };

  const handleAdoptRedirect = async () => {
    if (!bookmark?.finalUrl) return;
    await onUpdate(bookmark.id, { url: bookmark.finalUrl });
    await handleCheckNow();
  };

  const handleFollowupSubmit = async (e) => {
    e.preventDefault();
    if (!followupInput.trim() || !onFollowup) return;
    setAsking(true);
    setNotice('');
    try {
      await onFollowup(bookmark.id, { mode: 'chat', question: followupInput.trim() });
      setFollowupInput('');
    } catch (err) {
      setNotice(err?.message || '追问失败');
    } finally {
      setAsking(false);
    }
  };

  const handleExtractTasks = async () => {
    if (!onFollowup) return;
    setExtracting(true);
    setNotice('');
    try {
      const res = await onFollowup(bookmark.id, { mode: 'extract-tasks' });
      setExtractedTasks(res?.tasks || []);
    } catch (err) {
      setNotice(err?.message || '拆解行动清单失败');
    } finally {
      setExtracting(false);
    }
  };

  const imgSrc =
    bookmark && imgStage === 'direct'
      ? bookmark.coverImage
      : bookmark && imgStage === 'proxy'
        ? getImageProxyUrl(bookmark.coverImage)
        : bookmark && imgStage === 'preview'
          ? `/api/curio/preview?id=${encodeURIComponent(bookmark.id)}&url=${encodeURIComponent(bookmark.finalUrl || bookmark.url || '')}`
          : '';

  const health = getHealthMeta(bookmark?.healthStatus);

  return (
    <AnimatePresence>
      {bookmark && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/22 backdrop-blur-[2px]"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            className="relative z-10 w-full max-w-[520px] h-full bg-white border-l border-black/[0.07] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header toolbar */}
            <div className="h-[62px] px-5 border-b border-black/[0.06] flex items-center justify-between gap-2 shrink-0 bg-white">
              <div className="flex items-center gap-2 min-w-0">
                {bookmark.favicon ? (
                  <img
                    src={bookmark.favicon}
                    alt=""
                    className="w-4 h-4 rounded-xs object-contain shrink-0"
                  />
                ) : (
                  <GlobeSimple size={16} className="text-[#8E95A2] shrink-0" />
                )}
                <span className="text-[13px] text-[#5A606B] truncate font-medium">
                  {bookmark.domain || bookmark.siteName}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpdate(bookmark.id, { favorite: !bookmark.favorite })}
                  className={`h-8 px-2.5 rounded-full text-[12px] font-medium border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    bookmark.favorite
                      ? 'bg-[#111214] text-amber-300 border-[#111214]'
                      : 'bg-white text-[#4B505A] border-black/[0.08] hover:bg-[#F3F4F6]'
                  }`}
                >
                  <Star size={13} weight={bookmark.favorite ? 'fill' : 'regular'} />
                  <span>{bookmark.favorite ? '已星标' : '星标'}</span>
                </button>

                <a
                  href={bookmark.finalUrl || bookmark.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-full bg-[#111214] text-white text-[12px] font-medium hover:bg-[#23252A] inline-flex items-center gap-1 transition-colors"
                >
                  <span>{bookmark.itemType === 'chat' ? '继续原对话' : '访问网页'}</span>
                  <ArrowUpRight size={13} weight="bold" />
                </a>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-8 h-8 rounded-full text-[#5A606B] hover:bg-black/[0.05] flex items-center justify-center cursor-pointer"
                  aria-label="关闭详情"
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
              {/* Quick Operational Action Strip */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAddTodo?.(bookmark)}
                  className="h-8.5 px-3 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ListChecks size={14} weight="bold" />
                  <span>加入 To Do 计划</span>
                </button>

                <button
                  type="button"
                  disabled={extracting}
                  onClick={handleExtractTasks}
                  className="h-8.5 px-3 rounded-full bg-white border border-black/[0.09] hover:bg-[#F3F4F6] text-[#111214] text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {extracting ? (
                    <CircleNotch size={13} className="animate-spin text-[#2563EB]" />
                  ) : (
                    <Sparkle size={13} weight="fill" className="text-[#2563EB]" />
                  )}
                  <span>{extracting ? '拆解中…' : 'AI 拆解待办'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSaveToMdNote?.(bookmark)}
                  className="h-8.5 px-3 rounded-full bg-white border border-black/[0.09] hover:bg-[#F3F4F6] text-[#111214] text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FileMd size={14} className="text-[#2563EB]" />
                  <span>存入 MD 笔记</span>
                </button>

                <a
                  href={`/api/bookmarks/${bookmark.id}/export-md`}
                  className="h-8.5 px-3 rounded-full bg-white border border-black/[0.09] hover:bg-[#F3F4F6] text-[#111214] text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <FileMd size={14} />
                  <span>下载 .md</span>
                </a>

                <button
                  type="button"
                  onClick={() =>
                    onUpdate(bookmark.id, { needsSourceCleanup: !bookmark.needsSourceCleanup })
                  }
                  className={`h-8.5 px-3 rounded-full text-[12px] font-medium border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    bookmark.needsSourceCleanup
                      ? 'bg-amber-50 text-amber-800 border-amber-300/80'
                      : 'bg-white text-[#5A606B] border-black/[0.09] hover:bg-[#F3F4F6]'
                  }`}
                >
                  <Broom size={13} />
                  <span>{bookmark.needsSourceCleanup ? '已标待清理' : '原平台待清理'}</span>
                </button>
              </div>

              {/* Extracted Actionable Tasks Preview */}
              {extractedTasks.length > 0 && (
                <div className="rounded-2xl border border-blue-200/80 bg-blue-50/55 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-[#111214] flex items-center gap-1.5">
                      <ListChecks size={15} weight="bold" className="text-[#2563EB]" />
                      已拆解 {extractedTasks.length} 条可执行待办
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await onAddExtractedTasks?.(bookmark, extractedTasks);
                        setExtractedTasks([]);
                      }}
                      className="h-7.5 px-3 rounded-full bg-[#111214] text-white text-[11.5px] font-medium hover:bg-[#23252A] cursor-pointer"
                    >
                      全部发送到 To Do
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {extractedTasks.map((t, i) => (
                      <div
                        key={i}
                        className="flex items-start justify-between gap-2 bg-white rounded-xl px-3 py-2 border border-black/[0.06]"
                      >
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-medium text-[#111214]">{t.title}</div>
                          {t.body && <div className="text-[11.5px] text-[#6B7280] mt-0.5">{t.body}</div>}
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await onAddExtractedTasks?.(bookmark, [t]);
                            setExtractedTasks((prev) => prev.filter((_, idx) => idx !== i));
                          }}
                          className="shrink-0 h-7 px-2.5 rounded-full bg-[#F3F4F6] hover:bg-[#111214] hover:text-white text-[11px] font-medium text-[#111214] cursor-pointer"
                        >
                          + 加入
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Cover preview */}
              {imgSrc ? (
                <div className="rounded-2xl overflow-hidden border border-black/[0.06] bg-[#F3F4F6]">
                  <img
                    src={imgSrc}
                    alt={bookmark.title}
                    onError={() => {
                      if (imgStage === 'direct') setImgStage('proxy');
                      else setImgStage('none');
                    }}
                    className="w-full max-h-[260px] object-cover block"
                  />
                </div>
              ) : (
                <div
                  className={`rounded-2xl p-5 border border-black/[0.05] bg-gradient-to-br ${pickEditorialBg(
                    bookmark.domain || bookmark.id
                  )}`}
                >
                  <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#78808F]">
                    {bookmark.siteName || bookmark.domain}
                  </div>
                  <div className="mt-1.5 text-[16px] font-semibold text-[#111214] leading-snug">
                    {bookmark.title}
                  </div>
                </div>
              )}

              {/* Link Health Telemetry Card */}
              <div className="rounded-2xl border border-black/[0.06] bg-[#FAFAFA] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Pulse size={15} weight="bold" className="text-[#4B505A]" />
                    <span className="text-[12.5px] font-semibold text-[#111214]">链接状态检测</span>
                  </div>
                  <button
                    type="button"
                    disabled={checking}
                    onClick={handleCheckNow}
                    className="text-[12px] font-medium text-[#2563EB] hover:text-[#1D4ED8] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <ArrowsClockwise size={13} className={checking ? 'animate-spin' : ''} />
                    <span>{checking ? '检测中…' : '重新测活'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium border ${health.badgeClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${health.dotClass}`} />
                    {health.label}
                    {bookmark.httpStatus ? ` · HTTP ${bookmark.httpStatus}` : ''}
                  </span>

                  {bookmark.latencyMs != null && (
                    <span className="px-2.5 py-1 rounded-full bg-white border border-black/[0.06] text-[#4B505A] tabular-nums">
                      延迟 {bookmark.latencyMs} ms
                    </span>
                  )}

                  <span className="text-[#8E95A2] ml-auto text-[11.5px]">
                    检测于 {formatRelativeTime(bookmark.checkedAt)}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 text-[12px] text-[#5A606B] break-all bg-white px-3 py-2 rounded-xl border border-black/[0.05]">
                  <LinkSimple size={13} className="shrink-0 text-[#8E95A2]" />
                  <span>{bookmark.url}</span>
                </div>

                {bookmark.healthStatus === 'redirect' &&
                  bookmark.finalUrl &&
                  bookmark.finalUrl !== bookmark.url && (
                    <div className="flex items-center justify-between gap-2 text-[12px] bg-amber-50/70 border border-amber-200/70 px-3 py-2 rounded-xl">
                      <span className="text-amber-800 truncate">
                        跳转至：{bookmark.finalUrl}
                      </span>
                      <button
                        type="button"
                        onClick={handleAdoptRedirect}
                        className="shrink-0 text-[11.5px] font-medium text-amber-900 bg-white px-2.5 py-1 rounded-full border border-amber-300/70 hover:bg-amber-100/60 cursor-pointer"
                      >
                        更新为新地址
                      </button>
                    </div>
                  )}

                {bookmark.errorMessage && (
                  <div className="text-[12px] text-rose-600">{bookmark.errorMessage}</div>
                )}
              </div>

              {/* AI Summary & Highlights */}
              <div className="rounded-2xl border border-black/[0.06] bg-white p-4 space-y-3 shadow-[0_1px_2px_rgba(17,18,20,0.03)]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkle size={15} weight="fill" className="text-[#2563EB]" />
                    <span className="text-[12.5px] font-semibold text-[#111214]">链接概要</span>
                    <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#5A606B]">
                      {bookmark.aiGenerated ? 'AI 提炼' : '本地摘要'}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={enriching}
                    onClick={handleEnrichNow}
                    className="text-[12px] font-medium text-[#2563EB] hover:text-[#1D4ED8] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <ArrowsClockwise size={13} className={enriching ? 'animate-spin' : ''} />
                    <span>{enriching ? '提炼中…' : '重新抓取并提炼'}</span>
                  </button>
                </div>

                {notice && (
                  <div className="text-[11.5px] text-amber-700 bg-amber-50 border border-amber-200/70 px-3 py-1.5 rounded-lg">
                    {notice}
                  </div>
                )}

                <textarea
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  rows={3}
                  placeholder="暂无概要，点击右上角自动抓取提炼，或直接在此编辑…"
                  className="w-full rounded-xl bg-[#FAFAFA] border border-black/[0.07] px-3 py-2.5 text-[13px] text-[#2A2D34] leading-relaxed focus:outline-none focus:bg-white focus:border-[#2563EB] focus:ring-3 focus:ring-[#2563EB]/10 resize-none"
                />

                {Array.isArray(bookmark.highlights) && bookmark.highlights.length > 0 && (
                  <div className="pt-1 space-y-1.5">
                    <div className="text-[11.5px] font-medium text-[#8E95A2]">核心看点</div>
                    <ul className="space-y-1.5">
                      {bookmark.highlights.map((h, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 text-[12.5px] text-[#4B505A] leading-relaxed"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] mt-2 shrink-0" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* AI Chat Transcript & Interactive Follow-up */}
              <div className="rounded-2xl border border-black/[0.06] bg-[#FAFAFA] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <ChatCircleText size={15} weight="fill" className="text-[#2563EB]" />
                    <span className="text-[12.5px] font-semibold text-[#111214]">
                      {bookmark.messages?.length ? '对话记录与继续追问' : '基于此收藏追问 AI'}
                    </span>
                    {getPlatformMeta(bookmark.platform) && (
                      <span
                        className={`text-[10.5px] px-2 py-0.5 rounded-full border ${
                          getPlatformMeta(bookmark.platform).badgeClass
                        }`}
                      >
                        {getPlatformMeta(bookmark.platform).label}
                      </span>
                    )}
                  </div>
                  {bookmark.messages?.length > 0 && (
                    <span className="text-[11.5px] text-[#8E95A2] tabular-nums">
                      共 {bookmark.messageCount || bookmark.messages.length} 条
                    </span>
                  )}
                </div>

                {Array.isArray(bookmark.messages) && bookmark.messages.length > 0 && (
                  <div className="max-h-[280px] overflow-y-auto space-y-2.5 pr-1">
                    {bookmark.messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl px-3.5 py-2.5 text-[12.5px] leading-relaxed whitespace-pre-wrap break-words ${
                          m.role === 'user'
                            ? 'bg-[#111214] text-white ml-6'
                            : 'bg-white text-[#2A2D34] border border-black/[0.06] mr-4'
                        }`}
                      >
                        <div
                          className={`text-[10px] font-medium mb-1 ${
                            m.role === 'user' ? 'text-white/60' : 'text-[#2563EB]'
                          }`}
                        >
                          {m.role === 'user'
                            ? '我'
                            : getPlatformMeta(bookmark.platform)?.label || 'Curio AI'}
                        </div>
                        {m.text}
                      </div>
                    ))}
                  </div>
                )}

                <form onSubmit={handleFollowupSubmit} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={followupInput}
                    onChange={(e) => setFollowupInput(e.target.value)}
                    placeholder="基于这段内容继续提问、让 AI 总结或延伸思路…"
                    className="flex-1 h-9.5 px-3 rounded-xl bg-white border border-black/[0.09] text-[12.5px] text-[#111214] focus:outline-none focus:border-[#2563EB]"
                  />
                  <button
                    type="submit"
                    disabled={asking || !followupInput.trim()}
                    className="h-9.5 px-3.5 rounded-xl bg-[#111214] hover:bg-[#23252A] text-white text-[12px] font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {asking ? (
                      <CircleNotch size={13} className="animate-spin" />
                    ) : (
                      <PaperPlaneTilt size={13} weight="fill" />
                    )}
                    <span>追问</span>
                  </button>
                </form>
              </div>

              {/* Author metadata if present */}
              {bookmark.author && (
                <div className="flex items-center gap-2 text-[12.5px] text-[#4B505A] px-1">
                  <User size={14} className="text-[#8E95A2]" />
                  <span>创作者：</span>
                  <strong className="font-medium text-[#111214]">{bookmark.author}</strong>
                </div>
              )}

              {/* Editable Metadata */}
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-[#5A606B]">书签标题</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[#FAFAFA] border border-black/[0.08] text-[13.5px] text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB] focus:ring-3 focus:ring-[#2563EB]/10"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-[12px] font-medium text-[#5A606B]">
                      虚拟分类 <span className="text-[10.5px] font-normal text-emerald-700">（仅前端 · 不改浏览器）</span>
                    </label>
                    <select
                      value={category}
                      onChange={(e) => {
                        setCategory(e.target.value);
                        onUpdate(bookmark.id, { category: e.target.value });
                      }}
                      className="w-full h-10 px-3 rounded-xl bg-[#FAFAFA] border border-black/[0.08] text-[13px] text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB]"
                    >
                      {[...new Set([...categories, '未分类', category])].filter(Boolean).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[12px] font-medium text-[#5A606B]">浏览器真实文件夹（原目录）</label>
                    <div className="h-10 px-3 rounded-xl bg-[#FAFAFA] border border-black/[0.06] text-[12.5px] text-[#6B7280] flex items-center gap-1.5 truncate">
                      {bookmark.sources?.includes('chrome') && (
                        <span className="text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-black/[0.06] text-[#111214] shrink-0">
                          Chrome
                        </span>
                      )}
                      {bookmark.sources?.includes('edge') && (
                        <span className="text-[10.5px] font-medium px-1.5 py-0.5 rounded bg-blue-50 text-[#2563EB] shrink-0">
                          Edge
                        </span>
                      )}
                      <FolderSimple size={14} className="shrink-0 text-[#8E95A2]" />
                      <span className="truncate">{bookmark.originalFolder || '书签栏根目录'}</span>
                    </div>
                  </div>
                </div>

                {/* Tags */}
                <div className="space-y-2">
                  <label className="block text-[12px] font-medium text-[#5A606B]">标签</label>
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F3F4F6] text-[12px] text-[#3F444E]"
                      >
                        <span>{tag}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(tag)}
                          className="text-[#8E95A2] hover:text-[#111214] cursor-pointer"
                          aria-label={`移除标签 ${tag}`}
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                  <form onSubmit={handleAddTag} className="flex gap-2">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      placeholder="输入标签后回车添加…"
                      className="flex-1 h-9 px-3 rounded-xl bg-[#FAFAFA] border border-black/[0.08] text-[12.5px] text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB]"
                    />
                    <button
                      type="submit"
                      className="h-9 px-3 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111214] text-[12.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={13} />
                      添加
                    </button>
                  </form>
                </div>

                {/* Personal Notes */}
                <div className="space-y-1.5">
                  <label className="block text-[12px] font-medium text-[#5A606B]">个人备注</label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={3}
                    placeholder="记录为什么收藏这个链接，或你的灵感笔记…"
                    className="w-full rounded-xl bg-[#FAFAFA] border border-black/[0.08] px-3 py-2.5 text-[13px] text-[#111214] leading-relaxed focus:outline-none focus:bg-white focus:border-[#2563EB] focus:ring-3 focus:ring-[#2563EB]/10 resize-none"
                  />
                </div>
              </div>
            </div>

            {/* Footer actions */}
            <div className="px-5 py-3.5 border-t border-black/[0.06] bg-white flex items-center justify-between gap-3 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  await onDelete(bookmark.id);
                  onClose();
                }}
                className="h-9.5 px-3.5 rounded-full text-[13px] font-medium text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash size={15} />
                <span>删除书签</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="h-9.5 px-5 rounded-full bg-[#111214] text-white text-[13px] font-medium hover:bg-[#23252A] active:scale-[0.98] inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
              >
                {savedTip ? (
                  <>
                    <Check size={15} weight="bold" className="text-emerald-400" />
                    <span>已保存</span>
                  </>
                ) : (
                  <span>{saving ? '保存中…' : '保存修改'}</span>
                )}
              </button>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
