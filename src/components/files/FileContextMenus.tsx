import {
  CaretRight,
  Eye,
  PencilSimple,
  Copy,
  Scissors,
  ClipboardText,
  TextAa,
  Trash,
  Info,
  ArrowSquareOut,
  FolderOpen,
  FolderPlus,
  FilePlus,
  CheckSquare,
  ArrowsClockwise,
} from '@phosphor-icons/react';
import type { FileClipboardState, FileItem } from '../../types';
import { canEditInBrowser } from '../../utils/fileCapabilities';

interface ItemMenuProps {
  menu: { x: number; y: number; item: FileItem };
  selectedItems: FileItem[];
  selectedIds: Set<string>;
  clipboard: FileClipboardState | null;
  isRemote: boolean;
  onClose: () => void;
  onEnterFolder: (item: FileItem) => void;
  onOpenWorkbench: (item: FileItem, mode: 'preview' | 'edit') => void;
  onCopy: (items: FileItem[]) => void;
  onCut: (items: FileItem[]) => void;
  onPaste: () => void;
  onRename: (item: FileItem) => void;
  onTrash: (items: FileItem[]) => void;
  onShowProperties: (item: FileItem) => void;
  onOpenExternal: (item: FileItem) => void;
  onReveal: (item: FileItem) => void;
  onCopyPath: (path: string) => void;
}

export function FileItemContextMenu({
  menu,
  selectedItems,
  selectedIds,
  clipboard,
  isRemote,
  onClose,
  onEnterFolder,
  onOpenWorkbench,
  onCopy,
  onCut,
  onPaste,
  onRename,
  onTrash,
  onShowProperties,
  onOpenExternal,
  onReveal,
  onCopyPath,
}: ItemMenuProps) {
  const targets =
    selectedItems.length > 1 && selectedIds.has(menu.item.id)
      ? selectedItems
      : [menu.item];
  const multi = targets.length > 1;

  return (
    <div
      className="fixed inset-0 z-50"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        style={{ left: menu.x, top: menu.y }}
        onClick={(e) => e.stopPropagation()}
        className="fixed w-[224px] py-1.5 rounded-xl surface-float border border-[var(--border-strong)] shadow-xl text-[12.5px] text-[var(--ink-primary)] select-none"
      >
        <div className="px-3 py-1.5 text-[11px] font-semibold text-[var(--ink-muted)] truncate border-b border-[var(--border-subtle)] mb-1">
          {multi ? `已选中 ${targets.length} 个项目` : menu.item.name}
        </div>

        {!multi &&
          (menu.item.isDirectory ? (
            <button
              onClick={() => {
                onClose();
                onEnterFolder(menu.item);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-blue-500/10 hover:text-blue-600 cursor-pointer"
            >
              <CaretRight size={14} weight="bold" />
              <span>进入文件夹</span>
            </button>
          ) : (
            <>
              <button
                onClick={() => {
                  onClose();
                  onOpenWorkbench(menu.item, 'preview');
                }}
                className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-blue-500/10 hover:text-blue-600 cursor-pointer"
              >
                <Eye size={14} weight="duotone" />
                <span>直接预览</span>
              </button>
              {canEditInBrowser(menu.item) && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenWorkbench(menu.item, 'edit');
                  }}
                  className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-blue-500/10 hover:text-blue-600 font-semibold cursor-pointer"
                >
                  <PencilSimple size={14} weight="duotone" />
                  <span>在线编辑文件</span>
                </button>
              )}
            </>
          ))}

        <div className="my-1 border-t border-[var(--border-subtle)]" />

        <button
          onClick={() => {
            onClose();
            onCopy(targets);
          }}
          className="w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-blue-500/10 hover:text-blue-600 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Copy size={14} />
            <span>{multi ? `复制 ${targets.length} 项` : '复制'}</span>
          </span>
          <span className="text-[10.5px] font-mono text-[var(--ink-muted)]">Ctrl+C</span>
        </button>

        <button
          onClick={() => {
            onClose();
            onCut(targets);
          }}
          className="w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-blue-500/10 hover:text-blue-600 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Scissors size={14} />
            <span>{multi ? `剪切 ${targets.length} 项` : '剪切'}</span>
          </span>
          <span className="text-[10.5px] font-mono text-[var(--ink-muted)]">Ctrl+X</span>
        </button>

        {clipboard && !isRemote && (
          <button
            onClick={() => {
              onClose();
              onPaste();
            }}
            className="w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-blue-500/10 text-blue-600 dark:text-blue-400 font-semibold cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <ClipboardText size={14} />
              <span>粘贴 ({clipboard.items.length} 项)</span>
            </span>
            <span className="text-[10.5px] font-mono opacity-75">Ctrl+V</span>
          </button>
        )}

        {!multi && (
          <button
            onClick={() => {
              onClose();
              onRename(menu.item);
            }}
            className="w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <TextAa size={14} />
              <span>重命名</span>
            </span>
            <span className="text-[10.5px] font-mono text-[var(--ink-muted)]">F2</span>
          </button>
        )}

        <button
          onClick={() => {
            onClose();
            onTrash(targets);
          }}
          className="w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Trash size={14} />
            <span>{multi ? `移入回收站 (${targets.length} 项)` : '移入回收站'}</span>
          </span>
          <span className="text-[10.5px] font-mono opacity-70">Del</span>
        </button>

        {!multi && (
          <>
            <div className="my-1 border-t border-[var(--border-subtle)]" />
            <button
              onClick={() => {
                onClose();
                onShowProperties(menu.item);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-blue-500/10 hover:text-blue-600 font-semibold cursor-pointer"
            >
              <Info size={14} weight="duotone" className="text-blue-600" />
              <span>查看详细信息与属性</span>
            </button>
            <button
              onClick={() => {
                onClose();
                onOpenExternal(menu.item);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <ArrowSquareOut size={14} />
              <span>使用系统默认程序打开</span>
            </button>
            <button
              onClick={() => {
                onClose();
                onReveal(menu.item);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <FolderOpen size={14} />
              <span>在资源管理器中定位</span>
            </button>
            <button
              onClick={() => {
                onClose();
                onCopyPath(menu.item.path);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <Copy size={14} />
              <span>复制完整路径</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

interface BlankMenuProps {
  menu: { x: number; y: number };
  clipboard: FileClipboardState | null;
  isRemote: boolean;
  onClose: () => void;
  onPaste: () => void;
  onCreateFolder: () => void;
  onCreateFile: () => void;
  onSelectAll: () => void;
  onRefresh: () => void;
}

export function BlankAreaContextMenu({
  menu,
  clipboard,
  isRemote,
  onClose,
  onPaste,
  onCreateFolder,
  onCreateFile,
  onSelectAll,
  onRefresh,
}: BlankMenuProps) {
  return (
    <div
      className="fixed inset-0 z-50"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div
        style={{ left: menu.x, top: menu.y }}
        onClick={(e) => e.stopPropagation()}
        className="fixed w-[216px] py-1.5 rounded-xl surface-float border border-[var(--border-strong)] shadow-xl text-[12.5px] text-[var(--ink-primary)] select-none"
      >
        <button
          disabled={!clipboard || isRemote}
          onClick={() => {
            onClose();
            onPaste();
          }}
          className="w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-blue-500/10 hover:text-blue-600 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
        >
          <span className="flex items-center gap-2 font-semibold">
            <ClipboardText size={14} />
            <span>{clipboard ? `粘贴到此处 (${clipboard.items.length} 项)` : '粘贴'}</span>
          </span>
          <span className="text-[10.5px] font-mono text-[var(--ink-muted)]">Ctrl+V</span>
        </button>

        <div className="my-1 border-t border-[var(--border-subtle)]" />

        <button
          disabled={isRemote}
          onClick={() => {
            onClose();
            onCreateFolder();
          }}
          className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
        >
          <FolderPlus size={14} />
          <span>新建文件夹</span>
        </button>

        <button
          onClick={() => {
            onClose();
            onCreateFile();
          }}
          className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <FilePlus size={14} />
          <span>新建文档</span>
        </button>

        <div className="my-1 border-t border-[var(--border-subtle)]" />

        <button
          onClick={() => {
            onClose();
            onSelectAll();
          }}
          className="w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <CheckSquare size={14} />
            <span>全选当前目录</span>
          </span>
          <span className="text-[10.5px] font-mono text-[var(--ink-muted)]">Ctrl+A</span>
        </button>

        <button
          onClick={() => {
            onClose();
            onRefresh();
          }}
          className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <ArrowsClockwise size={14} />
          <span>刷新当前目录</span>
        </button>
      </div>
    </div>
  );
}
