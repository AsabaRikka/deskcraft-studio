import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FileClipboardState, FileItem, WorkspaceScanResult } from '../types';
import { api } from '../api/client';

interface Options {
  activeTab: string;
  subPath: string;
  scan: WorkspaceScanResult | null;
  sortedItems: FileItem[];
  disabled: boolean;
  onRefreshScan: () => Promise<void>;
  onClearSelectedFile: () => void;
  onRenameFile: (item: FileItem, nextName: string) => Promise<void>;
  onPreviewFile: (item: FileItem) => void;
  onCloseMenus: () => void;
  notify: (
    title: string,
    description?: string,
    tone?: 'info' | 'success' | 'error',
    undoBatchId?: string
  ) => void;
}

export function useDesktopClipboard({
  activeTab,
  scan,
  sortedItems,
  disabled,
  onRefreshScan,
  onClearSelectedFile,
  onRenameFile,
  onPreviewFile,
  onCloseMenus,
  notify,
}: Options) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [clipboard, setClipboard] = useState<FileClipboardState | null>(null);

  const selectedFileItems = useMemo(
    () => sortedItems.filter((item) => selectedIds.has(item.id)),
    [sortedItems, selectedIds]
  );

  const handleCopyItems = useCallback(
    (targets: FileItem[]) => {
      if (targets.length === 0) return;
      if (targets.some((t) => t.remoteHostId)) {
        notify('暂仅支持本机工作区文件复制粘贴', '远程文件请通过已挂载的本地盘符操作', 'info');
        return;
      }
      setClipboard({
        mode: 'copy',
        items: targets.map((t) => ({ id: t.id, name: t.name, path: t.path, isDirectory: t.isDirectory })),
      });
      notify(
        `已复制 ${targets.length} 个项目`,
        targets.length === 1 ? `${targets[0].name} · 按 Ctrl+V 粘贴到目标目录` : '按 Ctrl+V 粘贴到任意目录',
        'info'
      );
    },
    [notify]
  );

  const handleCutItems = useCallback(
    (targets: FileItem[]) => {
      if (targets.length === 0) return;
      if (targets.some((t) => t.remoteHostId)) {
        notify('暂仅支持本机工作区文件剪切移动', '远程文件请通过已挂载的本地盘符操作', 'info');
        return;
      }
      setClipboard({
        mode: 'cut',
        items: targets.map((t) => ({ id: t.id, name: t.name, path: t.path, isDirectory: t.isDirectory })),
      });
      notify(
        `已剪切 ${targets.length} 个项目`,
        targets.length === 1 ? `${targets[0].name} · 按 Ctrl+V 移动到目标目录` : '进入目标文件夹后按 Ctrl+V 移动',
        'info'
      );
    },
    [notify]
  );

  const handlePasteHere = useCallback(async () => {
    if (!clipboard || clipboard.items.length === 0 || !scan || scan.isRemote) return;
    const fromPaths = clipboard.items.map((x) => x.path);
    try {
      if (clipboard.mode === 'copy') {
        const res = await api.copyFiles(fromPaths, scan.path);
        await onRefreshScan();
        notify(
          `已粘贴 ${res.copiedCount} 个项目`,
          res.errors.length > 0 ? `${res.errors.length} 项跳过：${res.errors[0].reason}` : `目标目录：${scan.path}`,
          res.copiedCount > 0 ? 'success' : 'error'
        );
      } else {
        const res = await api.moveFilesBatch(fromPaths, scan.path);
        setClipboard(null);
        setSelectedIds(new Set());
        await onRefreshScan();
        notify(
          `已移动 ${res.movedCount} 个项目`,
          res.errors.length > 0 ? `${res.errors.length} 项跳过：${res.errors[0].reason}` : '可随时一键撤回',
          res.movedCount > 0 ? 'success' : 'error',
          res.batch?.id
        );
      }
    } catch (err) {
      notify('粘贴失败', (err as Error).message, 'error');
    }
  }, [clipboard, scan, onRefreshScan, notify]);

  const handleMoveItemsToDir = useCallback(
    async (fromPaths: string[], toDir: string, folderName: string) => {
      if (fromPaths.length === 0) return;
      try {
        const res = await api.moveFilesBatch(fromPaths, toDir);
        setSelectedIds(new Set());
        await onRefreshScan();
        notify(
          `已移入「${folderName}」(${res.movedCount} 项)`,
          '支持随时一键撤回',
          'success',
          res.batch?.id
        );
      } catch (err) {
        notify('移动失败', (err as Error).message, 'error');
      }
    },
    [onRefreshScan, notify]
  );

  const handleTrashItems = useCallback(
    async (targets: FileItem[]) => {
      if (targets.length === 0) return;
      if (targets.some((t) => t.remoteHostId)) {
        notify('远程文件暂不支持网页端直接删除', '请通过本地挂载盘删除', 'info');
        return;
      }
      const label = targets.length === 1 ? `「${targets[0].name}」` : `这 ${targets.length} 个项目`;
      if (!window.confirm(`确定将 ${label} 移入 Windows 回收站吗？\n（可在系统回收站中随时恢复）`)) {
        return;
      }
      try {
        const res = await api.trashFiles(targets.map((t) => t.path));
        setSelectedIds(new Set());
        onClearSelectedFile();
        await onRefreshScan();
        notify(`已移入回收站 (${res.trashedCount} 项)`, '如需恢复可打开 Windows 回收站还原', 'success');
      } catch (err) {
        notify('移入回收站失败', (err as Error).message, 'error');
      }
    },
    [onClearSelectedFile, onRefreshScan, notify]
  );

  const handleCreateSubFolder = useCallback(async () => {
    if (!scan || scan.isRemote) return;
    const name = window.prompt('请输入新建文件夹名称：', '新建文件夹');
    if (!name || !name.trim()) return;
    try {
      await api.createFolder(scan.path, name.trim());
      await onRefreshScan();
      notify('已新建文件夹', name.trim(), 'success');
    } catch (err) {
      notify('新建文件夹失败', (err as Error).message, 'error');
    }
  }, [scan, onRefreshScan, notify]);

  const handlePromptRename = useCallback(
    async (item: FileItem) => {
      const next = window.prompt('输入新的文件或文件夹名称：', item.name);
      if (!next || !next.trim() || next.trim() === item.name) return;
      await onRenameFile(item, next.trim());
    },
    [onRenameFile]
  );

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (activeTab === 'software' || activeTab === 'processes' || disabled) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) {
        return;
      }
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'a') {
        e.preventDefault();
        setSelectedIds(new Set(sortedItems.map((i) => i.id)));
      } else if ((e.ctrlKey || e.metaKey) && key === 'c' && selectedFileItems.length > 0) {
        e.preventDefault();
        handleCopyItems(selectedFileItems);
      } else if ((e.ctrlKey || e.metaKey) && key === 'x' && selectedFileItems.length > 0) {
        e.preventDefault();
        handleCutItems(selectedFileItems);
      } else if ((e.ctrlKey || e.metaKey) && key === 'v' && clipboard) {
        e.preventDefault();
        handlePasteHere();
      } else if (e.key === 'Delete' && selectedFileItems.length > 0) {
        e.preventDefault();
        handleTrashItems(selectedFileItems);
      } else if (e.key === 'F2' && selectedFileItems.length === 1) {
        e.preventDefault();
        handlePromptRename(selectedFileItems[0]);
      } else if (e.code === 'Space' && selectedFileItems.length === 1 && !selectedFileItems[0].isDirectory) {
        e.preventDefault();
        onPreviewFile(selectedFileItems[0]);
      } else if (e.key === 'Escape') {
        onCloseMenus();
        if (selectedIds.size > 0) setSelectedIds(new Set());
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    disabled,
    sortedItems,
    selectedFileItems,
    clipboard,
    selectedIds.size,
    handleCopyItems,
    handleCutItems,
    handlePasteHere,
    handleTrashItems,
    handlePromptRename,
    onPreviewFile,
    onCloseMenus,
  ]);

  return {
    selectedIds,
    setSelectedIds,
    selectedFileItems,
    clipboard,
    setClipboard,
    handleCopyItems,
    handleCutItems,
    handlePasteHere,
    handleMoveItemsToDir,
    handleTrashItems,
    handleCreateSubFolder,
    handlePromptRename,
  };
}
