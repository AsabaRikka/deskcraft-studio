import { useEffect, useMemo, useRef, useState } from 'react';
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
  Info,
  Plus,
  Trash,
  ArrowCounterClockwise,
  Square,
  Pencil,
  TextT,
  ArrowClockwise,
  Code,
  Play,
  Pause,
  SpeakerHigh,
  SpeakerSlash,
  ArrowsOut,
  Repeat,
  FastForward,
  Rewind,
} from '@phosphor-icons/react';
import type { FileItem } from '../types';
import { api } from '../api/client';
import { formatBytes, formatDateShort } from '../utils/format';
import {
  canEditInBrowser,
  canPreviewInBrowser,
  getExt,
  isDocxFile,
  isEditableImageFile,
  isHtmlFile,
  isJsonFile,
  isMarkdownFile,
  isSpreadsheetFile,
} from '../utils/fileCapabilities';
import { FileTypeIcon } from './FileTypeIcon';

interface Props {
  file: FileItem;
  initialMode?: 'preview' | 'edit';
  siblingFiles?: FileItem[];
  onSelectFile?: (file: FileItem, mode?: 'preview' | 'edit') => void;
  onShowProperties?: (file: FileItem) => void;
  onClose: () => void;
  onSaved: (file: FileItem) => void;
  onOpenExternal: (file: FileItem) => void;
  onReveal: (file: FileItem) => void;
  onNotify: (title: string, description?: string, tone?: 'info' | 'success' | 'error') => void;
}

type SheetData = { name: string; rows: string[][]; truncated?: boolean };

type CanvasAction =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color: string; width: number }
  | { kind: 'pen'; points: { x: number; y: number }[]; color: string; width: number }
  | { kind: 'text'; x: number; y: number; text: string; color: string; size: number };

function colIndexToLetter(idx: number): string {
  let n = idx;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

export function FileWorkbenchModal({
  file,
  initialMode = 'preview',
  siblingFiles = [],
  onSelectFile,
  onShowProperties,
  onClose,
  onSaved,
  onOpenExternal,
  onReveal,
  onNotify,
}: Props) {
  const ext = getExt(file);
  const isDocx = isDocxFile(file);
  const isSheet = isSpreadsheetFile(file);
  const isMarkdown = isMarkdownFile(file);
  const isHtml = isHtmlFile(file);
  const isJson = isJsonFile(file);
  const isText = Boolean(file.canPreviewText) && !isSheet; // CSV/TSV handled by visual spreadsheet mode (with raw toggle)
  const isImage = Boolean(file.canPreviewImage);
  const isEditableImage = isEditableImageFile(file);
  const isVideo = Boolean(file.canPreviewVideo);
  const isAudio = Boolean(file.canPreviewAudio);
  const isPdf = Boolean(file.canPreviewPdf);
  const editable = canEditInBrowser(file);

  const [viewMode, setViewMode] = useState<'preview' | 'edit' | 'split'>(() => {
    if (initialMode === 'edit' && editable) return isMarkdown ? 'split' : 'edit';
    return 'preview';
  });

  // Text & Word state
  const [content, setContent] = useState('');
  const [originalContent, setOriginalContent] = useState('');
  const [docxHtml, setDocxHtml] = useState('');
  const [truncated, setTruncated] = useState(false);

  // Spreadsheet state (Excel / CSV)
  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [sheetDirty, setSheetDirty] = useState(false);

  // Image preview & Canvas annotation editor state
  const [imgZoom, setImgZoom] = useState<number>(1);
  const [imgRotation, setImgRotation] = useState<number>(0);
  const [imgTool, setImgTool] = useState<'rect' | 'pen' | 'text'>('rect');
  const [imgColor, setImgColor] = useState<string>('#EF4444');
  const [actions, setActions] = useState<CanvasAction[]>([]);
  const [drawingAction, setDrawingAction] = useState<CanvasAction | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const notifyRef = useRef(onNotify);
  notifyRef.current = onNotify;

  const isDirty =
    (isText || isDocx)
      ? content !== originalContent
      : isSheet
        ? sheetDirty
        : isEditableImage && viewMode === 'edit'
          ? actions.length > 0 || imgRotation !== 0
          : false;

  const previewableSiblings = useMemo(
    () => siblingFiles.filter((f) => canPreviewInBrowser(f)),
    [siblingFiles]
  );
  const currentIndex = previewableSiblings.findIndex((f) => f.path === file.path);
  const prevFile = currentIndex > 0 ? previewableSiblings[currentIndex - 1] : null;
  const nextFile =
    currentIndex >= 0 && currentIndex < previewableSiblings.length - 1
      ? previewableSiblings[currentIndex + 1]
      : null;

  // Reset mode & load file content whenever target file or initialMode changes
  useEffect(() => {
    setImgZoom(1);
    setImgRotation(0);
    setActions([]);
    setDrawingAction(null);
    setImgLoaded(false);
    setSheetDirty(false);
    setActiveSheetIdx(0);
    setTruncated(false);
    setViewMode(initialMode === 'edit' && editable ? (isMarkdown ? 'split' : 'edit') : 'preview');

    let active = true;
    if (isText) {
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
          notifyRef.current('读取文件内容失败', (err as Error).message, 'error');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else if (isDocx || isSheet) {
      setLoading(true);
      api
        .getOfficeDocument(file.path, file.remoteHostId)
        .then((res) => {
          if (!active) return;
          if (res.kind === 'docx') {
            setDocxHtml(res.html);
            setContent(res.text);
            setOriginalContent(res.text);
          } else {
            setSheets(res.sheets);
            setActiveSheetIdx(0);
            setSheetDirty(false);
          }
        })
        .catch((err) => {
          if (!active) return;
          notifyRef.current('解析办公文档失败', (err as Error).message, 'error');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setContent('');
      setOriginalContent('');
      setSheets([]);
    }
    return () => {
      active = false;
    };
  }, [file.path, file.remoteHostId, initialMode, editable, isText, isDocx, isSheet, isMarkdown]);

  // Load image into HTMLImageElement when switching to Image Edit mode
  useEffect(() => {
    if (!isEditableImage || viewMode !== 'edit') return;
    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      imgRef.current = img;
      setImgLoaded(true);
    };
    img.src = `${api.getFileImageUrl(file.path, file.remoteHostId)}&_t=${file.mtimeMs}`;
    return () => {
      active = false;
    };
  }, [isEditableImage, viewMode, file.path, file.remoteHostId, file.mtimeMs]);

  // Redraw image editor canvas whenever image, rotation, or annotations change
  useEffect(() => {
    if (!isEditableImage || viewMode !== 'edit' || !imgLoaded || !imgRef.current || !canvasRef.current) return;
    const img = imgRef.current;
    const canvas = canvasRef.current;
    const swapped = imgRotation % 180 !== 0;
    const cw = swapped ? img.naturalHeight : img.naturalWidth;
    const ch = swapped ? img.naturalWidth : img.naturalHeight;
    canvas.width = cw;
    canvas.height = ch;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, cw, ch);

    ctx.save();
    ctx.translate(cw / 2, ch / 2);
    ctx.rotate((imgRotation * Math.PI) / 180);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();

    const allActions = drawingAction ? [...actions, drawingAction] : actions;
    for (const a of allActions) {
      ctx.save();
      ctx.strokeStyle = a.color;
      ctx.fillStyle = a.color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (a.kind === 'rect') {
        ctx.lineWidth = a.width;
        ctx.strokeRect(a.x, a.y, a.w, a.h);
      } else if (a.kind === 'pen' && a.points.length > 1) {
        ctx.lineWidth = a.width;
        ctx.beginPath();
        ctx.moveTo(a.points[0].x, a.points[0].y);
        for (let i = 1; i < a.points.length; i++) {
          ctx.lineTo(a.points[i].x, a.points[i].y);
        }
        ctx.stroke();
      } else if (a.kind === 'text') {
        ctx.font = `bold ${a.size}px "Microsoft YaHei UI", sans-serif`;
        ctx.lineWidth = Math.max(3, a.size / 7);
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.strokeText(a.text, a.x, a.y);
        ctx.fillText(a.text, a.x, a.y);
      }
      ctx.restore();
    }
  }, [isEditableImage, viewMode, imgLoaded, imgRotation, actions, drawingAction]);

  function getCanvasCoords(e: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function handleCanvasMouseDown(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!canvasRef.current) return;
    const pt = getCanvasCoords(e);
    const strokeW = Math.max(3, Math.round(canvasRef.current.width / 260));
    if (imgTool === 'text') {
      const txt = window.prompt('输入要标注的文字：');
      if (txt && txt.trim()) {
        setActions((prev) => [
          ...prev,
          { kind: 'text', x: pt.x, y: pt.y, text: txt.trim(), color: imgColor, size: Math.max(22, Math.round(canvasRef.current!.width / 36)) },
        ]);
      }
      return;
    }
    if (imgTool === 'rect') {
      setDrawingAction({ kind: 'rect', x: pt.x, y: pt.y, w: 0, h: 0, color: imgColor, width: strokeW });
    } else {
      setDrawingAction({ kind: 'pen', points: [pt], color: imgColor, width: strokeW });
    }
  }

  function handleCanvasMouseMove(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!drawingAction || !canvasRef.current) return;
    const pt = getCanvasCoords(e);
    if (drawingAction.kind === 'rect') {
      setDrawingAction({ ...drawingAction, w: pt.x - drawingAction.x, h: pt.y - drawingAction.y });
    } else if (drawingAction.kind === 'pen') {
      setDrawingAction({ ...drawingAction, points: [...drawingAction.points, pt] });
    }
  }

  function handleCanvasMouseUp() {
    if (!drawingAction) return;
    setActions((prev) => [...prev, drawingAction]);
    setDrawingAction(null);
  }

  async function handleSave(saveAsCopy = false) {
    if (saving) return;
    if (isText) {
      if (truncated) return;
      setSaving(true);
      try {
        await api.writeFileText(file.path, content, file.remoteHostId);
        setOriginalContent(content);
        onSaved(file);
        onNotify(file.remoteHostId ? `已保存到远程电脑 (${file.remoteHostName})` : '已保存到磁盘', file.name, 'success');
      } catch (err) {
        onNotify('保存失败', (err as Error).message, 'error');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (isDocx) {
      setSaving(true);
      try {
        await api.saveOfficeDocument({
          targetPath: file.path,
          remoteHostId: file.remoteHostId,
          kind: 'docx',
          text: content,
        });
        setOriginalContent(content);
        onSaved(file);
        onNotify('已保存 Word 文档 (.docx)', file.name, 'success');
      } catch (err) {
        onNotify('保存 Word 失败', (err as Error).message, 'error');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (isSheet) {
      setSaving(true);
      try {
        await api.saveOfficeDocument({
          targetPath: file.path,
          remoteHostId: file.remoteHostId,
          kind: 'sheet',
          sheets,
        });
        setSheetDirty(false);
        onSaved(file);
        onNotify(`已保存表格 (${ext.toUpperCase()})`, file.name, 'success');
      } catch (err) {
        onNotify('保存表格失败', (err as Error).message, 'error');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (isEditableImage && canvasRef.current) {
      setSaving(true);
      try {
        const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
        const dataUrl = canvasRef.current.toDataURL(mime, 0.94);
        const res = await api.writeFileBinary({
          targetPath: file.path,
          remoteHostId: file.remoteHostId,
          base64: dataUrl,
          saveAsCopy,
        });
        setActions([]);
        setImgRotation(0);
        onSaved(file);
        onNotify(saveAsCopy ? '已另存为新图片' : '已覆盖保存原图片', res.path || file.name, 'success');
      } catch (err) {
        onNotify('保存图片失败', (err as Error).message, 'error');
      } finally {
        setSaving(false);
      }
    }
  }

  function handleFormatJson() {
    try {
      const formatted = JSON.stringify(JSON.parse(content), null, 2);
      setContent(formatted);
      onNotify('JSON 格式化成功', undefined, 'success');
    } catch (err) {
      onNotify('JSON 语法有误', (err as Error).message, 'error');
    }
  }

  function updateSheetCell(rowIdx: number, colIdx: number, val: string) {
    setSheets((prev) =>
      prev.map((s, si) => {
        if (si !== activeSheetIdx) return s;
        const nextRows = s.rows.map((r, ri) =>
          ri === rowIdx ? r.map((c, ci) => (ci === colIdx ? val : c)) : r
        );
        return { ...s, rows: nextRows };
      })
    );
    setSheetDirty(true);
  }

  function addSheetRow() {
    setSheets((prev) =>
      prev.map((s, si) => {
        if (si !== activeSheetIdx) return s;
        const cols = s.rows[0]?.length || 3;
        return { ...s, rows: [...s.rows, Array(cols).fill('')] };
      })
    );
    setSheetDirty(true);
  }

  function addSheetCol() {
    setSheets((prev) =>
      prev.map((s, si) => {
        if (si !== activeSheetIdx) return s;
        return { ...s, rows: s.rows.map((r) => [...r, '']) };
      })
    );
    setSheetDirty(true);
  }

  function deleteSheetRow(rowIdx: number) {
    setSheets((prev) =>
      prev.map((s, si) => {
        if (si !== activeSheetIdx || s.rows.length <= 1) return s;
        return { ...s, rows: s.rows.filter((_, ri) => ri !== rowIdx) };
      })
    );
    setSheetDirty(true);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (editable && viewMode !== 'preview') {
          e.preventDefault();
          handleSave(false);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (!isVideo && viewMode === 'preview' && e.key === 'ArrowLeft' && prevFile && onSelectFile) {
        onSelectFile(prevFile, 'preview');
      } else if (!isVideo && viewMode === 'preview' && e.key === 'ArrowRight' && nextFile && onSelectFile) {
        onSelectFile(nextFile, 'preview');
      } else if (isVideo && e.shiftKey && e.key === 'ArrowLeft' && prevFile && onSelectFile) {
        e.preventDefault();
        onSelectFile(prevFile, 'preview');
      } else if (isVideo && e.shiftKey && e.key === 'ArrowRight' && nextFile && onSelectFile) {
        e.preventDefault();
        onSelectFile(nextFile, 'preview');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const activeSheet = sheets[activeSheetIdx] || null;
  const stats = useMemo(() => {
    if (!isText && !isDocx) return null;
    const lines = content ? content.split(/\r?\n/).length : 0;
    return { lines, chars: content.length };
  }, [content, isText, isDocx]);

  const formattedJsonPreview = useMemo(() => {
    if (!isJson || viewMode !== 'preview') return content;
    try {
      return JSON.stringify(JSON.parse(content), null, 2);
    } catch {
      return content;
    }
  }, [content, isJson, viewMode]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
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
        className="surface-float rounded-2xl w-full max-w-[1180px] h-[88vh] flex flex-col overflow-hidden"
      >
        {/* Top Toolbar */}
        <div className="px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
              <FileTypeIcon category={file.category} ext={ext} size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-bold text-[var(--ink-primary)] truncate">
                  {file.name}
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${
                    viewMode === 'preview'
                      ? 'bg-slate-200/80 dark:bg-white/10 text-[var(--ink-secondary)]'
                      : 'bg-blue-600/15 text-blue-700 dark:text-blue-300'
                  }`}
                >
                  {viewMode === 'preview' ? '预览模式' : viewMode === 'split' ? '分栏编辑' : '在线编辑'}
                </span>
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
              <div className="hidden lg:flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-0.5">
                <button
                  disabled={!prevFile}
                  onClick={() => prevFile && onSelectFile(prevFile, viewMode === 'preview' ? 'preview' : 'edit')}
                  title={prevFile ? `上一个：${prevFile.name}` : '已是第一个'}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-30 cursor-pointer"
                >
                  <CaretLeft size={14} weight="bold" />
                </button>
                <button
                  disabled={!nextFile}
                  onClick={() => nextFile && onSelectFile(nextFile, viewMode === 'preview' ? 'preview' : 'edit')}
                  title={nextFile ? `下一个：${nextFile.name}` : '已是最后一个'}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-30 cursor-pointer"
                >
                  <CaretRight size={14} weight="bold" />
                </button>
              </div>
            )}

            {/* Preview / Edit Mode Switcher for all editable formats */}
            {editable && (
              <div className="flex items-center p-0.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
                <button
                  onClick={() => setViewMode('preview')}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                    viewMode === 'preview'
                      ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Eye size={13} />
                  <span>预览</span>
                </button>
                {isMarkdown && (
                  <button
                    onClick={() => setViewMode('split')}
                    className={`hidden sm:flex px-2.5 py-1 rounded-lg text-[11.5px] font-semibold items-center gap-1 cursor-pointer ${
                      viewMode === 'split'
                        ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <Columns size={13} />
                    <span>分栏</span>
                  </button>
                )}
                <button
                  onClick={() => setViewMode('edit')}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                    viewMode === 'edit'
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <PencilSimple size={13} />
                  <span>{isEditableImage ? '标注编辑' : '在线编辑'}</span>
                </button>
              </div>
            )}

            {/* Image Preview Zoom Controls */}
            {isImage && viewMode === 'preview' && (
              <div className="flex items-center p-0.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
                <button
                  onClick={() => setImgZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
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
                  onClick={() => setImgZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  <MagnifyingGlassPlus size={14} />
                </button>
              </div>
            )}

            {/* JSON format button */}
            {isJson && viewMode !== 'preview' && (
              <button
                onClick={handleFormatJson}
                className="px-2.5 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[11.5px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center gap-1 cursor-pointer"
              >
                <Code size={13} />
                <span>格式化</span>
              </button>
            )}

            {/* Copy Full Text */}
            {(isText || isDocx) && (
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(content);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                title="复制全文"
                className="px-2.5 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check size={14} weight="bold" className="text-emerald-600" /> : <Copy size={14} />}
                <span className="hidden md:inline">{copied ? '已复制' : '复制'}</span>
              </button>
            )}

            {/* Save Button (in edit / split mode) */}
            {editable && viewMode !== 'preview' && (
              <>
                {isEditableImage && (
                  <button
                    disabled={!isDirty || saving}
                    onClick={() => handleSave(true)}
                    className="px-3 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[12px] font-semibold text-[var(--ink-primary)] disabled:opacity-45 cursor-pointer"
                  >
                    另存副本
                  </button>
                )}
                <button
                  disabled={!isDirty || saving || truncated}
                  onClick={() => handleSave(false)}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-[12.5px] font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-[0.98]"
                >
                  <FloppyDisk size={15} weight="duotone" />
                  <span>{saving ? '保存中...' : '保存 (Ctrl+S)'}</span>
                </button>
              </>
            )}

            {/* Quick jump to Properties drawer */}
            {onShowProperties && (
              <button
                onClick={() => {
                  onClose();
                  onShowProperties(file);
                }}
                title="查看文件详细信息与属性"
                className="w-8 h-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center justify-center cursor-pointer"
              >
                <Info size={15} />
              </button>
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
          {loading ? (
            <div className="flex-1 flex items-center justify-center text-[13px] text-[var(--ink-muted)]">
              正在解析文件内容...
            </div>
          ) : isText ? (
            viewMode === 'preview' ? (
              isHtml ? (
                <iframe
                  title={file.name}
                  sandbox="allow-scripts"
                  srcDoc={content}
                  className="w-full h-full border-0 bg-white"
                />
              ) : isMarkdown ? (
                <div className="flex-1 overflow-y-auto p-8 max-w-4xl mx-auto w-full bg-[var(--bg-surface)] space-y-3 text-[15px] leading-relaxed text-[var(--ink-primary)]">
                  {renderMarkdownLines(content)}
                </div>
              ) : (
                <pre
                  onDoubleClick={() => setViewMode('edit')}
                  title="双击内容快速进入在线编辑模式"
                  className={`flex-1 overflow-auto p-6 bg-[var(--bg-surface)] text-[var(--ink-primary)] whitespace-pre-wrap leading-relaxed select-text cursor-text ${
                    ext === '.txt' ? 'text-[15px] font-sans' : 'font-mono text-[13px]'
                  }`}
                >
                  {formattedJsonPreview || '（空文件，点击右上角「在线编辑」开始输入）'}
                </pre>
              )
            ) : (
              <div
                className={`flex-1 min-h-0 grid ${
                  isMarkdown && viewMode === 'split'
                    ? 'grid-cols-2 divide-x divide-[var(--border-subtle)]'
                    : 'grid-cols-1'
                }`}
              >
                <textarea
                  autoFocus
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  spellCheck={false}
                  placeholder="开始直接在线编辑文件内容..."
                  className={`w-full h-full p-6 bg-[var(--bg-surface)] text-[var(--ink-primary)] outline-none resize-none leading-relaxed ${
                    ['.txt', '.md', '.markdown'].includes(ext)
                      ? 'text-[14.5px]'
                      : 'font-mono text-[13px]'
                  }`}
                />
                {isMarkdown && viewMode === 'split' && (
                  <div className="h-full overflow-y-auto p-6 bg-[var(--bg-surface-muted)]/45 space-y-3 text-[14.5px] leading-relaxed text-[var(--ink-primary)]">
                    {renderMarkdownLines(content)}
                  </div>
                )}
              </div>
            )
          ) : isDocx ? (
            viewMode === 'preview' ? (
              <div
                onDoubleClick={() => setViewMode('edit')}
                title="双击进入在线编辑模式"
                className="flex-1 overflow-y-auto p-8 bg-[var(--bg-canvas)]"
              >
                <div
                  className="max-w-3xl mx-auto bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-2xl p-8 sm:p-10 shadow-xs space-y-3 text-[15px] leading-relaxed text-[var(--ink-primary)] [&_h1]:text-2xl [&_h1]:font-bold [&_h2]:text-xl [&_h2]:font-bold [&_h3]:text-lg [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-[var(--border-strong)] [&_td]:p-2 [&_th]:border [&_th]:border-[var(--border-strong)] [&_th]:p-2"
                  dangerouslySetInnerHTML={{
                    __html: docxHtml || '<p style="color:#64748b">（空 Word 文档，点击右上角「在线编辑」输入正文）</p>',
                  }}
                />
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="px-5 py-2 bg-blue-500/[0.06] border-b border-[var(--border-subtle)] text-[11.5px] text-blue-700 dark:text-blue-300">
                  Word (.docx) 在线编辑：支持用 `# 标题` / `## 二级标题` / `- 列表项` 快速排版，按 Ctrl+S 直接保存为标准 Word 文档。
                </div>
                <textarea
                  autoFocus
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="flex-1 w-full p-7 bg-[var(--bg-surface)] text-[var(--ink-primary)] text-[15px] leading-relaxed outline-none resize-none"
                  placeholder="在此直接编辑 Word 文档内容..."
                />
              </div>
            )
          ) : isSheet && activeSheet ? (
            <div className="flex-1 flex flex-col min-h-0 bg-[var(--bg-surface)]">
              {/* Sheet Tabs + Edit Row/Col Bar */}
              <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/70 flex items-center justify-between gap-2 shrink-0 flex-wrap">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {sheets.map((s, idx) => (
                    <button
                      key={s.name + idx}
                      onClick={() => setActiveSheetIdx(idx)}
                      className={`px-3 py-1 rounded-lg text-[12px] font-semibold cursor-pointer ${
                        idx === activeSheetIdx
                          ? 'bg-[var(--bg-surface)] text-blue-600 dark:text-blue-400 shadow-2xs border border-[var(--border-subtle)]'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
                {viewMode !== 'preview' ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={addSheetRow}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11.5px] font-semibold text-[var(--ink-primary)] flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={12} weight="bold" />
                      <span>加一行</span>
                    </button>
                    <button
                      onClick={addSheetCol}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[11.5px] font-semibold text-[var(--ink-primary)] flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={12} weight="bold" />
                      <span>加一列</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-[11.5px] text-[var(--ink-muted)]">
                    共 {activeSheet.rows.length} 行 × {activeSheet.rows[0]?.length || 0} 列 · 双击任意单元格或点右上角进入在线编辑
                  </span>
                )}
              </div>

              <div className="flex-1 overflow-auto">
                <table className="w-full border-collapse text-[12.5px]">
                  <thead className="sticky top-0 z-10 bg-[var(--bg-surface-muted)]">
                    <tr>
                      <th className="w-11 px-2 py-1.5 border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)] text-center">
                        #
                      </th>
                      {(activeSheet.rows[0] || []).map((_, ci) => (
                        <th
                          key={ci}
                          className="min-w-[120px] px-2.5 py-1.5 border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)] text-left"
                        >
                          {colIndexToLetter(ci)}
                        </th>
                      ))}
                      {viewMode !== 'preview' && (
                        <th className="w-9 border border-[var(--border-subtle)]" />
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {activeSheet.rows.map((row, ri) => (
                      <tr key={ri} className="hover:bg-blue-500/[0.03]">
                        <td className="px-2 py-1 border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--ink-muted)] text-center bg-[var(--bg-surface-muted)]/40">
                          {ri + 1}
                        </td>
                        {row.map((cell, ci) => (
                          <td
                            key={ci}
                            onDoubleClick={() => {
                              if (viewMode === 'preview') setViewMode('edit');
                            }}
                            className="border border-[var(--border-subtle)] p-0 align-top"
                          >
                            {viewMode === 'preview' ? (
                              <div className={`px-2.5 py-1.5 min-h-[28px] whitespace-pre-wrap ${ri === 0 ? 'font-semibold text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]'}`}>
                                {cell}
                              </div>
                            ) : (
                              <input
                                type="text"
                                value={cell}
                                onChange={(e) => updateSheetCell(ri, ci, e.target.value)}
                                className="w-full px-2.5 py-1.5 bg-transparent text-[var(--ink-primary)] outline-none focus:bg-blue-500/[0.08] focus:ring-1 focus:ring-inset focus:ring-blue-500"
                              />
                            )}
                          </td>
                        ))}
                        {viewMode !== 'preview' && (
                          <td className="border border-[var(--border-subtle)] text-center">
                            <button
                              onClick={() => deleteSheetRow(ri)}
                              title="删除此行"
                              className="p-1 text-[var(--ink-muted)] hover:text-rose-600 cursor-pointer"
                            >
                              <Trash size={12} />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : isImage ? (
            viewMode === 'edit' && isEditableImage ? (
              <div className="flex-1 flex flex-col min-h-0">
                {/* Image Quick Annotator Toolbar */}
                <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between gap-3 flex-wrap shrink-0">
                  <div className="flex items-center gap-1.5">
                    {[
                      { id: 'rect', label: '红框标注', Icon: Square },
                      { id: 'pen', label: '画笔涂鸦', Icon: Pencil },
                      { id: 'text', label: '添加文字', Icon: TextT },
                    ].map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        onClick={() => setImgTool(id as 'rect' | 'pen' | 'text')}
                        className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold flex items-center gap-1 cursor-pointer ${
                          imgTool === id
                            ? 'bg-blue-600 text-white'
                            : 'bg-[var(--bg-surface-muted)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        <Icon size={14} weight="bold" />
                        <span>{label}</span>
                      </button>
                    ))}
                    <div className="w-px h-5 bg-[var(--border-subtle)] mx-1" />
                    {['#EF4444', '#2563EB', '#10B981', '#F59E0B', '#0F172A'].map((c) => (
                      <button
                        key={c}
                        onClick={() => setImgColor(c)}
                        style={{ backgroundColor: c }}
                        className={`w-5 h-5 rounded-full cursor-pointer ${
                          imgColor === c ? 'ring-2 ring-offset-2 ring-blue-500 scale-110' : 'opacity-80 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setImgRotation((r) => (r + 90) % 360)}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowClockwise size={13} />
                      <span>旋转 90°</span>
                    </button>
                    <button
                      disabled={actions.length === 0}
                      onClick={() => setActions((prev) => prev.slice(0, -1))}
                      className="px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowCounterClockwise size={13} />
                      <span>撤销一笔</span>
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-auto flex items-center justify-center p-5 bg-slate-900/[0.06] dark:bg-black/45">
                  <canvas
                    ref={canvasRef}
                    onMouseDown={handleCanvasMouseDown}
                    onMouseMove={handleCanvasMouseMove}
                    onMouseUp={handleCanvasMouseUp}
                    onMouseLeave={handleCanvasMouseUp}
                    className="max-w-full max-h-full rounded-xl shadow-lg cursor-crosshair bg-white"
                  />
                </div>
              </div>
            ) : (
              <div
                onDoubleClick={() => isEditableImage && setViewMode('edit')}
                title={isEditableImage ? '双击进入图片标注编辑模式' : undefined}
                className="flex-1 overflow-auto flex items-center justify-center p-6 bg-slate-900/[0.04] dark:bg-black/40"
              >
                <img
                  src={`${api.getFileImageUrl(file.path, file.remoteHostId)}&_t=${file.mtimeMs}`}
                  alt={file.name}
                  style={{ transform: `scale(${imgZoom})`, transformOrigin: 'center center' }}
                  className="max-w-full max-h-full rounded-xl shadow-lg transition-transform duration-150"
                />
              </div>
            )
          ) : isVideo ? (
            <VideoPreviewStage
              key={file.path}
              src={api.getFileStreamUrl(file.path, file.remoteHostId)}
              fileName={file.name}
            />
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
                <FileTypeIcon category={file.category} ext={ext} size={34} />
              </div>
              <div>
                <div className="text-[15px] font-bold text-[var(--ink-primary)]">
                  暂不支持在网页内直接编辑 {ext || '该类型'} 文件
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

        {/* Bottom Status Bar */}
        <div className="px-5 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/70 flex items-center justify-between text-[11.5px] text-[var(--ink-muted)] shrink-0">
          <div className="flex items-center gap-3 font-mono">
            <span>{ext ? ext.replace('.', '').toUpperCase() : 'FILE'}</span>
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
                文件超过 2MB，仅只读预览
              </span>
            )}
          </div>
          <span>
            {isVideo
              ? '空格 播放/暂停 · ←/→ 快退/快进 5 秒 · Shift+←/→ 切换文件 · 可直接拖拽进度条 · Esc 关闭'
              : viewMode === 'preview'
                ? editable
                  ? '双击内容或点右上角可切换在线编辑 · ←/→ 切换文件 · Esc 关闭'
                  : '←/→ 切换文件 · Esc 关闭'
                : '按 Ctrl + S 实时写回磁盘 · Esc 关闭'}
          </span>
        </div>
      </motion.div>
    </div>
  );
}

function formatMediaTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function VideoPreviewStage({ src, fileName }: { src: string; fileName: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = useState(true);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hoverTime, setHoverTime] = useState<{ pct: number; time: number } | null>(null);

  const isPortrait = dims ? dims.h > dims.w : false;
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = volume;
    v.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    const v = videoRef.current;
    if (v) v.playbackRate = rate;
  }, [rate]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const v = videoRef.current;
      if (!v) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (v.paused) v.play().catch(() => {});
        else v.pause();
      } else if (!e.shiftKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        v.currentTime = Math.max(0, v.currentTime - 5);
        setCurrentTime(v.currentTime);
      } else if (!e.shiftKey && e.key === 'ArrowRight') {
        e.preventDefault();
        v.currentTime = Math.min(v.duration || 0, v.currentTime + 5);
        setCurrentTime(v.currentTime);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  }

  function seekToClientX(clientX: number) {
    const track = trackRef.current;
    const v = videoRef.current;
    if (!track || !v || !duration) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const nextTime = ratio * duration;
    v.currentTime = nextTime;
    setCurrentTime(nextTime);
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    seekToClientX(e.clientX);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const track = trackRef.current;
    if (track && duration > 0) {
      const rect = track.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      setHoverTime({ pct: ratio * 100, time: ratio * duration });
    }
    if (dragging) {
      seekToClientX(e.clientX);
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (dragging) {
      seekToClientX(e.clientX);
      setDragging(false);
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  function toggleFullscreen() {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      el.requestFullscreen?.().catch(() => {});
    }
  }

  return (
    <div
      ref={containerRef}
      className="flex-1 min-h-0 flex flex-col bg-[#0b0e15] overflow-hidden select-none"
    >
      {/* Adaptive Video Viewport (Strictly bounded with min-h-0 so 9:16 portrait videos NEVER clip!) */}
      <div
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        className="flex-1 min-h-0 relative flex items-center justify-center p-3 sm:p-4 overflow-hidden cursor-pointer"
        style={{
          background: isPortrait
            ? 'radial-gradient(ellipse at center, rgba(37,99,235,0.14) 0%, rgba(11,14,21,0.98) 68%)'
            : '#090b10',
        }}
      >
        <video
          ref={videoRef}
          src={src}
          autoPlay
          loop={loop}
          playsInline
          preload="metadata"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            setDuration(v.duration || 0);
            if (v.videoWidth && v.videoHeight) {
              setDims({ w: v.videoWidth, h: v.videoHeight });
            }
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => {
            if (!dragging) setCurrentTime(e.currentTarget.currentTime);
          }}
          onProgress={(e) => {
            const v = e.currentTarget;
            if (v.duration > 0 && v.buffered.length > 0) {
              const end = v.buffered.end(v.buffered.length - 1);
              setBufferedPct(Math.min(100, (end / v.duration) * 100));
            }
          }}
          className={`max-w-full max-h-full w-auto h-auto object-contain rounded-xl shadow-[0_12px_48px_rgba(0,0,0,0.65)] outline-none ${
            isPortrait ? 'ring-1 ring-white/12 bg-black' : 'bg-black'
          }`}
        />

        {/* Resolution & Orientation Pill */}
        {dims && (
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-[11px] font-mono text-white/85 pointer-events-none">
            {isPortrait ? '竖屏' : '横屏'} · {dims.w}×{dims.h}
          </div>
        )}

        {/* Center Pause Indicator */}
        {!playing && duration > 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-md border border-white/20 text-white flex items-center justify-center shadow-2xl">
              <Play size={30} weight="fill" className="ml-0.5" />
            </div>
          </div>
        )}
      </div>

      {/* Dedicated Docked Player Controls Bar (Never clipped, full pointer-capture drag scrubbing!) */}
      <div className="shrink-0 bg-[#111520] border-t border-white/10 px-4 pt-2.5 pb-3 space-y-2 text-white">
        {/* Draggable Seek Bar */}
        <div
          ref={trackRef}
          role="slider"
          aria-label={`拖动 ${fileName} 播放进度`}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => !dragging && setHoverTime(null)}
          className="relative h-5 flex items-center cursor-pointer group touch-none"
        >
          {/* Hover Timestamp Tooltip */}
          {hoverTime && duration > 0 && (
            <div
              style={{ left: `${Math.min(96, Math.max(4, hoverTime.pct))}%` }}
              className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-slate-900 border border-white/15 text-[11px] font-mono text-white shadow-lg pointer-events-none"
            >
              {formatMediaTime(hoverTime.time)}
            </div>
          )}

          {/* Track Background */}
          <div className="w-full h-1.5 group-hover:h-2 transition-all rounded-full bg-white/15 relative overflow-hidden">
            {/* Buffered */}
            <div
              className="absolute inset-y-0 left-0 bg-white/25 rounded-full"
              style={{ width: `${bufferedPct}%` }}
            />
            {/* Played */}
            <div
              className="absolute inset-y-0 left-0 bg-blue-500 rounded-full"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Draggable Thumb */}
          <div
            style={{ left: `${progressPct}%` }}
            className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md ring-2 ring-blue-500 transition-transform ${
              dragging ? 'scale-125' : 'scale-90 group-hover:scale-110'
            }`}
          />
        </div>

        {/* Control Buttons Row */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <button
              onClick={togglePlay}
              title={playing ? '暂停 (Space)' : '播放 (Space)'}
              className="w-8 h-8 rounded-lg bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              {playing ? <Pause size={16} weight="fill" /> : <Play size={16} weight="fill" className="ml-0.5" />}
            </button>
            <button
              onClick={() => {
                const v = videoRef.current;
                if (v) {
                  v.currentTime = Math.max(0, v.currentTime - 5);
                  setCurrentTime(v.currentTime);
                }
              }}
              title="快退 5 秒 (←)"
              className="w-7 h-7 rounded-lg hover:bg-white/10 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <Rewind size={15} weight="bold" />
            </button>
            <button
              onClick={() => {
                const v = videoRef.current;
                if (v) {
                  v.currentTime = Math.min(v.duration || 0, v.currentTime + 5);
                  setCurrentTime(v.currentTime);
                }
              }}
              title="快进 5 秒 (→)"
              className="w-7 h-7 rounded-lg hover:bg-white/10 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <FastForward size={15} weight="bold" />
            </button>

            <span className="ml-1.5 text-[12px] font-mono tabular-nums text-white/85">
              {formatMediaTime(currentTime)}{' '}
              <span className="text-white/40">/</span>{' '}
              <span className="text-white/60">{formatMediaTime(duration)}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Playback Speed */}
            <div className="flex items-center bg-white/[0.06] rounded-lg p-0.5">
              {[0.5, 1, 1.25, 1.5, 2].map((r) => (
                <button
                  key={r}
                  onClick={() => setRate(r)}
                  className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono cursor-pointer transition-colors ${
                    rate === r
                      ? 'bg-blue-600 text-white font-bold'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {r}x
                </button>
              ))}
            </div>

            {/* Loop Toggle */}
            <button
              onClick={() => setLoop((v) => !v)}
              title={loop ? '已开启循环播放' : '点击开启循环播放'}
              className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                loop ? 'bg-blue-600/25 text-blue-400' : 'text-white/60 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Repeat size={15} weight="bold" />
            </button>

            {/* Volume */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setMuted((m) => !m)}
                title={muted ? '取消静音' : '静音'}
                className="w-7 h-7 rounded-lg hover:bg-white/10 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
              >
                {muted || volume === 0 ? <SpeakerSlash size={15} /> : <SpeakerHigh size={15} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setVolume(next);
                  if (next > 0 && muted) setMuted(false);
                }}
                className="w-16 accent-blue-500 cursor-pointer"
              />
            </div>

            {/* Fullscreen */}
            <button
              onClick={toggleFullscreen}
              title="全屏播放"
              className="w-7 h-7 rounded-lg hover:bg-white/10 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <ArrowsOut size={15} weight="bold" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function renderMarkdownLines(md: string) {
  return md.split(/\r?\n/).map((line, i) => {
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
  });
}
