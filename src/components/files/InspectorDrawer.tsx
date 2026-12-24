import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  ArrowSquareOut,
  FolderOpen,
  Copy,
  Check,
  PencilSimple,
  Play,
  PushPin,
  Trash,
  Tag,
  StopCircle,
  ShieldCheck,
  TreeStructure,
  Eye,
} from '@phosphor-icons/react';
import type {
  CustomShelf,
  FileItem,
  ProcessDetails,
  ProcessItem,
  ProcessPriority,
  SoftwareCategory,
  SoftwareItem,
} from '../../types';
import {
  FILE_CATEGORY_META,
  SMART_TOPIC_META,
  SOFTWARE_CATEGORY_META,
  formatBytes,
  formatCpuSeconds,
  formatDateShort,
  formatInstallDate,
  formatRelativeTime,
} from '../../utils/format';
import { api } from '../../api/client';
import { FileTypeIcon } from './FileTypeIcon';
import { SoftwareIconTile } from '../system/SoftwareHubView';
import { ProcessIconTile } from '../system/ProcessManagerView';

interface FileInspectorProps {
  mode: 'file';
  file: FileItem;
  customShelves: CustomShelf[];
  onClose: () => void;
  onOpenWorkbench: (item: FileItem) => void;
  onEnterFolder: (item: FileItem) => void;
  onOpenFile: (item: FileItem) => void;
  onRevealFile: (item: FileItem) => void;
  onRenameFile: (item: FileItem, nextName: string) => Promise<void>;
  onAssignShelf: (fileName: string, shelfId: string) => void;
}

interface SoftwareInspectorProps {
  mode: 'software';
  app: SoftwareItem;
  onClose: () => void;
  onLaunchApp: (app: SoftwareItem) => void;
  onOpenInstallDir: (app: SoftwareItem) => void;
  onUninstallApp: (app: SoftwareItem) => void;
  onRemoveCustomApp: (app: SoftwareItem) => void;
  onUpdateAppMeta: (
    app: SoftwareItem,
    patch: Partial<Pick<SoftwareItem, 'pinned' | 'category' | 'note'>>
  ) => void;
}

interface ProcessInspectorProps {
  mode: 'process';
  proc: ProcessItem;
  onClose: () => void;
  onKillProcess: (proc: ProcessItem, includeTree?: boolean) => Promise<void>;
  onSetPriority: (proc: ProcessItem, priority: ProcessPriority) => Promise<void>;
  onRevealExe: (exePath: string) => void;
}

type Props = FileInspectorProps | SoftwareInspectorProps | ProcessInspectorProps;

export function InspectorDrawer(props: Props) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') props.onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [props]);

  function copyPath(p: string) {
    navigator.clipboard?.writeText(p);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        onClick={props.onClose}
        className="fixed inset-0 z-20 bg-slate-950/15 dark:bg-black/35 backdrop-blur-[1px]"
      />
      <motion.aside
        initial={{ x: 370, opacity: 0.5 }}
        animate={{ x: 0, opacity: 1 }}
        exit={{ x: 370, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 36 }}
        className="fixed right-0 top-0 bottom-0 w-[364px] max-w-[92vw] border-l border-[var(--border-strong)] bg-[var(--bg-surface)] flex flex-col z-30 shadow-2xl"
      >
        <div className="h-[64px] px-5 border-b border-[var(--border-subtle)] flex items-center justify-between shrink-0">
          <span className="text-[13.5px] font-bold tracking-tight text-[var(--ink-primary)]">
            {props.mode === 'file'
              ? '文件速览与属性'
              : props.mode === 'software'
                ? '软件详情与配置'
                : '进程详情与调控'}
          </span>
          <button
            onClick={props.onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {props.mode === 'file' ? (
            <FileInspectorBody {...props} copied={copied} onCopy={copyPath} />
          ) : props.mode === 'software' ? (
            <SoftwareInspectorBody {...props} copied={copied} onCopy={copyPath} />
          ) : (
            <ProcessInspectorBody {...props} copied={copied} onCopy={copyPath} />
          )}
        </div>
      </motion.aside>
    </>
  );
}

function FileInspectorBody({
  file,
  customShelves,
  onOpenWorkbench,
  onEnterFolder,
  onOpenFile,
  onRevealFile,
  onRenameFile,
  onAssignShelf,
  copied,
  onCopy,
}: FileInspectorProps & { copied: boolean; onCopy: (p: string) => void }) {
  const canViewInline =
    file.canPreviewText ||
    file.canPreviewImage ||
    file.canPreviewVideo ||
    file.canPreviewAudio ||
    file.canPreviewPdf;
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [nextName, setNextName] = useState(file.name);

  useEffect(() => {
    setNextName(file.name);
    setRenaming(false);
    setTextPreview(null);
    if (file.canPreviewText) {
      api
        .getFileText(file.path, file.remoteHostId)
        .then((res) => setTextPreview(res.content))
        .catch(() => setTextPreview(null));
    }
  }, [file.path, file.name, file.canPreviewText, file.remoteHostId]);

  async function submitRename(e: React.FormEvent) {
    e.preventDefault();
    if (!nextName.trim() || nextName.trim() === file.name) {
      setRenaming(false);
      return;
    }
    await onRenameFile(file, nextName.trim());
    setRenaming(false);
  }

  return (
    <div className="space-y-5">
      {/* Visual Preview Box */}
      <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]">
        {file.canPreviewImage ? (
          <img
            src={api.getFileImageUrl(file.path, file.remoteHostId)}
            alt={file.name}
            className="w-full max-h-[210px] object-contain bg-slate-900/[0.03] dark:bg-black/30"
          />
        ) : textPreview !== null ? (
          <pre className="p-3.5 text-[11px] font-mono leading-relaxed text-[var(--ink-secondary)] max-h-[200px] overflow-auto whitespace-pre-wrap break-all">
            {textPreview.slice(0, 1800) || '(空文本文件)'}
          </pre>
        ) : (
          <div className="py-10 flex flex-col items-center justify-center gap-2.5">
            <div className="w-16 h-16 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-xs flex items-center justify-center">
              <FileTypeIcon category={file.category} ext={file.ext} size={34} />
            </div>
            <span className="font-mono text-[11px] font-semibold uppercase px-2.5 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]">
              {file.isDirectory ? `文件夹 · ${file.childCount} 项` : file.ext || '未知格式'}
            </span>
          </div>
        )}
      </div>

      {/* Name + Inline Rename */}
      <div>
        {renaming ? (
          <form onSubmit={submitRename} className="flex gap-1.5">
            <input
              autoFocus
              value={nextName}
              onChange={(e) => setNextName(e.target.value)}
              className="flex-1 px-2.5 py-1.5 rounded-xl bg-[var(--bg-surface-muted)] border border-blue-500 text-[13px] font-semibold text-[var(--ink-primary)] outline-none"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-[12px] font-semibold cursor-pointer"
            >
              保存
            </button>
          </form>
        ) : (
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-[15px] font-bold text-[var(--ink-primary)] break-all leading-snug">
              {file.name}
            </h2>
            <button
              onClick={() => setRenaming(true)}
              title="重命名"
              className="w-7 h-7 rounded-lg shrink-0 flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <PencilSimple size={15} />
            </button>
          </div>
        )}
        <div className="text-[12px] text-[var(--ink-muted)] mt-1">
          {FILE_CATEGORY_META[file.category]?.label}
        </div>
      </div>

      {/* Primary Action Buttons */}
      <div className="space-y-2">
        {file.isDirectory ? (
          <button
            onClick={() => onEnterFolder(file)}
            className="w-full py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.98]"
          >
            <FolderOpen size={16} weight="duotone" />
            <span>在网页中进入文件夹</span>
          </button>
        ) : canViewInline ? (
          <button
            onClick={() => onOpenWorkbench(file)}
            className="w-full py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.98]"
          >
            {file.canPreviewText ? <PencilSimple size={15} weight="bold" /> : <Eye size={15} weight="bold" />}
            <span>{file.canPreviewText ? '全屏在线查看与编辑' : '全屏在线预览 / 播放'}</span>
          </button>
        ) : null}

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => onOpenFile(file)}
            className="py-2 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-muted)] hover:bg-slate-200/60 dark:hover:bg-white/10 text-[var(--ink-primary)] text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
          >
            <ArrowSquareOut size={14} weight="bold" />
            <span>系统打开</span>
          </button>
          <button
            onClick={() => onRevealFile(file)}
            className="py-2 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-muted)] hover:bg-slate-200/60 dark:hover:bg-white/10 text-[var(--ink-primary)] text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
          >
            <FolderOpen size={14} />
            <span>资源管理器</span>
          </button>
        </div>
      </div>

      {/* Visual Shelf Assignment */}
      <div className="space-y-1.5">
        <label className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] flex items-center gap-1.5">
          <Tag size={13} />
          <span>所属主题分类盒</span>
        </label>
        <select
          value={file.shelfId}
          onChange={(e) => onAssignShelf(file.name, e.target.value)}
          className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[13px] text-[var(--ink-primary)] outline-none cursor-pointer"
        >
          {customShelves.length > 0 && (
            <optgroup label="自定义 / AI 智能分组">
              {customShelves.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="默认语义主题">
            {Object.entries(SMART_TOPIC_META).map(([k, meta]) => (
              <option key={k} value={k}>
                {meta.label}
              </option>
            ))}
          </optgroup>
        </select>
      </div>

      {/* Metadata List */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3.5 space-y-2.5 text-[12px]">
        <MetaRow label="体积大小" value={file.isDirectory ? `${file.childCount} 个子项 (${formatBytes(file.size)})` : formatBytes(file.size)} mono />
        <MetaRow label="修改日期" value={formatDateShort(file.mtimeMs)} mono />
        <MetaRow label="创建日期" value={formatDateShort(file.birthtimeMs)} mono />
        <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
            <span>本地完整路径</span>
            <button
              onClick={() => onCopy(file.path)}
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {copied ? <Check size={12} weight="bold" /> : <Copy size={12} />}
              <span>{copied ? '已复制' : '复制'}</span>
            </button>
          </div>
          <div className="font-mono text-[11px] text-[var(--ink-secondary)] break-all leading-relaxed">
            {file.path}
          </div>
        </div>
      </div>
    </div>
  );
}

function SoftwareInspectorBody({
  app,
  onLaunchApp,
  onOpenInstallDir,
  onUninstallApp,
  onRemoveCustomApp,
  onUpdateAppMeta,
  copied,
  onCopy,
}: SoftwareInspectorProps & { copied: boolean; onCopy: (p: string) => void }) {
  const [note, setNote] = useState(app.note);

  useEffect(() => {
    setNote(app.note);
  }, [app.id, app.note]);

  return (
    <div className="space-y-5">
      {/* Header Tile */}
      <div className="flex items-center gap-3.5">
        <SoftwareIconTile app={app} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-bold text-[var(--ink-primary)] leading-snug break-words">
            {app.name}
          </h2>
          <div className="text-[12px] text-[var(--ink-muted)] mt-0.5 truncate">{app.publisher}</div>
          {app.version && (
            <span className="inline-block mt-1 font-mono text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.08] text-[var(--ink-secondary)]">
              v{app.version.replace(/^v/i, '')}
            </span>
          )}
        </div>
      </div>

      {/* Primary Actions */}
      <div className="flex gap-2">
        {app.canLaunch && (
          <button
            onClick={() => onLaunchApp(app)}
            className="flex-1 py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer active:scale-[0.98]"
          >
            <Play size={14} weight="fill" />
            <span>启动软件</span>
          </button>
        )}
        <button
          onClick={() => onUpdateAppMeta(app, { pinned: !app.pinned })}
          className={`px-3.5 py-2.5 rounded-xl border text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
            app.pinned
              ? 'bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300'
              : 'bg-[var(--bg-surface-muted)] border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <PushPin size={14} weight={app.pinned ? 'fill' : 'regular'} />
          <span>{app.pinned ? '已置顶' : '置顶'}</span>
        </button>
      </div>

      {/* Category & Note */}
      <div className="space-y-3">
        <div className="space-y-1.5">
          <label className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            软件分类
          </label>
          <select
            value={app.category}
            onChange={(e) =>
              onUpdateAppMeta(app, {
                category: e.target.value as Exclude<SoftwareCategory, 'all' | 'pinned'>,
              })
            }
            className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[13px] text-[var(--ink-primary)] outline-none cursor-pointer"
          >
            {(['dev', 'design', 'productivity', 'network', 'media', 'system', 'other'] as const).map(
              (k) => (
                <option key={k} value={k}>
                  {SOFTWARE_CATEGORY_META[k].label}
                </option>
              )
            )}
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            个人备注
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => {
              if (note !== app.note) onUpdateAppMeta(app, { note });
            }}
            placeholder="记录软件用途、账号配置或快捷键..."
            className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-blue-500 resize-none"
          />
        </div>
      </div>

      {/* Metadata */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3.5 space-y-2.5 text-[12px]">
        <MetaRow label="预估体积" value={app.sizeBytes > 0 ? formatBytes(app.sizeBytes) : '未记录'} mono />
        <MetaRow label="安装日期" value={formatInstallDate(app.installDate)} mono />
        <MetaRow label="本工具启动次数" value={`${app.launchCount} 次`} mono />

        {(app.exePath || app.installLocation) && (
          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
              <span>本地路径</span>
              <button
                onClick={() => onCopy(app.exePath || app.installLocation)}
                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {copied ? <Check size={12} weight="bold" /> : <Copy size={12} />}
                <span>{copied ? '已复制' : '复制'}</span>
              </button>
            </div>
            <div className="font-mono text-[11px] text-[var(--ink-secondary)] break-all leading-relaxed">
              {app.exePath || app.installLocation}
            </div>
          </div>
        )}
      </div>

      {/* Secondary / Danger Actions */}
      <div className="space-y-2 pt-1">
        {app.installLocation && (
          <button
            onClick={() => onOpenInstallDir(app)}
            className="w-full py-2 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-muted)] hover:bg-slate-200/60 dark:hover:bg-white/10 text-[var(--ink-primary)] text-[12.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <FolderOpen size={15} />
            <span>打开安装目录</span>
          </button>
        )}

        {app.isCustom ? (
          <button
            onClick={() => onRemoveCustomApp(app)}
            className="w-full py-2 px-3 rounded-xl border border-rose-500/30 bg-rose-500/[0.06] hover:bg-rose-500/12 text-rose-600 dark:text-rose-400 text-[12.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Trash size={15} />
            <span>移出便携软件列表</span>
          </button>
        ) : app.uninstallString ? (
          <button
            onClick={() => onUninstallApp(app)}
            className="w-full py-2 px-3 rounded-xl border border-rose-500/30 bg-rose-500/[0.06] hover:bg-rose-500/12 text-rose-600 dark:text-rose-400 text-[12.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Trash size={15} />
            <span>调用官方卸载程序</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ProcessInspectorBody({
  proc,
  onKillProcess,
  onSetPriority,
  onRevealExe,
  copied,
  onCopy,
}: ProcessInspectorProps & { copied: boolean; onCopy: (p: string) => void }) {
  const [details, setDetails] = useState<ProcessDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [priority, setPriority] = useState<string>(proc.priority || 'Normal');
  const [confirmMode, setConfirmMode] = useState<'single' | 'tree' | null>(null);

  useEffect(() => {
    setPriority(proc.priority || 'Normal');
    setConfirmMode(null);
    setDetails(null);
    setLoadingDetails(true);
    api
      .getProcessDetails(proc.pid)
      .then((res) => setDetails(res))
      .catch(() => setDetails(null))
      .finally(() => setLoadingDetails(false));
  }, [proc.pid, proc.priority]);

  const effectiveExe = proc.exePath || details?.executablePath || '';

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3.5">
        <ProcessIconTile exePath={effectiveExe} hasIcon={proc.hasIcon} name={proc.displayName} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-bold text-[var(--ink-primary)] leading-snug break-words">
            {proc.displayName}
          </h2>
          <div className="text-[12px] font-mono text-[var(--ink-muted)] mt-0.5 truncate">
            {proc.name}.exe · PID #{proc.pid}
          </div>
          {proc.title && (
            <div className="text-[11.5px] text-[var(--ink-secondary)] mt-1 truncate" title={proc.title}>
              窗口：{proc.title}
            </div>
          )}
        </div>
      </div>

      {/* Resource Metrics */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3.5 space-y-2.5 text-[12px]">
        <MetaRow label="工作集内存" value={`${formatBytes(proc.memoryBytes)} (${proc.memoryPercent}%)`} mono />
        <MetaRow label="专用提交内存" value={formatBytes(proc.privateBytes)} mono />
        <MetaRow label="累计 CPU 耗时" value={formatCpuSeconds(proc.cpuSeconds)} mono />
        <MetaRow label="线程 / 句柄" value={`${proc.threads} 线程 · ${proc.handles} 句柄`} mono />
        <MetaRow
          label="启动时间"
          value={proc.startTimeMs ? formatRelativeTime(proc.startTimeMs) : '系统启动时'}
        />
        {details?.parentPid ? <MetaRow label="父进程 PID" value={`#${details.parentPid}`} mono /> : null}
      </div>

      {/* Priority Control */}
      {!proc.isProtected && (
        <div className="space-y-1.5">
          <label className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            CPU 调度优先级
          </label>
          <select
            value={priority}
            onChange={async (e) => {
              const next = e.target.value as ProcessPriority;
              setPriority(next);
              await onSetPriority(proc, next);
            }}
            className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[13px] text-[var(--ink-primary)] outline-none cursor-pointer"
          >
            <option value="High">高优先级 (High)</option>
            <option value="AboveNormal">高于标准 (AboveNormal)</option>
            <option value="Normal">标准优先级 (Normal)</option>
            <option value="BelowNormal">低于标准 (BelowNormal)</option>
            <option value="Idle">低优先级 / 空闲 (Idle)</option>
          </select>
        </div>
      )}

      {/* Executable Path & Command Line */}
      {(effectiveExe || details?.commandLine || loadingDetails) && (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 p-3.5 space-y-3 text-[12px]">
          {effectiveExe && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
                <span>可执行文件路径</span>
                <button
                  onClick={() => onCopy(effectiveExe)}
                  className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {copied ? <Check size={12} weight="bold" /> : <Copy size={12} />}
                  <span>{copied ? '已复制' : '复制'}</span>
                </button>
              </div>
              <div className="font-mono text-[11px] text-[var(--ink-secondary)] break-all leading-relaxed">
                {effectiveExe}
              </div>
            </div>
          )}

          <div className="space-y-1 pt-2 border-t border-[var(--border-subtle)]">
            <div className="text-[11px] text-[var(--ink-muted)]">启动命令行参数</div>
            <div className="font-mono text-[10.5px] text-[var(--ink-secondary)] break-all leading-relaxed max-h-[110px] overflow-y-auto">
              {loadingDetails ? '正在读取命令行...' : details?.commandLine || '无权限读取或为空'}
            </div>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="space-y-2 pt-1">
        {effectiveExe && (
          <button
            onClick={() => onRevealExe(effectiveExe)}
            className="w-full py-2 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface-muted)] hover:bg-slate-200/60 dark:hover:bg-white/10 text-[var(--ink-primary)] text-[12.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <FolderOpen size={15} />
            <span>打开程序所在目录</span>
          </button>
        )}

        {proc.isProtected || proc.isSelf ? (
          <div className="p-3 rounded-xl bg-emerald-500/[0.08] border border-emerald-500/25 flex items-center gap-2 text-[12px] text-emerald-700 dark:text-emerald-300">
            <ShieldCheck size={17} weight="duotone" className="shrink-0" />
            <span>
              {proc.isSelf
                ? '这是 DeskCraft 本地后台服务进程，已开启防误关保护'
                : 'Windows 核心系统进程，已禁止强制结束以保障系统稳定'}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={async () => {
                if (confirmMode !== 'single') {
                  setConfirmMode('single');
                  return;
                }
                await onKillProcess(proc, false);
              }}
              className={`py-2 px-3 rounded-xl text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                confirmMode === 'single'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'border border-rose-500/35 bg-rose-500/[0.07] hover:bg-rose-500/14 text-rose-600 dark:text-rose-400'
              }`}
            >
              <StopCircle size={15} weight="bold" />
              <span>{confirmMode === 'single' ? '确认结束?' : '结束进程'}</span>
            </button>

            <button
              onClick={async () => {
                if (confirmMode !== 'tree') {
                  setConfirmMode('tree');
                  return;
                }
                await onKillProcess(proc, true);
              }}
              className={`py-2 px-3 rounded-xl text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                confirmMode === 'tree'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'border border-rose-500/35 bg-rose-500/[0.07] hover:bg-rose-500/14 text-rose-600 dark:text-rose-400'
              }`}
            >
              <TreeStructure size={15} weight="duotone" />
              <span>{confirmMode === 'tree' ? '确认结束树?' : '结束进程树'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function MetaRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[var(--ink-muted)]">{label}</span>
      <span className={`${mono ? 'font-mono' : ''} font-medium text-[var(--ink-primary)] text-right`}>
        {value}
      </span>
    </div>
  );
}
