import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { WarningCircle, ArrowsClockwise } from '@phosphor-icons/react';
import type {
  DeepSearchHit,
  FileCategory,
  FileItem,
  FileViewMode,
  GridLayoutMode,
  ProcessItem,
  SoftwareItem,
  SortMode,
  ToastMessage,
} from './types';
import { api } from './api/client';
import { canEditInBrowser, canPreviewInBrowser } from './utils/fileCapabilities';
import { useDesktopClipboard } from './hooks/useDesktopClipboard';
import { useDeskCraftData } from './hooks/useDeskCraftData';
import { useDeskCraftActions } from './hooks/useDeskCraftActions';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { ToastHost } from './components/layout/ToastHost';
import type { SuiteId } from './components/layout/SuiteSwitcher';
import { FileShelvesView } from './components/files/FileShelvesView';
import { FileGridView } from './components/files/FileGridView';
import { StorageTreemapView } from './components/files/StorageTreemapView';
import { DeepSearchPanel } from './components/files/DeepSearchPanel';
import { InspectorDrawer } from './components/files/InspectorDrawer';
import { SelectionActionDock } from './components/files/SelectionActionDock';
import { FileItemContextMenu, BlankAreaContextMenu } from './components/files/FileContextMenus';
import { FileWorkbenchModal } from './components/workbench/FileWorkbenchModal';
import { SoftwareHubView } from './components/system/SoftwareHubView';
import { ProcessManagerView } from './components/system/ProcessManagerView';
import { OrganizeModal } from './components/modals/OrganizeModal';
import { AddFolderModal } from './components/modals/AddFolderModal';
import { CreateShelfModal } from './components/modals/CreateShelfModal';
import { RemoteTerminalModal } from './components/modals/RemoteTerminalModal';
import { CommandPalette } from './components/modals/CommandPalette';
import { CreateFileModal } from './components/modals/CreateFileModal';

interface DeskCraftAppProps {
  onSwitchSuite?: (target: SuiteId) => void;
}

export default function App({ onSwitchSuite }: DeskCraftAppProps = {}) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    localStorage.getItem('deskcraft-theme') === 'dark' ? 'dark' : 'light'
  );

  const [activeTab, setActiveTab] = useState<string>('desktop');
  const [subPath, setSubPath] = useState<string>('');
  const [viewMode, setViewMode] = useState<FileViewMode>('grid');
  const [gridLayout, setGridLayout] = useState<GridLayoutMode>(() => {
    const saved = localStorage.getItem('deskcraft-grid-layout');
    if (saved === 'large' || saved === 'medium' || saved === 'compact' || saved === 'list') {
      return saved;
    }
    return 'medium';
  });
  const [sortMode, setSortMode] = useState<SortMode>('mtime');

  // Deep recursive search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<'all' | 'current'>('all');
  const [searchContent, setSearchContent] = useState(false);
  const [searchCategory, setSearchCategory] = useState<'all' | FileCategory>('all');

  // Active item & overlay states
  const [selectedFile, setSelectedFile] = useState<FileItem | null>(null);
  const [selectedApp, setSelectedApp] = useState<SoftwareItem | null>(null);
  const [selectedProc, setSelectedProc] = useState<ProcessItem | null>(null);
  const [workbenchState, setWorkbenchState] = useState<{ file: FileItem; mode: 'preview' | 'edit' } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; item: FileItem } | null>(null);
  const [blankContextMenu, setBlankContextMenu] = useState<{ x: number; y: number } | null>(null);
  const clickTimerRef = useRef<number | null>(null);

  const [showAddFolder, setShowAddFolder] = useState(false);
  const [showOrganize, setShowOrganize] = useState(false);
  const [showCreateShelf, setShowCreateShelf] = useState(false);
  const [showCreateFile, setShowCreateFile] = useState(false);
  const [remoteTerminalTarget, setRemoteTerminalTarget] = useState<{ hostId: string; cwd?: string } | null>(null);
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

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('deskcraft-theme', theme);
  }, [theme]);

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

  const data = useDeskCraftData({
    activeTab,
    subPath,
    sortMode,
    searchQuery,
    searchScope,
    searchCategory,
    searchContent,
    setSelectedFile,
    setSelectedApp,
    setSelectedProc,
    notify,
  });

  const actions = useDeskCraftActions({
    activeTab,
    subPath,
    scan: data.scan,
    setScan: data.setScan,
    scanCacheRef: data.scanCacheRef,
    setActiveTab,
    setSubPath,
    setViewMode,
    setSelectedFile,
    setSelectedApp,
    selectedProc,
    setSelectedProc,
    setSoftwareApps: data.setSoftwareApps,
    setWorkbenchState,
    setToasts,
    loadBootstrap: data.loadBootstrap,
    loadWorkspaceScan: data.loadWorkspaceScan,
    refreshCurrentScan: data.refreshCurrentScan,
    loadSoftware: data.loadSoftware,
    loadProcesses: data.loadProcesses,
    notify,
  });

  const handleCloseMenus = useCallback(() => {
    setContextMenu(null);
    setBlankContextMenu(null);
  }, []);

  const handleClearSelectedFile = useCallback(() => setSelectedFile(null), []);

  const handlePreviewFileShortcut = useCallback((item: FileItem) => {
    setContextMenu(null);
    setSelectedFile(null);
    setWorkbenchState({ file: item, mode: 'preview' });
  }, []);

  const {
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
  } = useDesktopClipboard({
    activeTab,
    subPath,
    scan: data.scan,
    sortedItems: data.sortedItems,
    disabled: Boolean(
      workbenchState ||
        showAddFolder ||
        showOrganize ||
        showCreateShelf ||
        showCreateFile ||
        showCommand ||
        remoteTerminalTarget
    ),
    onRefreshScan: data.refreshCurrentScan,
    onClearSelectedFile: handleClearSelectedFile,
    onRenameFile: actions.handleRenameFile,
    onPreviewFile: handlePreviewFileShortcut,
    onCloseMenus: handleCloseMenus,
    notify,
  });

  function handleSelectTab(nextTab: string) {
    setActiveTab(nextTab);
    setSubPath('');
    setSearchQuery('');
    setSelectedFile(null);
    setSelectedIds(new Set());
    setContextMenu(null);
    setBlankContextMenu(null);
  }

  function handleChangeGridLayout(next: GridLayoutMode) {
    setGridLayout(next);
    localStorage.setItem('deskcraft-grid-layout', next);
  }

  function handleEnterFolder(item: FileItem) {
    if (!item.isDirectory) return;
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    setContextMenu(null);
    setBlankContextMenu(null);
    setSelectedFile(null);
    setSelectedIds(new Set());
    setSearchQuery('');
    const nextSub = item.relativePath || (subPath ? `${subPath}/${item.name}` : item.name);
    setSubPath(nextSub);
  }

  function handleFileLeftClick(item: FileItem) {
    setContextMenu(null);
    if (item.isDirectory) {
      handleEnterFolder(item);
      return;
    }
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      setSelectedFile(null);
      setWorkbenchState({ file: item, mode: 'preview' });
    }, 155);
  }

  function handleOpenWorkbench(item: FileItem, mode: 'preview' | 'edit' = 'edit') {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    setContextMenu(null);
    setSelectedFile(null);
    if (item.isDirectory) {
      handleEnterFolder(item);
      return;
    }
    const targetMode = mode === 'edit' && canEditInBrowser(item) ? 'edit' : 'preview';
    setWorkbenchState({ file: item, mode: targetMode });
  }

  function handleContextMenuItem(item: FileItem, x: number, y: number) {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    setBlankContextMenu(null);
    const clampedX = Math.min(x, window.innerWidth - 236);
    const clampedY = Math.min(y, window.innerHeight - 392);
    setContextMenu({ x: Math.max(8, clampedX), y: Math.max(8, clampedY), item });
  }

  function handleContextMenuBlank(x: number, y: number) {
    setContextMenu(null);
    const clampedX = Math.min(x, window.innerWidth - 228);
    const clampedY = Math.min(y, window.innerHeight - 232);
    setBlankContextMenu({ x: Math.max(8, clampedX), y: Math.max(8, clampedY) });
  }

  function handleJumpToDeepHitLocation(hit: DeepSearchHit) {
    setSearchQuery('');
    setSelectedFile(null);
    const targetSub = hit.isDirectory ? hit.relativePath : hit.parentSubPath;
    if (hit.workspaceId !== activeTab) {
      setActiveTab(hit.workspaceId);
      setSubPath(targetSub);
    } else {
      setSubPath(targetSub);
    }
  }

  const { scan, activeWorkspace } = data;

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <Sidebar
        workspaces={data.workspaces}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenAddFolder={() => setShowAddFolder(true)}
        onRemoveWorkspace={actions.handleRemoveWorkspace}
        onOpenCommandPalette={() => setShowCommand(true)}
        softwareCount={data.softwareApps.length}
        processCount={data.processData?.system.processCount || 0}
        remoteHostCount={data.remoteHosts.length}
        onOpenRemoteTerminal={() => {
          if (data.remoteHosts[0]) {
            setRemoteTerminalTarget({
              hostId: activeWorkspace?.remoteHostId || data.remoteHosts[0].id,
              cwd: activeWorkspace?.isRemote ? scan?.path || activeWorkspace.path : '',
            });
          }
        }}
        activeStats={scan?.stats}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onSwitchSuite={onSwitchSuite}
      />

      <main className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {activeTab === 'software' ? (
          <SoftwareHubView
            apps={data.softwareApps}
            loading={data.loadingSoftware}
            runningExeSet={data.runningExeSet}
            selectedAppId={selectedApp?.id || null}
            onSelectApp={setSelectedApp}
            onLaunchApp={actions.handleLaunchApp}
            onTogglePin={(app) => actions.handleUpdateAppMeta(app, { pinned: !app.pinned })}
            onOpenInstallDir={actions.handleOpenInstallDir}
            onManageProcesses={() => setActiveTab('processes')}
            onRefresh={() => data.loadSoftware(true)}
            onAddedCustomApp={() => data.loadSoftware(false)}
            onNotify={(t, d, tone) => notify(t, d, tone)}
          />
        ) : activeTab === 'processes' ? (
          <ProcessManagerView
            data={data.processData}
            loading={data.loadingProcesses}
            autoRefresh={data.autoRefreshProcesses}
            onToggleAutoRefresh={() => data.setAutoRefreshProcesses((v) => !v)}
            onRefresh={() => data.loadProcesses(false)}
            cpuHistory={data.cpuHistory}
            memHistory={data.memHistory}
            selectedPid={selectedProc?.pid || null}
            onSelectProcess={setSelectedProc}
            onKillPid={actions.handleKillPid}
            onKillGroup={actions.handleKillGroup}
            onRevealExe={actions.handleRevealExe}
          />
        ) : (
          <>
            {activeWorkspace && (
              <TopBar
                workspace={activeWorkspace}
                currentPath={scan?.path || activeWorkspace.path}
                breadcrumbs={scan?.breadcrumbs || [{ label: '', subPath: '' }]}
                onNavigateSubPath={(next) => {
                  setSubPath(next);
                  setSearchQuery('');
                  setSelectedFile(null);
                }}
                viewMode={viewMode}
                onChangeViewMode={setViewMode}
                sortMode={sortMode}
                onChangeSortMode={setSortMode}
                searchQuery={searchQuery}
                onChangeSearchQuery={setSearchQuery}
                onRefresh={() => data.loadWorkspaceScan(activeTab, subPath)}
                isRefreshing={data.scanning}
                onOpenExplorer={() => api.openPath(scan?.path || activeWorkspace.path)}
                onOpenOrganize={() => setShowOrganize(true)}
                onSmartClassify={actions.handleSmartClassify}
                isClassifying={actions.classifying}
                onCreateNewFile={() => setShowCreateFile(true)}
                onOpenRemoteTerminal={
                  activeWorkspace.remoteHostId
                    ? () =>
                        setRemoteTerminalTarget({
                          hostId: activeWorkspace.remoteHostId!,
                          cwd: scan?.path || activeWorkspace.path,
                        })
                    : undefined
                }
                hasUndoHistory={Boolean(scan && scan.history.length > 0)}
                onQuickUndo={() => {
                  if (scan?.history[0]) actions.handleUndo(scan.history[0].id);
                }}
              />
            )}

            <div className="flex-1 overflow-y-auto spatial-canvas-bg">
              {data.isDeepSearchActive ? (
                <DeepSearchPanel
                  query={searchQuery.trim()}
                  scope={searchScope}
                  activeWorkspaceName={activeWorkspace?.name || '当前目录'}
                  searchContent={searchContent}
                  category={searchCategory}
                  loading={data.deepSearching}
                  results={data.deepResults}
                  onChangeScope={(s) => setSearchScope(s === 'all' ? 'all' : 'current')}
                  onToggleSearchContent={() => setSearchContent((v) => !v)}
                  onChangeCategory={setSearchCategory}
                  onClearSearch={() => setSearchQuery('')}
                  onOpenWorkbench={(hit) =>
                    handleOpenWorkbench(hit, canEditInBrowser(hit) ? 'edit' : 'preview')
                  }
                  onJumpToLocation={handleJumpToDeepHitLocation}
                  onReveal={actions.handleRevealFile}
                />
              ) : data.scanError ? (
                <div className="p-10 max-w-lg mx-auto mt-12 surface-card rounded-2xl text-center space-y-3">
                  <WarningCircle size={32} weight="duotone" className="text-rose-500 mx-auto" />
                  <div className="text-[15px] font-bold">读取本地目录失败</div>
                  <p className="text-[12.5px] text-[var(--ink-muted)]">{data.scanError}</p>
                  <button
                    onClick={() => data.loadWorkspaceScan(activeTab, subPath)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-[13px] font-semibold cursor-pointer"
                  >
                    <ArrowsClockwise size={14} />
                    <span>重新扫描</span>
                  </button>
                </div>
              ) : !scan || (data.scanning && scan.workspaceId !== activeTab) ? (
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
                  items={data.sortedItems}
                  selectedIds={selectedIds}
                  onChangeSelectedIds={setSelectedIds}
                  clipboard={clipboard}
                  onSelectItem={handleFileLeftClick}
                  onEnterFolder={handleEnterFolder}
                  onOpenWorkbench={handleOpenWorkbench}
                  onContextMenuItem={handleContextMenuItem}
                  onContextMenuBlank={handleContextMenuBlank}
                  onOpenExternal={actions.handleOpenFile}
                  onRevealItem={actions.handleRevealFile}
                  onAssignShelf={actions.handleAssignShelf}
                  onDeleteShelf={actions.handleDeleteShelf}
                  onResetShelves={actions.handleResetShelves}
                  onSmartClassify={actions.handleSmartClassify}
                  isClassifying={actions.classifying}
                  onCreateShelf={() => setShowCreateShelf(true)}
                />
              ) : viewMode === 'grid' ? (
                <FileGridView
                  items={data.sortedItems}
                  layoutMode={gridLayout}
                  onChangeLayoutMode={handleChangeGridLayout}
                  selectedIds={selectedIds}
                  onChangeSelectedIds={setSelectedIds}
                  clipboard={clipboard}
                  onSelectItem={handleFileLeftClick}
                  onEnterFolder={handleEnterFolder}
                  onOpenWorkbench={handleOpenWorkbench}
                  onContextMenuItem={handleContextMenuItem}
                  onContextMenuBlank={handleContextMenuBlank}
                  onMoveItemsToDir={handleMoveItemsToDir}
                  onOpenExternal={actions.handleOpenFile}
                  onRevealItem={actions.handleRevealFile}
                />
              ) : (
                <StorageTreemapView
                  scan={scan}
                  items={data.sortedItems}
                  onSelectItem={handleFileLeftClick}
                  onOpenItem={(item) => {
                    if (item.isDirectory) handleEnterFolder(item);
                    else if (canEditInBrowser(item)) handleOpenWorkbench(item, 'edit');
                    else if (canPreviewInBrowser(item)) handleOpenWorkbench(item, 'preview');
                    else actions.handleOpenFile(item);
                  }}
                  onOpenOrganize={() => setShowOrganize(true)}
                />
              )}
            </div>
          </>
        )}
      </main>

      <AnimatePresence>
        {selectedFile && activeTab !== 'software' && activeTab !== 'processes' && scan && (
          <InspectorDrawer
            mode="file"
            file={selectedFile}
            customShelves={scan.customShelves}
            onClose={() => setSelectedFile(null)}
            onOpenWorkbench={(item) => {
              setSelectedFile(null);
              handleOpenWorkbench(item, canEditInBrowser(item) ? 'edit' : 'preview');
            }}
            onEnterFolder={(item) => {
              setSelectedFile(null);
              handleEnterFolder(item);
            }}
            onOpenFile={actions.handleOpenFile}
            onRevealFile={actions.handleRevealFile}
            onRenameFile={actions.handleRenameFile}
            onAssignShelf={actions.handleAssignShelf}
          />
        )}
        {selectedApp && activeTab === 'software' && (
          <InspectorDrawer
            mode="software"
            app={selectedApp}
            onClose={() => setSelectedApp(null)}
            onLaunchApp={actions.handleLaunchApp}
            onOpenInstallDir={actions.handleOpenInstallDir}
            onUninstallApp={actions.handleUninstallApp}
            onRemoveCustomApp={actions.handleRemoveCustomApp}
            onUpdateAppMeta={actions.handleUpdateAppMeta}
          />
        )}
        {selectedProc && activeTab === 'processes' && (
          <InspectorDrawer
            mode="process"
            proc={selectedProc}
            onClose={() => setSelectedProc(null)}
            onKillProcess={actions.handleKillPid}
            onSetPriority={actions.handleSetPriority}
            onRevealExe={actions.handleRevealExe}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {workbenchState && (
          <FileWorkbenchModal
            file={workbenchState.file}
            initialMode={workbenchState.mode}
            siblingFiles={data.isDeepSearchActive ? data.deepResults : data.sortedItems}
            onSelectFile={(next, nextMode) =>
              setWorkbenchState({ file: next, mode: nextMode || workbenchState.mode })
            }
            onShowProperties={(item) => setSelectedFile(item)}
            onClose={() => setWorkbenchState(null)}
            onSaved={() => {
              if (activeTab !== 'software' && activeTab !== 'processes') {
                data.loadWorkspaceScan(activeTab, subPath);
              }
            }}
            onOpenExternal={actions.handleOpenFile}
            onReveal={actions.handleRevealFile}
            onNotify={(t, d, tone) => notify(t, d, tone)}
          />
        )}
      </AnimatePresence>

      {activeTab !== 'software' && activeTab !== 'processes' && (
        <SelectionActionDock
          selectedItems={selectedFileItems}
          clipboard={clipboard}
          isRemote={Boolean(scan?.isRemote)}
          onCopy={handleCopyItems}
          onCut={handleCutItems}
          onPaste={handlePasteHere}
          onRename={handlePromptRename}
          onTrash={handleTrashItems}
          onClearSelection={() => setSelectedIds(new Set())}
          onClearClipboard={() => setClipboard(null)}
        />
      )}

      {contextMenu && (
        <FileItemContextMenu
          menu={contextMenu}
          selectedItems={selectedFileItems}
          selectedIds={selectedIds}
          clipboard={clipboard}
          isRemote={Boolean(scan?.isRemote)}
          onClose={() => setContextMenu(null)}
          onEnterFolder={handleEnterFolder}
          onOpenWorkbench={handleOpenWorkbench}
          onCopy={handleCopyItems}
          onCut={handleCutItems}
          onPaste={handlePasteHere}
          onRename={handlePromptRename}
          onTrash={handleTrashItems}
          onShowProperties={(it) => setSelectedFile(it)}
          onOpenExternal={actions.handleOpenFile}
          onReveal={actions.handleRevealFile}
          onCopyPath={(p) => {
            navigator.clipboard?.writeText(p);
            notify('已复制完整路径', p, 'success');
          }}
        />
      )}

      {blankContextMenu && (
        <BlankAreaContextMenu
          menu={blankContextMenu}
          clipboard={clipboard}
          isRemote={Boolean(scan?.isRemote)}
          onClose={() => setBlankContextMenu(null)}
          onPaste={handlePasteHere}
          onCreateFolder={handleCreateSubFolder}
          onCreateFile={() => setShowCreateFile(true)}
          onSelectAll={() => setSelectedIds(new Set(data.sortedItems.map((i) => i.id)))}
          onRefresh={data.refreshCurrentScan}
        />
      )}

      <AnimatePresence>
        {showAddFolder && (
          <AddFolderModal
            knownPaths={data.knownPaths}
            remoteHosts={data.remoteHosts}
            onClose={() => setShowAddFolder(false)}
            onRemotesChanged={data.loadBootstrap}
            onAdded={async (wsId) => {
              setShowAddFolder(false);
              await data.loadBootstrap();
              handleSelectTab(wsId);
            }}
            onNotify={(t, d, tone) => notify(t, d, tone)}
          />
        )}

        {showOrganize && activeWorkspace && scan && (
          <OrganizeModal
            workspace={activeWorkspace}
            subPath={subPath}
            history={scan.history}
            onClose={() => setShowOrganize(false)}
            onApplyVirtual={async () => {
              await actions.handleSmartClassify();
              setShowOrganize(false);
              setViewMode('shelves');
            }}
            onApplied={async (batchId, movedCount, label) => {
              setShowOrganize(false);
              data.scanCacheRef.current.clear();
              await data.loadWorkspaceScan(activeTab, subPath);
              notify(
                `已完成「${label}」`,
                `安全移动了 ${movedCount} 个项目，可随时一键撤回`,
                'success',
                batchId || undefined
              );
            }}
            onUndo={async (batchId) => {
              await actions.handleUndo(batchId);
            }}
          />
        )}

        {showCreateShelf && (
          <CreateShelfModal
            onClose={() => setShowCreateShelf(false)}
            onCreate={actions.handleCreateShelf}
          />
        )}

        {showCreateFile && scan && (
          <CreateFileModal
            currentDir={scan.path}
            onClose={() => setShowCreateFile(false)}
            onCreate={actions.handleCreateNewFile}
          />
        )}

        {remoteTerminalTarget && data.remoteHosts.length > 0 && (
          <RemoteTerminalModal
            remoteHosts={data.remoteHosts}
            initialHostId={remoteTerminalTarget.hostId}
            initialCwd={remoteTerminalTarget.cwd}
            onClose={() => setRemoteTerminalTarget(null)}
            onNotify={(t, d, tone) => notify(t, d, tone)}
          />
        )}

        {showCommand && (
          <CommandPalette
            workspaces={data.workspaces}
            files={scan?.items || []}
            apps={data.softwareApps}
            onClose={() => setShowCommand(false)}
            onSelectWorkspace={(id) => handleSelectTab(id)}
            onOpenFile={(file) => {
              if (file.isDirectory) handleEnterFolder(file);
              else if (canPreviewInBrowser(file)) handleOpenWorkbench(file, 'preview');
              else actions.handleOpenFile(file);
            }}
            onLaunchApp={actions.handleLaunchApp}
          />
        )}
      </AnimatePresence>

      <ToastHost
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        onUndo={(batchId, toastId) => actions.handleUndo(batchId, toastId)}
      />
    </div>
  );
}
