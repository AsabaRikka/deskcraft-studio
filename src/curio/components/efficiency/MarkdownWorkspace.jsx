import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  MagnifyingGlass,
  PushPin,
  Trash,
  DownloadSimple,
  UploadSimple,
  Columns,
  PencilSimple,
  Eye,
  ListChecks,
  Check,
  ArrowUpRight,
  TextH,
  TextB,
  Code,
  Quotes,
  CheckSquare,
} from '@phosphor-icons/react';
import { MarkdownRenderer } from './MarkdownRenderer.jsx';
import { formatRelativeTime } from '../gallery/healthMeta.js';

export function MarkdownWorkspace({
  notes,
  initialSelectedId,
  onCreate,
  onUpdate,
  onDelete,
  onSendToTodo,
}) {
  const [selectedId, setSelectedId] = useState(initialSelectedId || notes[0]?.id || null);
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState('split'); // 'edit' | 'split' | 'preview'
  const [title, setTitle] = useState('');
  const [folder, setFolder] = useState('');
  const [content, setContent] = useState('');
  const [savedState, setSavedState] = useState('saved'); // 'saved' | 'dirty' | 'saving'
  const fileRef = useRef(null);
  const editorRef = useRef(null);
  const saveTimerRef = useRef(null);

  useEffect(() => {
    if (initialSelectedId && notes.some((n) => n.id === initialSelectedId)) {
      setSelectedId(initialSelectedId);
    }
  }, [initialSelectedId, notes]);

  const sortedNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = notes.filter((n) => {
      if (!q) return true;
      return `${n.title} ${n.folder} ${n.content} ${(n.tags || []).join(' ')}`
        .toLowerCase()
        .includes(q);
    });
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
    });
  }, [notes, query]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedId) || sortedNotes[0] || null,
    [notes, selectedId, sortedNotes]
  );

  useEffect(() => {
    if (!activeNote) return;
    if (activeNote.id !== selectedId) setSelectedId(activeNote.id);
    setTitle(activeNote.title || '');
    setFolder(activeNote.folder || '默认笔记');
    setContent(activeNote.content || '');
    setSavedState('saved');
  }, [activeNote?.id]);

  // Debounced auto-save
  const triggerSave = (nextTitle, nextFolder, nextContent) => {
    if (!activeNote) return;
    setSavedState('dirty');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      setSavedState('saving');
      try {
        await onUpdate(activeNote.id, {
          title: nextTitle.trim() || '未命名笔记',
          folder: nextFolder.trim() || '默认笔记',
          content: nextContent,
        });
        setSavedState('saved');
      } catch {
        setSavedState('dirty');
      }
    }, 650);
  };

  useEffect(() => () => clearTimeout(saveTimerRef.current), []);

  const handleNewNote = async () => {
    const res = await onCreate({
      title: '新建 Markdown 笔记',
      folder: '默认笔记',
      content: '# 新建笔记\n\n开始记录你的想法…\n',
    });
    if (res?.note?.id) {
      setSelectedId(res.note.id);
    }
  };

  const handleImportMd = async (file) => {
    if (!file) return;
    const text = await file.text();
    const baseName = file.name.replace(/\.(md|markdown|txt)$/i, '');
    const res = await onCreate({
      title: baseName || '导入的笔记',
      folder: '导入笔记',
      content: text,
    });
    if (res?.note?.id) setSelectedId(res.note.id);
  };

  const handleExportMd = () => {
    if (!activeNote) return;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(title || 'note').replace(/[\\/:*?"<>|]/g, '_')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const insertSnippet = (before, after = '') => {
    const el = editorRef.current;
    if (!el) return;
    const start = el.selectionStart || 0;
    const end = el.selectionEnd || 0;
    const selected = content.slice(start, end);
    const next = `${content.slice(0, start)}${before}${selected}${after}${content.slice(end)}`;
    setContent(next);
    triggerSave(title, folder, next);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    }, 0);
  };

  const handleToggleCheckboxInPreview = (lineIndex) => {
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    if (!lines[lineIndex]) return;
    if (/^\s*[-*+]\s+\[ \]\s+/.test(lines[lineIndex])) {
      lines[lineIndex] = lines[lineIndex].replace(/\[ \]/, '[x]');
    } else if (/^\s*[-*+]\s+\[[xX]\]\s+/.test(lines[lineIndex])) {
      lines[lineIndex] = lines[lineIndex].replace(/\[[xX]\]/, '[ ]');
    }
    const next = lines.join('\n');
    setContent(next);
    triggerSave(title, folder, next);
  };

  const charCount = content.replace(/\s+/g, '').length;

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-5 h-[calc(100dvh-68px)] flex flex-col">
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-5">
        {/* Left Notes List */}
        <div className="bg-white rounded-2xl border border-black/[0.06] flex flex-col overflow-hidden shadow-[0_1px_2px_rgba(17,18,20,0.03)]">
          <div className="p-3.5 border-b border-black/[0.05] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14.5px] font-semibold text-[#111214]">
                Markdown 笔记
                <span className="ml-1.5 text-[12px] font-normal text-[#8E95A2] tabular-nums">
                  {notes.length}
                </span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  title="导入本地 .md 文件"
                  className="w-8 h-8 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#4B505A] flex items-center justify-center cursor-pointer"
                >
                  <UploadSimple size={14} />
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".md,.markdown,.txt"
                  className="hidden"
                  onChange={(e) => {
                    handleImportMd(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={handleNewNote}
                  title="新建 Markdown 笔记"
                  className="h-8 px-3 rounded-full bg-[#111214] hover:bg-[#23252A] text-white text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={13} weight="bold" />
                  <span>新建</span>
                </button>
              </div>
            </div>

            <div className="relative">
              <MagnifyingGlass
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8E95A2]"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索笔记标题或正文…"
                className="w-full h-8.5 pl-8.5 pr-3 rounded-xl bg-[#FAFAFA] border border-black/[0.07] text-[12.5px] focus:outline-none focus:bg-white focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {sortedNotes.map((n) => {
              const isSelected = activeNote?.id === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedId(n.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#111214] text-white shadow-xs'
                      : 'hover:bg-black/[0.04] text-[#111214]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[13px] font-medium truncate">{n.title}</span>
                    {n.pinned && (
                      <PushPin
                        size={12}
                        weight="fill"
                        className={isSelected ? 'text-amber-300 shrink-0' : 'text-[#2563EB] shrink-0'}
                      />
                    )}
                  </div>
                  <div
                    className={`mt-1 flex items-center justify-between text-[11px] ${
                      isSelected ? 'text-white/65' : 'text-[#8E95A2]'
                    }`}
                  >
                    <span className="truncate">{n.folder || '默认笔记'}</span>
                    <span className="shrink-0">{formatRelativeTime(n.updatedAt)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Editor / Preview Studio */}
        {activeNote ? (
          <div className="bg-white rounded-2xl border border-black/[0.06] flex flex-col overflow-hidden shadow-[0_1px_2px_rgba(17,18,20,0.03)]">
            {/* Note Top Header & Controls */}
            <div className="px-5 py-3 border-b border-black/[0.06] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex-1 min-w-[200px] flex items-center gap-2">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    triggerSave(e.target.value, folder, content);
                  }}
                  placeholder="笔记标题"
                  className="flex-1 text-[17px] font-semibold tracking-[-0.015em] text-[#111214] bg-transparent focus:outline-none"
                />
                <input
                  type="text"
                  value={folder}
                  onChange={(e) => {
                    setFolder(e.target.value);
                    triggerSave(title, e.target.value, content);
                  }}
                  placeholder="分类"
                  className="w-[100px] h-7 px-2.5 rounded-full bg-[#F3F4F6] text-[11.5px] text-[#4B505A] text-center focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                />
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* View mode pills */}
                <div className="inline-flex items-center p-0.5 rounded-full bg-[#F3F4F6]">
                  {[
                    { id: 'edit', label: '编辑', Icon: PencilSimple },
                    { id: 'split', label: '分栏', Icon: Columns },
                    { id: 'preview', label: '阅读', Icon: Eye },
                  ].map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setViewMode(id)}
                      className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                        viewMode === id ? 'bg-white text-[#111214] shadow-xs' : 'text-[#5A606B]'
                      }`}
                    >
                      <Icon size={12} />
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => onUpdate(activeNote.id, { pinned: !activeNote.pinned })}
                  title={activeNote.pinned ? '取消置顶' : '置顶笔记'}
                  className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                    activeNote.pinned
                      ? 'bg-[#111214] text-white'
                      : 'text-[#5A606B] hover:bg-[#F3F4F6]'
                  }`}
                >
                  <PushPin size={14} weight={activeNote.pinned ? 'fill' : 'regular'} />
                </button>

                <button
                  type="button"
                  onClick={() => onSendToTodo(activeNote)}
                  title="将笔记转为待办计划"
                  className="w-8 h-8 rounded-full text-[#5A606B] hover:bg-[#F3F4F6] hover:text-[#2563EB] flex items-center justify-center cursor-pointer"
                >
                  <ListChecks size={15} />
                </button>

                <button
                  type="button"
                  onClick={handleExportMd}
                  title="导出 .md 文件"
                  className="w-8 h-8 rounded-full text-[#5A606B] hover:bg-[#F3F4F6] hover:text-[#111214] flex items-center justify-center cursor-pointer"
                >
                  <DownloadSimple size={15} />
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await onDelete(activeNote.id);
                    setSelectedId(null);
                  }}
                  title="删除笔记"
                  className="w-8 h-8 rounded-full text-[#5A606B] hover:bg-rose-50 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                >
                  <Trash size={14} />
                </button>
              </div>
            </div>

            {/* Formatting Toolbar */}
            {viewMode !== 'preview' && (
              <div className="px-5 py-1.5 border-b border-black/[0.045] bg-[#FAFAFA] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1">
                  {[
                    { title: '二级标题', Icon: TextH, action: () => insertSnippet('\n## ') },
                    { title: '加粗', Icon: TextB, action: () => insertSnippet('**', '**') },
                    { title: '代码块', Icon: Code, action: () => insertSnippet('\n```\n', '\n```\n') },
                    { title: '引用', Icon: Quotes, action: () => insertSnippet('\n> ') },
                    { title: '任务勾选框', Icon: CheckSquare, action: () => insertSnippet('\n- [ ] ') },
                  ].map(({ title: t, Icon, action }) => (
                    <button
                      key={t}
                      type="button"
                      onClick={action}
                      title={t}
                      className="h-7 px-2 rounded-lg text-[#5A606B] hover:bg-black/[0.06] hover:text-[#111214] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Icon size={14} />
                    </button>
                  ))}

                  {activeNote.sourceUrl && (
                    <a
                      href={activeNote.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-2 text-[11.5px] text-[#2563EB] hover:underline inline-flex items-center gap-0.5"
                    >
                      <span>原收藏链接</span>
                      <ArrowUpRight size={11} />
                    </a>
                  )}
                </div>

                <div className="flex items-center gap-3 text-[11.5px] text-[#8E95A2] tabular-nums">
                  <span>{charCount} 字</span>
                  <span className="inline-flex items-center gap-1">
                    {savedState === 'saved' && <Check size={12} className="text-emerald-600" />}
                    {savedState === 'saving'
                      ? '保存中…'
                      : savedState === 'dirty'
                        ? '待保存'
                        : '已自动保存'}
                  </span>
                </div>
              </div>
            )}

            {/* Editor & Live Preview Panes */}
            <div
              className={`flex-1 min-h-0 grid ${
                viewMode === 'split' ? 'grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-black/[0.06]' : 'grid-cols-1'
              }`}
            >
              {viewMode !== 'preview' && (
                <textarea
                  ref={editorRef}
                  value={content}
                  onChange={(e) => {
                    setContent(e.target.value);
                    triggerSave(title, folder, e.target.value);
                  }}
                  placeholder="支持标准 Markdown 语法（标题、加粗、列表、勾选框、代码块、表格）…"
                  className="w-full h-full p-5 text-[13.5px] leading-[1.75] font-mono text-[#111214] bg-white focus:outline-none resize-none overflow-y-auto"
                />
              )}

              {viewMode !== 'edit' && (
                <div className="h-full overflow-y-auto p-6 bg-[#FAFAFA]/45">
                  <MarkdownRenderer
                    content={content}
                    onToggleCheckbox={handleToggleCheckboxInPreview}
                  />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-black/[0.06] flex flex-col items-center justify-center p-10 text-center gap-3">
            <div className="text-[15px] font-semibold text-[#111214]">还没有 Markdown 笔记</div>
            <button
              type="button"
              onClick={handleNewNote}
              className="h-9.5 px-5 rounded-full bg-[#111214] text-white text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} weight="bold" />
              <span>新建第一篇笔记</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
