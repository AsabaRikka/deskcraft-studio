import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  FloppyDisk,
  ArrowSquareOut,
  FolderOpen,
  Copy,
  Check,
  MagnifyingGlassPlus,
  MagnifyingGlassMinus,
  CaretLeft,
  CaretRight,
  Eye,
  PencilSimple,
  Columns,
  MusicNote,
} from '@phosphor-icons/react';
import type { FileItem } from '../types';
import { api } from '../api/client';
import { formatBytes, formatDateShort } from '../utils/format';
import { FileTypeIcon } from './FileTypeIcon';

interface Props {
  file: FileItem;
  siblingFiles?: FileItem[];
  onSelectFile?: (file: FileItem) => void;
  onClose: () => void;
  onSaved: (file: FileItem) => void;
  onOpenExternal: (file: FileItem) => void;
  onReveal: (file: FileItem) => void;
  onNotify: (title: string, description?: string, tone?: 'info' | 'success' | 'error') => void;
}

export function FileWorkbenchModal({
  file,
  siblingFiles = [],
  onSelectFile,
  onClose,
  onSaved,
  onOpenExternal,
  onReveal,
  onNotify,
}: Props) {
  const [content, setContent] = useState('');
  const [originalContent, setOriginalContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mdMode, setMdMode] = useState<'edit' | 'split' | 'preview'>('edit');
  const [imgZoom, setImgZoom] = useState<number>(1);

  const isText = Boolean(file.canPreviewText);
  const isMarkdown = file.ext === '.md' || file.ext === '.markdown';
  const isImage = Boolean(file.canPreviewImage);
  const isVideo = Boolean(file.canPreviewVideo);
  const isAudio = Boolean(file.canPreviewAudio);
  const isPdf = Boolean(file.canPreviewPdf);
  const isDirty = isText && content !== originalContent;

  const previewableSiblings = useMemo(
    () =>
      siblingFiles.filter(
        (f) =>
          !f.isDirectory &&
          (f.canPreviewText ||
            f.canPreviewImage ||
            f.canPreviewVideo ||
            f.canPreviewAudio ||
            f.canPreviewPdf)
      ),
    [siblingFiles]
  );

  const currentIndex = previewableSiblings.findIndex((f) => f.path === file.path);
  const prevFile = currentIndex > 0 ? previewableSiblings[currentIndex - 1] : null;
  const nextFile =
    currentIndex >= 0 && currentIndex < previewableSiblings.length - 1
      ? previewableSiblings[currentIndex + 1]
      : null;

  useEffect(() => {
    setImgZoom(1);
    setMdMode(isMarkdown ? 'split' : 'edit');
    if (!isText) {
      setContent('');
      setOriginalContent('');
      return;
    }
    let active = true;
    setLoading(true);
    api
      .getFileText(file.path, file.remoteHostId)
      .then((res) => {
        if (!active) return;
        setContent(res.content);
        setOriginalContent(res.content);
        setTruncated(res.truncated);
      })
      .catch((err) => {
        if (!active) return;
        onNotify('读取文件内容失败', (err as Error).message, 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [file.path, isText, isMarkdown, onNotify]);

  async function handleSave() {
    if (!isText || saving || truncated) return;
    setSaving(true);
    try {
      await api.writeFileText(file.path, content, file.remoteHostId);
      setOriginalContent(content);
      onSaved(file);
      onNotify(
        file.remoteHostId ? `已保存到远程电脑 (${file.remoteHostName || '远程'})` : '已保存到本地文件',
        file.name,
        'success'
      );
    } catch (err) {
      onNotify('保存失败', (err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (isText) {
          e.preventDefault();
          handleSave();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (!isText && e.key === 'ArrowLeft' && prevFile && onSelectFile) {
        onSelectFile(prevFile);
      } else if (!isText && e.key === 'ArrowRight' && nextFile && onSelectFile) {
        onSelectFile(nextFile);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const stats = useMemo(() => {
    if (!isText) return null;
    const lines = content ? content.split(/\r?\n/).length : 0;
    const chars = content.length;
    return { lines, chars };
  }, [content, isText]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={file.name}
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 12 }}
        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        onClick={(e) => e.stopPropagation()}
        className="surface-float rounded-2xl w-full max-w-[1120px] h-[86vh] flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
              <FileTypeIcon category={file.category} ext={file.ext} size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-bold text-[var(--ink-primary)] truncate">
                  {file.name}
                </h2>
                {isDirty && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-semibold shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    未保存
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                {file.path} · {formatBytes(file.size)} · 更新于 {formatDateShort(file.mtimeMs)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Prev / Next quick switcher */}
            {onSelectFile && (prevFile || nextFile) && (
              <div className="hidden md:flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-0.5">
                <button
                  disabled={!prevFile}
                  onClick={() => prevFile && onSelectFile(prevFile)}
                  title={prevFile ? `上一个：${prevFile.name}` : '已是第一个'}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-30 cursor-pointer"
                >
                  <CaretLeft size={14} weight="bold" />
                </button>
                <button
                  disabled={!nextFile}
                  onClick={() => nextFile && onSelectFile(nextFile)}
                  title={nextFile ? `下一个：${nextFile.name}` : '已是最后一个'}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-30 cursor-pointer"
                >
                  <CaretRight size={14} weight="bold" />
                </button>
              </div>
            )}

            {/* Markdown Mode Switch */}
            {isMarkdown && (
              <div className="hidden sm:flex items-center p-0.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
                {[
                  { id: 'edit', label: '编辑', Icon: PencilSimple },
                  { id: 'split', label: '分栏', Icon: Columns },
                  { id: 'preview', label: '阅读', Icon: Eye },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    onClick={() => setMdMode(id as 'edit' | 'split' | 'preview')}
                    className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                      mdMode === id
                        ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <Icon size={13} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Image Zoom Controls */}
            {isImage && (
              <div className="flex items-center p-0.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
                <button
                  onClick={() => setImgZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <MagnifyingGlassMinus size={14} />
                </button>
                <button
                  onClick={() => setImgZoom(1)}
                  className="px-2 text-[11px] font-mono text-[var(--ink-secondary)] cursor-pointer"
                >
                  {Math.round(imgZoom * 100)}%
                </button>
                <button
                  onClick={() => setImgZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <MagnifyingGlassPlus size={14} />
                </button>
              </div>
            )}

            {isText && (
              <>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(content);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                  title="复制全文"
                  className="px-2.5 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check size={14} weight="bold" className="text-emerald-600" /> : <Copy size={14} />}
                  <span className="hidden sm:inline">{copied ? '已复制' : '复制'}</span>
                </button>

                <button
                  disabled={!isDirty || saving || truncated}
                  onClick={handleSave}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-[12.5px] font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-[0.98]"
                >
                  <FloppyDisk size={15} weight="duotone" />
                  <span>{saving ? '保存中...' : '保存 (Ctrl+S)'}</span>
                </button>
              </>
            )}

            <button
              onClick={() => onReveal(file)}
              title="在资源管理器中定位"
              className="w-8 h-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center justify-center cursor-pointer"
            >
              <FolderOpen size={15} />
            </button>

            <button
              onClick={() => onOpenExternal(file)}
              title="使用本机默认程序打开"
              className="w-8 h-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-blue-600 flex items-center justify-center cursor-pointer"
            >
              <ArrowSquareOut size={15} />
            </button>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Main Body */}
        <div className="flex-1 min-h-0 overflow-hidden bg-[var(--bg-canvas)] flex flex-col">
          {isText ? (
            loading ? (
              <div className="flex-1 flex items-center justify-center text-[13px] text-[var(--ink-muted)]">
                正在读取文件内容...
              </div>
            ) : (
              <div className={`flex-1 min-h-0 grid ${isMarkdown && mdMode === 'split' ? 'grid-cols-2 divide-x divide-[var(--border-subtle)]' : 'grid-cols-1'}`}>
                {(!isMarkdown || mdMode !== 'preview') && (
                  <textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    spellCheck={false}
                    placeholder="开始直接编辑本地文件内容..."
                    className={`w-full h-full p-6 bg-[var(--bg-surface)] text-[var(--ink-primary)] outline-none resize-none leading-relaxed ${
                      ['.txt', '.md', '.markdown'].includes(file.ext)
                        ? 'text-[14.5px]'
                        : 'font-mono text-[13px]'
                    }`}
                  />
                )}
                {isMarkdown && mdMode !== 'edit' && (
                  <div className="h-full overflow-y-auto p-6 bg-[var(--bg-surface-muted)]/45 prose-like space-y-3 text-[14.5px] leading-relaxed text-[var(--ink-primary)]">
                    {content.split(/\r?\n/).map((line, i) => {
                      if (line.startsWith('### ')) {
                        return <h3 key={i} className="text-[16px] font-bold pt-2">{line.slice(4)}</h3>;
                      }
                      if (line.startsWith('## ')) {
                        return <h2 key={i} className="text-[18px] font-bold pt-3 border-b border-[var(--border-subtle)] pb-1">{line.slice(3)}</h2>;
                      }
                      if (line.startsWith('# ')) {
                        return <h1 key={i} className="text-[22px] font-extrabold pt-2">{line.slice(2)}</h1>;
                      }
                      if (line.startsWith('- ') || line.startsWith('* ')) {
                        return <div key={i} className="pl-4 flex gap-2"><span>•</span><span>{line.slice(2)}</span></div>;
                      }
                      if (!line.trim()) return <div key={i} className="h-2" />;
                      return <p key={i} className="whitespace-pre-wrap">{line}</p>;
                    })}
                  </div>
                )}
              </div>
            )
          ) : isImage ? (
            <div className="flex-1 overflow-auto flex items-center justify-center p-6 bg-slate-900/[0.04] dark:bg-black/40">
              <img
                src={api.getFileImageUrl(file.path, file.remoteHostId)}
                alt={file.name}
                style={{ transform: `scale(${imgZoom})`, transformOrigin: 'center center' }}
                className="max-w-full max-h-full rounded-xl shadow-lg transition-transform duration-150"
              />
            </div>
          ) : isVideo ? (
            <div className="flex-1 flex items-center justify-center bg-black p-4">
              <video
                key={file.path}
                src={api.getFileStreamUrl(file.path, file.remoteHostId)}
                controls
                autoPlay
                className="max-w-full max-h-full rounded-xl shadow-2xl outline-none"
              />
            </div>
          ) : isAudio ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-5 p-8">
              <div className="w-20 h-20 rounded-3xl bg-amber-500/12 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <MusicNote size={38} weight="duotone" />
              </div>
              <div className="text-[16px] font-bold text-[var(--ink-primary)]">{file.name}</div>
              <audio
                key={file.path}
                src={api.getFileStreamUrl(file.path, file.remoteHostId)}
                controls
                autoPlay
                className="w-full max-w-md"
              />
            </div>
          ) : isPdf ? (
            <iframe
              title={file.name}
              src={api.getFileStreamUrl(file.path, file.remoteHostId)}
              className="w-full h-full border-0 bg-white"
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8 text-center">
              <div className="w-16 h-16 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center shadow-xs">
                <FileTypeIcon category={file.category} ext={file.ext} size={34} />
              </div>
              <div>
                <div className="text-[15px] font-bold text-[var(--ink-primary)]">
                  暂不支持在网页内直接编辑 {file.ext || '该类型'} 文件
                </div>
                <p className="text-[12.5px] text-[var(--ink-muted)] mt-1">
                  可一键调用系统默认软件打开，或在资源管理器中定位查看。
                </p>
              </div>
              <button
                onClick={() => onOpenExternal(file)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold flex items-center gap-2 cursor-pointer"
              >
                <ArrowSquareOut size={15} weight="bold" />
                <span>使用本机程序打开</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer Status Strip for Text Editor */}
        {isText && (
          <div className="px-5 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/70 flex items-center justify-between text-[11.5px] text-[var(--ink-muted)] shrink-0">
            <div className="flex items-center gap-3 font-mono">
              <span>UTF-8</span>
              {stats && (
                <>
                  <span>·</span>
                  <span>{stats.lines} 行</span>
                  <span>·</span>
                  <span>{stats.chars} 字符</span>
                </>
              )}
              {truncated && (
                <span className="text-amber-600 font-sans font-semibold">
                  文件超过 2MB，当前仅只读预览
                </span>
              )}
            </div>
            <span>按 Ctrl + S 实时写回本地磁盘 · Esc 关闭</span>
          </div>
        )}
      </motion.div>
    </div>
  );
}
