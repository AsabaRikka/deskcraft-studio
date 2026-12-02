import { Copy, Scissors, ClipboardText, TextAa, Trash, X } from '@phosphor-icons/react';
import type { FileClipboardState, FileItem } from '../../types';

interface Props {
  selectedItems: FileItem[];
  clipboard: FileClipboardState | null;
  isRemote: boolean;
  onCopy: (items: FileItem[]) => void;
  onCut: (items: FileItem[]) => void;
  onPaste: () => void;
  onRename: (item: FileItem) => void;
  onTrash: (items: FileItem[]) => void;
  onClearSelection: () => void;
  onClearClipboard: () => void;
}

export function SelectionActionDock({
  selectedItems,
  clipboard,
  isRemote,
  onCopy,
  onCut,
  onPaste,
  onRename,
  onTrash,
  onClearSelection,
  onClearClipboard,
}: Props) {
  if (selectedItems.length === 0 && (!clipboard || clipboard.items.length === 0)) {
    return null;
  }

  return (
    <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 surface-float border border-[var(--border-strong)] rounded-2xl px-3.5 py-2 shadow-2xl flex items-center gap-2 text-[12.5px]">
      {selectedItems.length > 0 ? (
        <>
          <span className="px-2 py-0.5 rounded-lg bg-blue-600 text-white font-bold text-[12px]">
            已选 {selectedItems.length} 项
          </span>
          <button
            onClick={() => onCopy(selectedItems)}
            className="px-2.5 py-1 rounded-lg hover:bg-black/6 dark:hover:bg-white/10 text-[var(--ink-primary)] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Copy size={14} />
            <span>复制</span>
          </button>
          <button
            onClick={() => onCut(selectedItems)}
            className="px-2.5 py-1 rounded-lg hover:bg-black/6 dark:hover:bg-white/10 text-[var(--ink-primary)] font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Scissors size={14} />
            <span>剪切</span>
          </button>
          {clipboard && !isRemote && (
            <button
              onClick={onPaste}
              className="px-2.5 py-1 rounded-lg bg-blue-600/12 hover:bg-blue-600/20 text-blue-700 dark:text-blue-300 font-semibold flex items-center gap-1 cursor-pointer"
            >
              <ClipboardText size={14} />
              <span>粘贴 ({clipboard.items.length})</span>
            </button>
          )}
          {selectedItems.length === 1 && (
            <button
              onClick={() => onRename(selectedItems[0])}
              className="px-2.5 py-1 rounded-lg hover:bg-black/6 dark:hover:bg-white/10 text-[var(--ink-primary)] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <TextAa size={14} />
              <span>重命名</span>
            </button>
          )}
          <button
            onClick={() => onTrash(selectedItems)}
            className="px-2.5 py-1 rounded-lg hover:bg-rose-500/12 text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Trash size={14} />
            <span>回收站</span>
          </button>
          <div className="w-px h-4 bg-[var(--border-subtle)]" />
          <button
            onClick={onClearSelection}
            title="取消选中 (Esc)"
            className="w-6 h-6 rounded-lg hover:bg-black/6 dark:hover:bg-white/10 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] flex items-center justify-center cursor-pointer"
          >
            <X size={14} />
          </button>
        </>
      ) : clipboard ? (
        <>
          <span className="text-[var(--ink-secondary)] font-medium">
            已{clipboard.mode === 'cut' ? '剪切' : '复制'}{' '}
            <strong className="text-[var(--ink-primary)]">{clipboard.items.length}</strong> 项
          </span>
          {!isRemote && (
            <button
              onClick={onPaste}
              className="px-3 py-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ClipboardText size={14} weight="bold" />
              <span>粘贴到当前目录 (Ctrl+V)</span>
            </button>
          )}
          <button
            onClick={onClearClipboard}
            className="w-6 h-6 rounded-lg hover:bg-black/6 dark:hover:bg-white/10 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] flex items-center justify-center cursor-pointer"
          >
            <X size={14} />
          </button>
        </>
      ) : null}
    </div>
  );
}
