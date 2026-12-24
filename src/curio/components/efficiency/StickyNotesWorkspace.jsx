import React, { useMemo, useState } from 'react';
import {
  PushPin,
  Trash,
  Plus,
  MagnifyingGlass,
  FileMd,
  ListChecks,
  Check,
  X,
} from '@phosphor-icons/react';
import { formatRelativeTime } from '../gallery/healthMeta.js';

const STICKY_COLORS = [
  { id: 'white', label: '纯白', bg: 'bg-white', border: 'border-black/[0.07]', dot: 'bg-white border border-black/20' },
  { id: 'sky', label: '晴空', bg: 'bg-[#F0F6FF]', border: 'border-blue-200/70', dot: 'bg-blue-200' },
  { id: 'sage', label: '青苔', bg: 'bg-[#F1F8F4]', border: 'border-emerald-200/70', dot: 'bg-emerald-200' },
  { id: 'amber', label: '暖杏', bg: 'bg-[#FFF9ED]', border: 'border-amber-200/70', dot: 'bg-amber-200' },
  { id: 'rose', label: '淡绯', bg: 'bg-[#FFF3F5]', border: 'border-rose-200/70', dot: 'bg-rose-200' },
];

function getColorMeta(id) {
  return STICKY_COLORS.find((c) => c.id === id) || STICKY_COLORS[0];
}

export function StickyNotesWorkspace({
  stickies,
  onCreate,
  onUpdate,
  onDelete,
  onPromoteToMd,
  onSendToTodo,
}) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [color, setColor] = useState('white');
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({ title: '', content: '' });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = stickies.filter((s) => {
      if (!q) return true;
      return `${s.title || ''} ${s.content || ''} ${(s.tags || []).join(' ')}`
        .toLowerCase()
        .includes(q);
    });
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
    });
  }, [stickies, query]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim() && !content.trim()) return;
    await onCreate({
      title: title.trim() || '随手便签',
      content: content.trim(),
      color,
    });
    setTitle('');
    setContent('');
    setColor('white');
  };

  const startEdit = (note) => {
    setEditingId(note.id);
    setEditDraft({ title: note.title || '', content: note.content || '' });
  };

  const saveEdit = async (id) => {
    await onUpdate(id, {
      title: editDraft.title.trim() || '随手便签',
      content: editDraft.content,
    });
    setEditingId(null);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-baseline gap-3">
            <h1 className="text-[26px] font-semibold tracking-[-0.025em] text-[#111214]">
              便签记事本
            </h1>
            <span className="text-[13px] text-[#8E95A2] tabular-nums">{filtered.length} 张</span>
          </div>
          <p className="text-[12.5px] text-[#8E95A2] mt-0.5">
            轻量速记碎片灵感与备忘，可随时一键升级为 Markdown 长笔记或转入待办计划
          </p>
        </div>

        <div className="relative w-full sm:w-[260px]">
          <MagnifyingGlass
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8E95A2]"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索便签内容…"
            className="w-full h-9.5 pl-9 pr-3 rounded-full bg-white border border-black/[0.08] text-[13px] focus:outline-none focus:border-[#2563EB]"
          />
        </div>
      </div>

      {/* Quick Sticky Composer */}
      <form
        onSubmit={handleCreate}
        className={`rounded-2xl border p-4 shadow-[0_2px_12px_-4px_rgba(17,18,20,0.06)] transition-colors space-y-2.5 ${
          getColorMeta(color).bg
        } ${getColorMeta(color).border}`}
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="便签标题（可选）"
          className="w-full bg-transparent text-[14.5px] font-semibold text-[#111214] placeholder:text-[#8E95A2] focus:outline-none"
        />
        <textarea
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="随手记下一段灵感、待查资料或临时备忘…"
          className="w-full bg-transparent text-[13.5px] text-[#2A2D34] placeholder:text-[#8E95A2] leading-relaxed focus:outline-none resize-none"
        />
        <div className="pt-2 border-t border-black/[0.05] flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {STICKY_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={c.label}
                onClick={() => setColor(c.id)}
                className={`w-5.5 h-5.5 rounded-full transition-transform cursor-pointer ${c.dot} ${
                  color === c.id ? 'ring-2 ring-[#111214] ring-offset-2 scale-105' : 'hover:scale-105'
                }`}
              />
            ))}
          </div>

          <button
            type="submit"
            disabled={!title.trim() && !content.trim()}
            className="h-9 px-4 rounded-full bg-[#111214] hover:bg-[#23252A] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Plus size={14} weight="bold" />
            <span>贴上便签</span>
          </button>
        </div>
      </form>

      {/* Sticky Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-black/[0.06] py-16 text-center text-[13.5px] text-[#8E95A2]">
          暂无便签，在上方随手记一条吧。
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 items-start">
          {filtered.map((note) => {
            const cm = getColorMeta(note.color);
            const isEditing = editingId === note.id;

            return (
              <div
                key={note.id}
                className={`group rounded-2xl border p-4 flex flex-col gap-3 transition-all shadow-[0_1px_2px_rgba(17,18,20,0.03),0_8px_22px_-14px_rgba(17,18,20,0.09)] hover:shadow-[0_12px_28px_-14px_rgba(17,18,20,0.14)] ${cm.bg} ${cm.border}`}
              >
                {isEditing ? (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      value={editDraft.title}
                      onChange={(e) => setEditDraft((p) => ({ ...p, title: e.target.value }))}
                      className="w-full bg-white/80 rounded-lg px-2.5 py-1.5 text-[14px] font-semibold text-[#111214] border border-black/[0.08] focus:outline-none focus:border-[#2563EB]"
                    />
                    <textarea
                      rows={5}
                      value={editDraft.content}
                      onChange={(e) => setEditDraft((p) => ({ ...p, content: e.target.value }))}
                      className="w-full bg-white/80 rounded-lg px-2.5 py-2 text-[13px] text-[#2A2D34] leading-relaxed border border-black/[0.08] focus:outline-none focus:border-[#2563EB] resize-y"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="h-7.5 px-3 rounded-full bg-white border border-black/[0.08] text-[12px] text-[#5A606B] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X size={12} />
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => saveEdit(note.id)}
                        className="h-7.5 px-3 rounded-full bg-[#111214] text-white text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check size={12} weight="bold" />
                        保存
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <h3
                        onClick={() => startEdit(note)}
                        className="text-[14.5px] font-semibold text-[#111214] leading-snug cursor-pointer"
                      >
                        {note.title || '随手便签'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onUpdate(note.id, { pinned: !note.pinned })}
                        title={note.pinned ? '取消置顶' : '置顶便签'}
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          note.pinned
                            ? 'bg-[#111214] text-white'
                            : 'text-[#8E95A2] opacity-0 group-hover:opacity-100 hover:bg-black/[0.06] hover:text-[#111214]'
                        }`}
                      >
                        <PushPin size={13} weight={note.pinned ? 'fill' : 'regular'} />
                      </button>
                    </div>

                    <div
                      onClick={() => startEdit(note)}
                      className="text-[13px] text-[#3F444E] leading-[1.65] whitespace-pre-wrap break-words cursor-pointer min-h-[48px]"
                    >
                      {note.content}
                    </div>

                    <div className="pt-2.5 border-t border-black/[0.05] flex items-center justify-between gap-2 min-h-[30px]">
                      <span className="text-[11px] text-[#8E95A2] whitespace-nowrap group-hover:hidden">
                        {formatRelativeTime(note.updatedAt)}
                      </span>

                      <div className="hidden group-hover:flex items-center gap-1.5">
                        {STICKY_COLORS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => onUpdate(note.id, { color: c.id })}
                            title={`切换为${c.label}`}
                            className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform ${c.dot} ${
                              note.color === c.id
                                ? 'ring-1 ring-[#111214] ring-offset-1 scale-105'
                                : 'opacity-75 hover:opacity-100'
                            }`}
                          />
                        ))}
                      </div>

                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => onPromoteToMd(note)}
                          title="升级为 Markdown 长笔记"
                          className="w-7 h-7 rounded-full hover:bg-black/[0.06] text-[#4B505A] hover:text-[#2563EB] flex items-center justify-center cursor-pointer"
                        >
                          <FileMd size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendToTodo(note)}
                          title="转为 To Do 计划"
                          className="w-7 h-7 rounded-full hover:bg-black/[0.06] text-[#4B505A] hover:text-[#2563EB] flex items-center justify-center cursor-pointer"
                        >
                          <ListChecks size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(note.id)}
                          title="删除便签"
                          className="w-7 h-7 rounded-full hover:bg-rose-100/70 text-[#4B505A] hover:text-rose-600 flex items-center justify-center cursor-pointer"
                        >
                          <Trash size={13} />
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
