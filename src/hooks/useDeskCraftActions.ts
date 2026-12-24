import { useCallback, useState } from 'react';
import type {
  FileItem,
  FileViewMode,
  ProcessItem,
  ProcessPriority,
  SoftwareItem,
  ToastMessage,
  WorkspaceScanResult,
} from '../types';
import { api } from '../api/client';

type NotifyFn = (
  title: string,
  description?: string,
  tone?: 'info' | 'success' | 'error',
  undoBatchId?: string
) => void;

interface UseDeskCraftActionsOptions {
  activeTab: string;
  subPath: string;
  scan: WorkspaceScanResult | null;
  setScan: React.Dispatch<React.SetStateAction<WorkspaceScanResult | null>>;
  scanCacheRef: React.MutableRefObject<Map<string, WorkspaceScanResult>>;
  setActiveTab: React.Dispatch<React.SetStateAction<string>>;
  setSubPath: React.Dispatch<React.SetStateAction<string>>;
  setViewMode: React.Dispatch<React.SetStateAction<FileViewMode>>;
  setSelectedFile: React.Dispatch<React.SetStateAction<FileItem | null>>;
  setSelectedApp: React.Dispatch<React.SetStateAction<SoftwareItem | null>>;
  selectedProc: ProcessItem | null;
  setSelectedProc: React.Dispatch<React.SetStateAction<ProcessItem | null>>;
  setSoftwareApps: React.Dispatch<React.SetStateAction<SoftwareItem[]>>;
  setWorkbenchState: React.Dispatch<
    React.SetStateAction<{ file: FileItem; mode: 'preview' | 'edit' } | null>
  >;
  setToasts: React.Dispatch<React.SetStateAction<ToastMessage[]>>;
  loadBootstrap: () => Promise<void>;
  loadWorkspaceScan: (workspaceId: string, nextSubPath?: string) => Promise<void>;
  refreshCurrentScan: () => Promise<void>;
  loadSoftware: (refresh?: boolean) => Promise<void>;
  loadProcesses: (silent?: boolean) => Promise<void>;
  notify: NotifyFn;
}

export function useDeskCraftActions({
  activeTab,
  subPath,
  scan,
  setScan,
  scanCacheRef,
  setActiveTab,
  setSubPath,
  setViewMode,
  setSelectedFile,
  setSelectedApp,
  selectedProc,
  setSelectedProc,
  setSoftwareApps,
  setWorkbenchState,
  setToasts,
  loadBootstrap,
  loadWorkspaceScan,
  refreshCurrentScan,
  loadSoftware,
  loadProcesses,
  notify,
}: UseDeskCraftActionsOptions) {
  const [classifying, setClassifying] = useState(false);

  const handleRenameFile = useCallback(
    async (item: FileItem, nextName: string) => {
      try {
        await api.renameItem(item.path, nextName, item.remoteHostId);
        notify('重命名成功', `${item.name} → ${nextName}`, 'success');
        await refreshCurrentScan();
      } catch (err) {
        notify('重命名失败', (err as Error).message, 'error');
      }
    },
    [notify, refreshCurrentScan]
  );

  const handleOpenFile = async (item: FileItem) => {
    try {
      await api.openPath(item.path);
    } catch (err) {
      notify('打开失败', (err as Error).message, 'error');
    }
  };

  const handleRevealFile = async (item: FileItem) => {
    try {
      await api.revealPath(item.path);
    } catch (err) {
      notify('定位失败', (err as Error).message, 'error');
    }
  };

  const handleAssignShelf = async (fileName: string, shelfId: string) => {
    if (!scan) return;
    setScan((prev) =>
      prev
        ? {
            ...prev,
            items: prev.items.map((i) => (i.name === fileName ? { ...i, shelfId } : i)),
          }
        : prev
    );
    setSelectedFile((prev) => (prev && prev.name === fileName ? { ...prev, shelfId } : prev));
    try {
      await api.assignFileShelf(activeTab, fileName, shelfId, scan.shelfScopeKey);
      notify('已更新主题分组', fileName, 'success');
    } catch (err) {
      notify('保存分组失败', (err as Error).message, 'error');
      loadWorkspaceScan(activeTab, subPath);
    }
  };

  const handleSmartClassify = async () => {
    if (classifying) return;
    setClassifying(true);
    try {
      const res = await api.smartClassify(activeTab, subPath);
      scanCacheRef.current.clear();
      await loadWorkspaceScan(activeTab, subPath);
      setViewMode('shelves');
      notify(
        res.usedAi ? 'AI 虚拟归类已完成（未改动桌面）' : '虚拟归类已完成（未改动桌面）',
        `已在视图中归纳 ${res.classifiedCount} 项至 ${res.shelfCount} 个虚拟盒，磁盘文件 0 移动`,
        'success'
      );
    } catch (err) {
      notify('虚拟归类失败', (err as Error).message, 'error');
    } finally {
      setClassifying(false);
    }
  };

  const handleResetShelves = async () => {
    if (!scan) return;
    try {
      await api.resetShelves(activeTab, scan.shelfScopeKey);
      await loadWorkspaceScan(activeTab, subPath);
      notify('已恢复默认语义主题分类', undefined, 'info');
    } catch (err) {
      notify('恢复失败', (err as Error).message, 'error');
    }
  };

  const handleCreateShelf = async (name: string, accent: string) => {
    try {
      await api.createShelf(activeTab, { name, accent, scopeKey: scan?.shelfScopeKey });
      notify('已创建自定义主题盒', `「${name}」已添加到画布`, 'success');
      await loadWorkspaceScan(activeTab, subPath);
    } catch (err) {
      notify('创建失败', (err as Error).message, 'error');
    }
  };

  const handleDeleteShelf = async (shelfId: string) => {
    try {
      await api.deleteShelf(activeTab, shelfId, scan?.shelfScopeKey);
      notify('已移除自定义主题盒', '项目已自动回到默认主题分组', 'info');
      await loadWorkspaceScan(activeTab, subPath);
    } catch (err) {
      notify('移除失败', (err as Error).message, 'error');
    }
  };

  const handleCreateNewFile = async (fileName: string) => {
    if (!scan) return;
    try {
      const created = await api.createTextFile(scan.path, fileName, '', scan.remoteHostId);
      const refreshed = await api.scanWorkspace(activeTab, subPath);
      setScan(refreshed);
      const found = refreshed.items.find((i) => i.path === created.path);
      if (found) setWorkbenchState({ file: found, mode: 'edit' });
      notify(scan.isRemote ? '已在远程电脑新建文档' : '已新建本地文档', created.name, 'success');
    } catch (err) {
      notify('新建文档失败', (err as Error).message, 'error');
      throw err;
    }
  };

  const handleUndo = async (batchId: string, toastId?: string) => {
    try {
      const res = await api.undoOrganize(batchId);
      if (toastId) setToasts((prev) => prev.filter((t) => t.id !== toastId));
      notify('已一键撤回整理', `成功还原 ${res.restoredCount} 个文件到原路径`, 'success');
      if (activeTab !== 'software' && activeTab !== 'processes') {
        await loadWorkspaceScan(activeTab, subPath);
      }
    } catch (err) {
      notify('撤回失败', (err as Error).message, 'error');
    }
  };

  const handleRemoveWorkspace = async (id: string) => {
    try {
      await api.removeWorkspace(id);
      if (activeTab === id) {
        setActiveTab('desktop');
        setSubPath('');
      }
      await loadBootstrap();
      notify('已从侧栏移除该文件夹', '本地真实文件未被修改', 'info');
    } catch (err) {
      notify('移除失败', (err as Error).message, 'error');
    }
  };

  // Software handlers
  const handleLaunchApp = async (app: SoftwareItem) => {
    try {
      await api.launchSoftware(app.id);
      notify(`正在启动 ${app.name}`, undefined, 'success');
      setSoftwareApps((prev) =>
        prev.map((a) =>
          a.id === app.id
            ? { ...a, launchCount: a.launchCount + 1, lastLaunchedAt: Date.now() }
            : a
        )
      );
      setTimeout(() => loadProcesses(true), 1800);
    } catch (err) {
      notify('启动失败', (err as Error).message, 'error');
    }
  };

  const handleUpdateAppMeta = async (
    app: SoftwareItem,
    patch: Partial<Pick<SoftwareItem, 'pinned' | 'category' | 'note'>>
  ) => {
    setSoftwareApps((prev) => prev.map((a) => (a.id === app.id ? { ...a, ...patch } : a)));
    setSelectedApp((prev) => (prev && prev.id === app.id ? { ...prev, ...patch } : prev));
    try {
      await api.updateSoftwareMeta(app.id, patch);
    } catch (err) {
      notify('保存设置失败', (err as Error).message, 'error');
    }
  };

  const handleOpenInstallDir = async (app: SoftwareItem) => {
    if (!app.installLocation) return;
    try {
      await api.openPath(app.installLocation);
    } catch (err) {
      notify('无法打开安装目录', (err as Error).message, 'error');
    }
  };

  const handleUninstallApp = async (app: SoftwareItem) => {
    try {
      await api.uninstallSoftware(app.id);
      notify('已唤起系统卸载向导', `请在系统窗口中确认卸载 ${app.name}`, 'info');
    } catch (err) {
      notify('调用卸载程序失败', (err as Error).message, 'error');
    }
  };

  const handleRemoveCustomApp = async (app: SoftwareItem) => {
    try {
      await api.removeCustomSoftware(app.id);
      setSelectedApp(null);
      await loadSoftware(false);
      notify('已移除自定义软件', app.name, 'info');
    } catch (err) {
      notify('移除失败', (err as Error).message, 'error');
    }
  };

  // Process handlers
  const handleKillPid = async (proc: ProcessItem, includeTree = false) => {
    try {
      await api.killProcess(proc.pid, includeTree);
      notify(
        includeTree ? `已结束进程树 ${proc.displayName}` : `已结束进程 ${proc.displayName}`,
        `PID #${proc.pid} 已终止`,
        'success'
      );
      if (selectedProc?.pid === proc.pid) setSelectedProc(null);
      await loadProcesses(true);
    } catch (err) {
      notify('结束进程失败', (err as Error).message, 'error');
    }
  };

  const handleKillGroup = async (name: string, count: number) => {
    try {
      await api.killProcessGroup(name);
      notify(`已结束整组进程 ${name}`, `已终止 ${count} 个相关进程`, 'success');
      if (selectedProc?.name.toLowerCase() === name.toLowerCase()) setSelectedProc(null);
      await loadProcesses(true);
    } catch (err) {
      notify('结束整组失败', (err as Error).message, 'error');
    }
  };

  const handleSetPriority = async (proc: ProcessItem, priority: ProcessPriority) => {
    try {
      await api.setProcessPriority(proc.pid, priority);
      notify('已调整进程优先级', `${proc.displayName} (#${proc.pid}) → ${priority}`, 'success');
      await loadProcesses(true);
    } catch (err) {
      notify('调整优先级失败', (err as Error).message, 'error');
    }
  };

  const handleRevealExe = async (exePath: string) => {
    try {
      await api.revealPath(exePath);
    } catch (err) {
      notify('定位失败', (err as Error).message, 'error');
    }
  };

  return {
    classifying,
    handleRenameFile,
    handleOpenFile,
    handleRevealFile,
    handleAssignShelf,
    handleSmartClassify,
    handleResetShelves,
    handleCreateShelf,
    handleDeleteShelf,
    handleCreateNewFile,
    handleUndo,
    handleRemoveWorkspace,
    handleLaunchApp,
    handleUpdateAppMeta,
    handleOpenInstallDir,
    handleUninstallApp,
    handleRemoveCustomApp,
    handleKillPid,
    handleKillGroup,
    handleSetPriority,
    handleRevealExe,
  };
}
