import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { WarningCircle, ArrowsClockwise } from '@phosphor-icons/react';
import type {
  FileItem,
  FileViewMode,
  ProcessItem,
  ProcessPriority,
  ProcessScanResult,
  SoftwareItem,
  SortMode,
  ToastMessage,
  WorkspaceEntry,
  WorkspaceScanResult,
} from './types';
import { api } from './api/client';
import { FILE_CATEGORY_META } from './utils/format';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { FileShelvesView } from './components/FileShelvesView';
import { FileGridView } from './components/FileGridView';
import { StorageTreemapView } from './components/StorageTreemapView';
import { SoftwareHubView } from './components/SoftwareHubView';
import { ProcessManagerView } from './components/ProcessManagerView';
import { InspectorDrawer } from './components/InspectorDrawer';
import { OrganizeModal } from './components/OrganizeModal';
import { AddFolderModal } from './components/AddFolderModal';
import { CreateShelfModal } from './components/CreateShelfModal';
import { CommandPalette } from './components/CommandPalette';
import { ToastHost } from './components/ToastHost';

import type { SuiteId } from './components/SuiteSwitcher';

interface DeskCraftAppProps {
  onSwitchSuite?: (target: SuiteId) => void;
}

export default function App({ onSwitchSuite }: DeskCraftAppProps = {}) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('deskcraft-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [workspaces, setWorkspaces] = useState<WorkspaceEntry[]>([]);
  const [knownPaths, setKnownPaths] = useState({
    desktop: '',
    downloads: '',
    documents: '',
    pictures: '',
  });
  const [activeTab, setActiveTab] = useState<string>('desktop');
  const [viewMode, setViewMode] = useState<FileViewMode>('shelves');
  const [sortMode, setSortMode] = useState<SortMode>('mtime');
  const [searchQuery, setSearchQuery] = useState('');

  const [scan, setScan] = useState<WorkspaceScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const [softwareApps, setSoftwareApps] = useState<SoftwareItem[]>([]);
  const [loadingSoftware, setLoadingSoftware] = useState(false);

  const [processData, setProcessData] = useState<ProcessScanResult | null>(null);
  const [loadingProcesses, setLoadingProcesses] = useState(false);
  const [autoRefreshProcesses, setAutoRefreshProcesses] = useState(true);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [memHistory, setMemHistory] = useState<number[]>([]);

  const [selectedFile, setSelectedFile] = useState<FileItem | null>(null);
  const [selectedApp, setSelectedApp] = useState<SoftwareItem | null>(null);
  const [selectedProc, setSelectedProc] = useState<ProcessItem | null>(null);

  const [showAddFolder, setShowAddFolder] = useState(false);
  const [showOrganize, setShowOrganize] = useState(false);
  const [showCreateShelf, setShowCreateShelf] = useState(false);
  const [showCommand, setShowCommand] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback(
    (
      title: string,
      description?: string,
      tone: 'info' | 'success' | 'error' = 'info',
      undoBatchId?: string
    ) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone, undoBatchId }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, undoBatchId ? 9000 : 4200);
    },
    []
  );

  // Sync theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('deskcraft-theme', theme);
  }, [theme]);

  // Global Ctrl+K shortcut
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommand((v) => !v);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await api.bootstrap();
      setWorkspaces(res.workspaces);
      setKnownPaths(res.knownPaths);
    } catch (err) {
      notify('连接本地服务失败', (err as Error).message, 'error');
    }
  }, [notify]);

  const loadWorkspaceScan = useCallback(async (workspaceId: string) => {
    setScanning(true);
    setScanError(null);
    try {
      const data = await api.scanWorkspace(workspaceId);
      setScan(data);
      setSelectedFile((prev) =>
        prev ? data.items.find((i) => i.path === prev.path) || null : null
      );
    } catch (err) {
      setScanError((err as Error).message);
    } finally {
      setScanning(false);
    }
  }, []);

  const loadSoftware = useCallback(
    async (refresh = false) => {
      setLoadingSoftware(true);
      try {
        const res = await api.listSoftware(refresh);
        setSoftwareApps(res.apps);
        setSelectedApp((prev) =>
          prev ? res.apps.find((a) => a.id === prev.id) || null : null
        );
      } catch (err) {
        notify('扫描本机软件失败', (err as Error).message, 'error');
      } finally {
        setLoadingSoftware(false);
      }
    },
    [notify]
  );

  const loadProcesses = useCallback(async (silent = false) => {
    if (!silent) setLoadingProcesses(true);
    try {
      const res = await api.listProcesses();
      setProcessData(res);
      setCpuHistory((prev) => [...prev.slice(-19), res.system.cpuPercent]);
      setMemHistory((prev) => [...prev.slice(-19), res.system.memoryPercent]);
      setSelectedProc((prev) =>
        prev ? res.processes.find((p) => p.pid === prev.pid) || null : null
      );
    } catch (err) {
      if (!silent) notify('获取系统进程失败', (err as Error).message, 'error');
    } finally {
      if (!silent) setLoadingProcesses(false);
    }
  }, [notify]);

  // Initial load
  useEffect(() => {
    loadBootstrap();
    loadSoftware(false);
    loadProcesses(true);
  }, [loadBootstrap, loadSoftware, loadProcesses]);

  // Auto-poll processes every 3s while on Processes tab
  useEffect(() => {
    if (activeTab !== 'processes') return;
    loadProcesses(false);
    if (!autoRefreshProcesses) return;
    const timer = setInterval(() => {
      loadProcesses(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [activeTab, autoRefreshProcesses, loadProcesses]);

  // Scan when workspace tab changes
  useEffect(() => {
    if (activeTab !== 'software' && activeTab !== 'processes') {
      setSelectedApp(null);
      setSelectedProc(null);
      setSearchQuery('');
      loadWorkspaceScan(activeTab);
    } else if (activeTab === 'software') {
      setSelectedFile(null);
      setSelectedProc(null);
    } else if (activeTab === 'processes') {
      setSelectedFile(null);
      setSelectedApp(null);
    }
  }, [activeTab, loadWorkspaceScan]);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeTab) || workspaces[0] || null,
    [workspaces, activeTab]
  );

  const runningExeSet = useMemo(() => {
    const set = new Set<string>();
    for (const p of processData?.processes || []) {
      set.add(p.name.toLowerCase());
    }
    return set;
  }, [processData]);

  const filteredAndSortedItems = useMemo(() => {
    if (!scan) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? scan.items.filter(
          (i) => i.name.toLowerCase().includes(q) || i.ext.toLowerCase().includes(q)
        )
      : scan.items;

    return [...list].sort((a, b) => {
      if (sortMode === 'size') return b.size - a.size;
      if (sortMode === 'name') return a.name.localeCompare(b.name, 'zh-CN');
      if (sortMode === 'category') {
        const diff =
          (FILE_CATEGORY_META[a.category]?.order ?? 9) -
          (FILE_CATEGORY_META[b.category]?.order ?? 9);
        return diff !== 0 ? diff : a.name.localeCompare(b.name, 'zh-CN');
      }
      return b.mtimeMs - a.mtimeMs;
    });
  }, [scan, searchQuery, sortMode]);

  // File handlers
  async function handleOpenFile(item: FileItem) {
    try {
      await api.openPath(item.path);
    } catch (err) {
      notify('打开失败', (err as Error).message, 'error');
    }
  }

  async function handleRevealFile(item: FileItem) {
    try {
      await api.revealPath(item.path);
    } catch (err) {
      notify('定位失败', (err as Error).message, 'error');
    }
  }

  async function handleRenameFile(item: FileItem, nextName: string) {
    try {
      await api.renameItem(item.path, nextName);
      notify('重命名成功', `${item.name} → ${nextName}`, 'success');
      await loadWorkspaceScan(activeTab);
    } catch (err) {
      notify('重命名失败', (err as Error).message, 'error');
    }
  }

  async function handleAssignShelf(fileName: string, shelfId: string) {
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
      await api.assignFileShelf(activeTab, fileName, shelfId);
      notify('已移入收纳盒', fileName, 'success');
    } catch (err) {
      notify('保存分组失败', (err as Error).message, 'error');
      loadWorkspaceScan(activeTab);
    }
  }

  async function handleCreateShelf(name: string, accent: string) {
    try {
      await api.createShelf(activeTab, { name, accent });
      notify('已创建收纳盒', `「${name}」已添加到空间画布`, 'success');
      await loadWorkspaceScan(activeTab);
    } catch (err) {
      notify('创建收纳盒失败', (err as Error).message, 'error');
    }
  }

  async function handleDeleteShelf(shelfId: string) {
    try {
      await api.deleteShelf(activeTab, shelfId);
      notify('已移除自定义收纳盒', '盒子中的文件已还原为智能默认分类', 'info');
      await loadWorkspaceScan(activeTab);
    } catch (err) {
      notify('移除失败', (err as Error).message, 'error');
    }
  }

  async function handleUndo(batchId: string, toastId?: string) {
    try {
      const res = await api.undoOrganize(batchId);
      if (toastId) setToasts((prev) => prev.filter((t) => t.id !== toastId));
      notify('已一键撤回整理', `成功还原 ${res.restoredCount} 个文件到原路径`, 'success');
      if (activeTab !== 'software' && activeTab !== 'processes') {
        await loadWorkspaceScan(activeTab);
      }
    } catch (err) {
      notify('撤回失败', (err as Error).message, 'error');
    }
  }

  async function handleRemoveWorkspace(id: string) {
    try {
      await api.removeWorkspace(id);
      if (activeTab === id) setActiveTab('desktop');
      await loadBootstrap();
      notify('已从侧栏移除该文件夹', '本地真实文件未被修改', 'info');
    } catch (err) {
      notify('移除失败', (err as Error).message, 'error');
    }
  }

  // Software handlers
  async function handleLaunchApp(app: SoftwareItem) {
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
  }

  async function handleUpdateAppMeta(
    app: SoftwareItem,
    patch: Partial<Pick<SoftwareItem, 'pinned' | 'category' | 'note'>>
  ) {
    setSoftwareApps((prev) => prev.map((a) => (a.id === app.id ? { ...a, ...patch } : a)));
    setSelectedApp((prev) => (prev && prev.id === app.id ? { ...prev, ...patch } : prev));
    try {
      await api.updateSoftwareMeta(app.id, patch);
    } catch (err) {
      notify('保存设置失败', (err as Error).message, 'error');
    }
  }

  async function handleOpenInstallDir(app: SoftwareItem) {
    if (!app.installLocation) return;
    try {
      await api.openPath(app.installLocation);
    } catch (err) {
      notify('无法打开安装目录', (err as Error).message, 'error');
    }
  }

  async function handleUninstallApp(app: SoftwareItem) {
    try {
      await api.uninstallSoftware(app.id);
      notify('已唤起系统卸载向导', `请在系统窗口中确认卸载 ${app.name}`, 'info');
    } catch (err) {
      notify('调用卸载程序失败', (err as Error).message, 'error');
    }
  }

  async function handleRemoveCustomApp(app: SoftwareItem) {
    try {
      await api.removeCustomSoftware(app.id);
      setSelectedApp(null);
      await loadSoftware(false);
      notify('已移除自定义软件', app.name, 'info');
    } catch (err) {
      notify('移除失败', (err as Error).message, 'error');
    }
  }

  // Process handlers
  async function handleKillPid(proc: ProcessItem, includeTree = false) {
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
  }

  async function handleKillGroup(name: string, count: number) {
    try {
      await api.killProcessGroup(name);
      notify(`已结束整组进程 ${name}`, `已终止 ${count} 个相关进程`, 'success');
      if (selectedProc?.name.toLowerCase() === name.toLowerCase()) setSelectedProc(null);
      await loadProcesses(true);
    } catch (err) {
      notify('结束整组失败', (err as Error).message, 'error');
    }
  }

  async function handleSetPriority(proc: ProcessItem, priority: ProcessPriority) {
    try {
      await api.setProcessPriority(proc.pid, priority);
      notify('已调整进程优先级', `${proc.displayName} (#${proc.pid}) → ${priority}`, 'success');
      await loadProcesses(true);
    } catch (err) {
      notify('调整优先级失败', (err as Error).message, 'error');
    }
  }

  async function handleRevealExe(exePath: string) {
    try {
      await api.revealPath(exePath);
    } catch (err) {
      notify('定位失败', (err as Error).message, 'error');
    }
  }

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Left Navigation Rail */}
      <Sidebar
        workspaces={workspaces}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenAddFolder={() => setShowAddFolder(true)}
        onRemoveWorkspace={handleRemoveWorkspace}
        onOpenCommandPalette={() => setShowCommand(true)}
        softwareCount={softwareApps.length}
        processCount={processData?.system.processCount || 0}
        activeStats={scan?.stats}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onSwitchSuite={onSwitchSuite}
      />

      {/* Main Content Workspace */}
      <main className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {activeTab === 'software' ? (
          <SoftwareHubView
            apps={softwareApps}
            loading={loadingSoftware}
            runningExeSet={runningExeSet}
            selectedAppId={selectedApp?.id || null}
            onSelectApp={setSelectedApp}
            onLaunchApp={handleLaunchApp}
            onTogglePin={(app) => handleUpdateAppMeta(app, { pinned: !app.pinned })}
            onOpenInstallDir={handleOpenInstallDir}
            onManageProcesses={() => setActiveTab('processes')}
            onRefresh={() => loadSoftware(true)}
            onAddedCustomApp={() => loadSoftware(false)}
            onNotify={(t, d, tone) => notify(t, d, tone)}
          />
        ) : activeTab === 'processes' ? (
          <ProcessManagerView
            data={processData}
            loading={loadingProcesses}
            autoRefresh={autoRefreshProcesses}
            onToggleAutoRefresh={() => setAutoRefreshProcesses((v) => !v)}
            onRefresh={() => loadProcesses(false)}
            cpuHistory={cpuHistory}
            memHistory={memHistory}
            selectedPid={selectedProc?.pid || null}
            onSelectProcess={setSelectedProc}
            onKillPid={handleKillPid}
            onKillGroup={handleKillGroup}
            onRevealExe={handleRevealExe}
          />
        ) : (
          <>
            {activeWorkspace && (
              <TopBar
                workspace={activeWorkspace}
                viewMode={viewMode}
                onChangeViewMode={setViewMode}
                sortMode={sortMode}
                onChangeSortMode={setSortMode}
                searchQuery={searchQuery}
                onChangeSearchQuery={setSearchQuery}
                onRefresh={() => loadWorkspaceScan(activeTab)}
                isRefreshing={scanning}
                onOpenExplorer={() => api.openPath(activeWorkspace.path)}
                onOpenOrganize={() => setShowOrganize(true)}
                onCreateShelf={() => setShowCreateShelf(true)}
                hasUndoHistory={Boolean(scan && scan.history.length > 0)}
                onQuickUndo={() => {
                  if (scan?.history[0]) handleUndo(scan.history[0].id);
                }}
              />
            )}

            <div className="flex-1 overflow-y-auto spatial-canvas-bg">
              {scanError ? (
                <div className="p-10 max-w-lg mx-auto mt-12 surface-card rounded-2xl text-center space-y-3">
                  <WarningCircle size={32} weight="duotone" className="text-rose-500 mx-auto" />
                  <div className="text-[15px] font-bold">读取本地目录失败</div>
                  <p className="text-[12.5px] text-[var(--ink-muted)]">{scanError}</p>
                  <button
                    onClick={() => loadWorkspaceScan(activeTab)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-[13px] font-semibold cursor-pointer"
                  >
                    <ArrowsClockwise size={14} />
                    <span>重新扫描</span>
                  </button>
                </div>
              ) : !scan || (scanning && scan.workspaceId !== activeTab) ? (
                <div className="p-6 max-w-[1640px] mx-auto grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="surface-card rounded-2xl p-5 h-[220px] animate-pulse space-y-3"
                    >
                      <div className="h-4 w-1/3 rounded bg-slate-200 dark:bg-white/10" />
                      <div className="h-10 rounded-xl bg-slate-100 dark:bg-white/6" />
                      <div className="h-10 rounded-xl bg-slate-100 dark:bg-white/6" />
                      <div className="h-10 rounded-xl bg-slate-100 dark:bg-white/6" />
                    </div>
                  ))}
                </div>
              ) : viewMode === 'shelves' ? (
                <FileShelvesView
                  scan={scan}
                  items={filteredAndSortedItems}
                  selectedItemId={selectedFile?.id || null}
                  onSelectItem={setSelectedFile}
                  onOpenItem={handleOpenFile}
                  onRevealItem={handleRevealFile}
                  onAssignShelf={handleAssignShelf}
                  onDeleteShelf={handleDeleteShelf}
                  onOpenOrganize={() => setShowOrganize(true)}
                  onCreateShelf={() => setShowCreateShelf(true)}
                />
              ) : viewMode === 'grid' ? (
                <FileGridView
                  items={filteredAndSortedItems}
                  selectedItemId={selectedFile?.id || null}
                  onSelectItem={setSelectedFile}
                  onOpenItem={handleOpenFile}
                  onRevealItem={handleRevealFile}
                />
              ) : (
                <StorageTreemapView
                  scan={scan}
                  items={filteredAndSortedItems}
                  onSelectItem={setSelectedFile}
                  onOpenItem={handleOpenFile}
                  onOpenOrganize={() => setShowOrganize(true)}
                />
              )}
            </div>
          </>
        )}
      </main>

      {/* Right Floating Quick-Look Inspector Drawer */}
      <AnimatePresence>
        {selectedFile && activeTab !== 'software' && activeTab !== 'processes' && scan && (
          <InspectorDrawer
            mode="file"
            file={selectedFile}
            customShelves={scan.customShelves}
            onClose={() => setSelectedFile(null)}
            onOpenFile={handleOpenFile}
            onRevealFile={handleRevealFile}
            onRenameFile={handleRenameFile}
            onAssignShelf={handleAssignShelf}
          />
        )}
        {selectedApp && activeTab === 'software' && (
          <InspectorDrawer
            mode="software"
            app={selectedApp}
            onClose={() => setSelectedApp(null)}
            onLaunchApp={handleLaunchApp}
            onOpenInstallDir={handleOpenInstallDir}
            onUninstallApp={handleUninstallApp}
            onRemoveCustomApp={handleRemoveCustomApp}
            onUpdateAppMeta={handleUpdateAppMeta}
          />
        )}
        {selectedProc && activeTab === 'processes' && (
          <InspectorDrawer
            mode="process"
            proc={selectedProc}
            onClose={() => setSelectedProc(null)}
            onKillProcess={handleKillPid}
            onSetPriority={handleSetPriority}
            onRevealExe={handleRevealExe}
          />
        )}
      </AnimatePresence>

      {/* Modals & Command Palette */}
      <AnimatePresence>
        {showAddFolder && (
          <AddFolderModal
            knownPaths={knownPaths}
            onClose={() => setShowAddFolder(false)}
            onAdded={async (wsId) => {
              setShowAddFolder(false);
              await loadBootstrap();
              setActiveTab(wsId);
            }}
            onNotify={(t, d, tone) => notify(t, d, tone)}
          />
        )}

        {showOrganize && activeWorkspace && scan && (
          <OrganizeModal
            workspace={activeWorkspace}
            history={scan.history}
            onClose={() => setShowOrganize(false)}
            onApplied={async (batchId, movedCount, label) => {
              setShowOrganize(false);
              await loadWorkspaceScan(activeTab);
              notify(
                `已完成「${label}」`,
                `安全移动了 ${movedCount} 个文件，可随时一键撤回`,
                'success',
                batchId || undefined
              );
            }}
            onUndo={async (batchId) => {
              await handleUndo(batchId);
            }}
          />
        )}

        {showCreateShelf && (
          <CreateShelfModal
            onClose={() => setShowCreateShelf(false)}
            onCreate={handleCreateShelf}
          />
        )}

        {showCommand && (
          <CommandPalette
            workspaces={workspaces}
            files={scan?.items || []}
            apps={softwareApps}
            onClose={() => setShowCommand(false)}
            onSelectWorkspace={(id) => setActiveTab(id)}
            onOpenFile={handleOpenFile}
            onLaunchApp={handleLaunchApp}
          />
        )}
      </AnimatePresence>

      {/* Tactile Toast Notifications */}
      <ToastHost
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        onUndo={(batchId, toastId) => handleUndo(batchId, toastId)}
      />
    </div>
  );
}
