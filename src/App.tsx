import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  WarningCircle,
  ArrowsClockwise,
  FilePlus,
  X,
  Eye,
  PencilSimple,
  Info,
  FolderOpen,
  ArrowSquareOut,
  Copy,
  CaretRight,
  Scissors,
  ClipboardText,
  Trash,
  FolderPlus,
  CheckSquare,
  TextAa,
} from '@phosphor-icons/react';
import type {
  DeepSearchHit,
  FileCategory,
  FileClipboardState,
  FileItem,
  FileViewMode,
  GridLayoutMode,
  ProcessItem,
  ProcessPriority,
  ProcessScanResult,
  RemoteHostEntry,
  SoftwareItem,
  SortMode,
  ToastMessage,
  WorkspaceEntry,
  WorkspaceScanResult,
} from './types';
import { api } from './api/client';
import { FILE_CATEGORY_META } from './utils/format';
import { canEditInBrowser, canPreviewInBrowser } from './utils/fileCapabilities';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { FileShelvesView } from './components/FileShelvesView';
import { FileGridView } from './components/FileGridView';
import { StorageTreemapView } from './components/StorageTreemapView';
import { DeepSearchPanel } from './components/DeepSearchPanel';
import { FileWorkbenchModal } from './components/FileWorkbenchModal';
import { SoftwareHubView } from './components/SoftwareHubView';
import { ProcessManagerView } from './components/ProcessManagerView';
import { InspectorDrawer } from './components/InspectorDrawer';
import { OrganizeModal } from './components/OrganizeModal';
import { AddFolderModal } from './components/AddFolderModal';
import { CreateShelfModal } from './components/CreateShelfModal';
import { RemoteTerminalModal } from './components/RemoteTerminalModal';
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
  const [remoteHosts, setRemoteHosts] = useState<RemoteHostEntry[]>([]);
  const [knownPaths, setKnownPaths] = useState({
    desktop: '',
    downloads: '',
    documents: '',
    pictures: '',
  });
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

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [clipboard, setClipboard] = useState<FileClipboardState | null>(null);
  const [blankContextMenu, setBlankContextMenu] = useState<{ x: number; y: number } | null>(null);

  // Deep recursive search across subfolders & all mounted folders
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<'all' | 'current'>('all');
  const [searchContent, setSearchContent] = useState(false);
  const [searchCategory, setSearchCategory] = useState<'all' | FileCategory>('all');
  const [deepResults, setDeepResults] = useState<DeepSearchHit[]>([]);
  const [deepSearching, setDeepSearching] = useState(false);

  const [scan, setScan] = useState<WorkspaceScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [classifying, setClassifying] = useState(false);

  const [softwareApps, setSoftwareApps] = useState<SoftwareItem[]>([]);
  const [loadingSoftware, setLoadingSoftware] = useState(false);

  const [processData, setProcessData] = useState<ProcessScanResult | null>(null);
  const [loadingProcesses, setLoadingProcesses] = useState(false);
  const [autoRefreshProcesses, setAutoRefreshProcesses] = useState(true);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [memHistory, setMemHistory] = useState<number[]>([]);

  const [selectedFile, setSelectedFile] = useState<FileItem | null>(null);
  const [workbenchState, setWorkbenchState] = useState<{ file: FileItem; mode: 'preview' | 'edit' } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; item: FileItem } | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const scanCacheRef = useRef<Map<string, WorkspaceScanResult>>(new Map());
  const softwareLoadedRef = useRef(false);
  const [selectedApp, setSelectedApp] = useState<SoftwareItem | null>(null);
  const [selectedProc, setSelectedProc] = useState<ProcessItem | null>(null);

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
      setRemoteHosts(res.remoteHosts || []);
      setKnownPaths(res.knownPaths);
    } catch (err) {
      notify('连接本地服务失败', (err as Error).message, 'error');
    }
  }, [notify]);

  const loadWorkspaceScan = useCallback(async (workspaceId: string, nextSubPath = '') => {
    const cacheKey = `${workspaceId}::${nextSubPath}`;
    const cached = scanCacheRef.current.get(cacheKey);
    if (cached) {
      // Instant 0ms stale-while-revalidate display!
      setScan(cached);
      setScanError(null);
      setScanning(false);
    } else {
      setScanning(true);
      setScanError(null);
    }
    try {
      const data = await api.scanWorkspace(workspaceId, nextSubPath);
      scanCacheRef.current.set(cacheKey, data);
      if (scanCacheRef.current.size > 24) {
        const firstKey = scanCacheRef.current.keys().next().value;
        if (firstKey) scanCacheRef.current.delete(firstKey);
      }
      setScan(data);
      setSelectedFile((prev) =>
        prev ? data.items.find((i) => i.path === prev.path) || null : null
      );
    } catch (err) {
      if (!cached) setScanError((err as Error).message);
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

  const loadProcesses = useCallback(
    async (silent = false) => {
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
    },
    [notify]
  );

  // Initial load: ONLY fetch fast bootstrap (~15ms), NEVER block startup with heavy software/process scans!
  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Lazy-load Installed Software only when user actually opens the Software tab
  useEffect(() => {
    if (activeTab === 'software' && !softwareLoadedRef.current) {
      softwareLoadedRef.current = true;
      loadSoftware(false);
    }
  }, [activeTab, loadSoftware]);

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

  // Scan when workspace tab or subPath changes
  useEffect(() => {
    if (activeTab !== 'software' && activeTab !== 'processes') {
      setSelectedApp(null);
      setSelectedProc(null);
      loadWorkspaceScan(activeTab, subPath);
    } else if (activeTab === 'software') {
      setSelectedFile(null);
      setSelectedProc(null);
    } else if (activeTab === 'processes') {
      setSelectedFile(null);
      setSelectedApp(null);
    }
  }, [activeTab, subPath, loadWorkspaceScan]);

  // Live debounced Deep Search across subfolders & all mounted workspaces!
  const isDeepSearchActive = searchQuery.trim().length > 0 && activeTab !== 'software' && activeTab !== 'processes';

  useEffect(() => {
    if (!isDeepSearchActive) {
      setDeepResults([]);
      setDeepSearching(false);
      return;
    }
    let cancelled = false;
    setDeepSearching(true);
    const timer = setTimeout(async () => {
      try {
        const scopeParam = searchScope === 'all' ? 'all' : activeTab;
        const res = await api.deepSearch({
          q: searchQuery.trim(),
          scope: scopeParam,
          category: searchCategory,
          searchContent,
        });
        if (!cancelled) setDeepResults(res.results);
      } catch (err) {
        if (!cancelled) notify('深度检索失败', (err as Error).message, 'error');
      } finally {
        if (!cancelled) setDeepSearching(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isDeepSearchActive, searchQuery, searchScope, searchCategory, searchContent, activeTab, notify]);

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

  const sortedItems = useMemo(() => {
    if (!scan) return [];
    return [...scan.items].sort((a, b) => {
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
  }, [scan, sortMode]);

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

  // Native Desktop Operations: Copy / Cut / Paste / Move / Recycle Bin / New Folder / Rename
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
        scanCacheRef.current.clear();
        await loadWorkspaceScan(activeTab, subPath);
        notify(
          `已粘贴 ${res.copiedCount} 个项目`,
          res.errors.length > 0 ? `${res.errors.length} 项跳过：${res.errors[0].reason}` : `目标目录：${scan.path}`,
          res.copiedCount > 0 ? 'success' : 'error'
        );
      } else {
        const res = await api.moveFilesBatch(fromPaths, scan.path);
        setClipboard(null);
        setSelectedIds(new Set());
        scanCacheRef.current.clear();
        await loadWorkspaceScan(activeTab, subPath);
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
  }, [clipboard, scan, activeTab, subPath, loadWorkspaceScan, notify]);

  const handleMoveItemsToDir = useCallback(
    async (fromPaths: string[], toDir: string, folderName: string) => {
      if (fromPaths.length === 0) return;
      try {
        const res = await api.moveFilesBatch(fromPaths, toDir);
        setSelectedIds(new Set());
        scanCacheRef.current.clear();
        await loadWorkspaceScan(activeTab, subPath);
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
    [activeTab, subPath, loadWorkspaceScan, notify]
  );

  const handleTrashItems = useCallback(
    async (targets: FileItem[]) => {
      if (targets.length === 0) return;
      if (targets.some((t) => t.remoteHostId)) {
        notify('远程文件暂不支持网页端直接删除', '请通过本地挂载盘删除', 'info');
        return;
      }
      const label =
        targets.length === 1 ? `「${targets[0].name}」` : `这 ${targets.length} 个项目`;
      if (!window.confirm(`确定将 ${label} 移入 Windows 回收站吗？\n（可在系统回收站中随时恢复）`)) {
        return;
      }
      try {
        const res = await api.trashFiles(targets.map((t) => t.path));
        setSelectedIds(new Set());
        setSelectedFile(null);
        scanCacheRef.current.clear();
        await loadWorkspaceScan(activeTab, subPath);
        notify(`已移入回收站 (${res.trashedCount} 项)`, '如需恢复可打开 Windows 回收站还原', 'success');
      } catch (err) {
        notify('移入回收站失败', (err as Error).message, 'error');
      }
    },
    [activeTab, subPath, loadWorkspaceScan, notify]
  );

  const handleCreateSubFolder = useCallback(async () => {
    if (!scan || scan.isRemote) return;
    const name = window.prompt('请输入新建文件夹名称：', '新建文件夹');
    if (!name || !name.trim()) return;
    try {
      await api.createFolder(scan.path, name.trim());
      scanCacheRef.current.clear();
      await loadWorkspaceScan(activeTab, subPath);
      notify('已新建文件夹', name.trim(), 'success');
    } catch (err) {
      notify('新建文件夹失败', (err as Error).message, 'error');
    }
  }, [scan, activeTab, subPath, loadWorkspaceScan, notify]);

  const handlePromptRename = useCallback(
    async (item: FileItem) => {
      const next = window.prompt('输入新的文件或文件夹名称：', item.name);
      if (!next || !next.trim() || next.trim() === item.name) return;
      await handleRenameFile(item, next.trim());
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTab, subPath]
  );

  // Desktop-grade Keyboard Shortcuts (Ctrl+A / Ctrl+C / Ctrl+X / Ctrl+V / Delete / F2 / Space / Esc)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        activeTab === 'software' ||
        activeTab === 'processes' ||
        workbenchState ||
        showAddFolder ||
        showOrganize ||
        showCreateShelf ||
        showCreateFile ||
        showCommand ||
        remoteTerminalTarget
      ) {
        return;
      }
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
        handleOpenWorkbench(selectedFileItems[0], 'preview');
      } else if (e.key === 'Escape') {
        setContextMenu(null);
        setBlankContextMenu(null);
        if (selectedIds.size > 0) setSelectedIds(new Set());
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    workbenchState,
    showAddFolder,
    showOrganize,
    showCreateShelf,
    showCreateFile,
    showCommand,
    remoteTerminalTarget,
    sortedItems,
    selectedFileItems,
    clipboard,
    selectedIds.size,
    handleCopyItems,
    handleCutItems,
    handlePasteHere,
    handleTrashItems,
    handlePromptRename,
  ]);

  // Left Single-Click -> Direct Preview (disambiguated cleanly from double-click!)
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

  // Left Double-Click (or explicit Edit button) -> Direct Online Editor!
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

  // Right-Click -> Context Menu (with Copy/Cut/Paste/Rename/Trash + Properties!)
  function handleContextMenuItem(item: FileItem, x: number, y: number) {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    setBlankContextMenu(null);
    const menuW = 224;
    const menuH = 380;
    const clampedX = Math.min(x, window.innerWidth - menuW - 12);
    const clampedY = Math.min(y, window.innerHeight - menuH - 12);
    setContextMenu({ x: Math.max(8, clampedX), y: Math.max(8, clampedY), item });
  }

  function handleContextMenuBlank(x: number, y: number) {
    setContextMenu(null);
    const menuW = 216;
    const menuH = 220;
    const clampedX = Math.min(x, window.innerWidth - menuW - 12);
    const clampedY = Math.min(y, window.innerHeight - menuH - 12);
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
      await api.renameItem(item.path, nextName, item.remoteHostId);
      notify('重命名成功', `${item.name} → ${nextName}`, 'success');
      await loadWorkspaceScan(activeTab, subPath);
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
      await api.assignFileShelf(activeTab, fileName, shelfId, scan.shelfScopeKey);
      notify('已更新主题分组', fileName, 'success');
    } catch (err) {
      notify('保存分组失败', (err as Error).message, 'error');
      loadWorkspaceScan(activeTab, subPath);
    }
  }

  async function handleSmartClassify() {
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
  }

  async function handleResetShelves() {
    if (!scan) return;
    try {
      await api.resetShelves(activeTab, scan.shelfScopeKey);
      await loadWorkspaceScan(activeTab, subPath);
      notify('已恢复默认语义主题分类', undefined, 'info');
    } catch (err) {
      notify('恢复失败', (err as Error).message, 'error');
    }
  }

  async function handleCreateShelf(name: string, accent: string) {
    try {
      await api.createShelf(activeTab, { name, accent, scopeKey: scan?.shelfScopeKey });
      notify('已创建自定义主题盒', `「${name}」已添加到画布`, 'success');
      await loadWorkspaceScan(activeTab, subPath);
    } catch (err) {
      notify('创建失败', (err as Error).message, 'error');
    }
  }

  async function handleDeleteShelf(shelfId: string) {
    try {
      await api.deleteShelf(activeTab, shelfId, scan?.shelfScopeKey);
      notify('已移除自定义主题盒', '项目已自动回到默认主题分组', 'info');
      await loadWorkspaceScan(activeTab, subPath);
    } catch (err) {
      notify('移除失败', (err as Error).message, 'error');
    }
  }

  async function handleCreateNewFile(fileName: string) {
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
  }

  async function handleUndo(batchId: string, toastId?: string) {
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
  }

  async function handleRemoveWorkspace(id: string) {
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
        onSelectTab={handleSelectTab}
        onOpenAddFolder={() => setShowAddFolder(true)}
        onRemoveWorkspace={handleRemoveWorkspace}
        onOpenCommandPalette={() => setShowCommand(true)}
        softwareCount={softwareApps.length}
        processCount={processData?.system.processCount || 0}
        remoteHostCount={remoteHosts.length}
        onOpenRemoteTerminal={() => {
          if (remoteHosts[0]) {
            setRemoteTerminalTarget({
              hostId: activeWorkspace?.remoteHostId || remoteHosts[0].id,
              cwd: activeWorkspace?.isRemote ? scan?.path || activeWorkspace.path : '',
            });
          }
        }}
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
                onRefresh={() => loadWorkspaceScan(activeTab, subPath)}
                isRefreshing={scanning}
                onOpenExplorer={() => api.openPath(scan?.path || activeWorkspace.path)}
                onOpenOrganize={() => setShowOrganize(true)}
                onSmartClassify={handleSmartClassify}
                isClassifying={classifying}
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
                  if (scan?.history[0]) handleUndo(scan.history[0].id);
                }}
              />
            )}

            <div className="flex-1 overflow-y-auto spatial-canvas-bg">
              {isDeepSearchActive ? (
                <DeepSearchPanel
                  query={searchQuery.trim()}
                  scope={searchScope}
                  activeWorkspaceName={activeWorkspace?.name || '当前目录'}
                  searchContent={searchContent}
                  category={searchCategory}
                  loading={deepSearching}
                  results={deepResults}
                  onChangeScope={(s) => setSearchScope(s === 'all' ? 'all' : 'current')}
                  onToggleSearchContent={() => setSearchContent((v) => !v)}
                  onChangeCategory={setSearchCategory}
                  onClearSearch={() => setSearchQuery('')}
                  onOpenWorkbench={(hit) => handleOpenWorkbench(hit, canEditInBrowser(hit) ? 'edit' : 'preview')}
                  onJumpToLocation={handleJumpToDeepHitLocation}
                  onReveal={handleRevealFile}
                />
              ) : scanError ? (
                <div className="p-10 max-w-lg mx-auto mt-12 surface-card rounded-2xl text-center space-y-3">
                  <WarningCircle size={32} weight="duotone" className="text-rose-500 mx-auto" />
                  <div className="text-[15px] font-bold">读取本地目录失败</div>
                  <p className="text-[12.5px] text-[var(--ink-muted)]">{scanError}</p>
                  <button
                    onClick={() => loadWorkspaceScan(activeTab, subPath)}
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
                  items={sortedItems}
                  selectedIds={selectedIds}
                  onChangeSelectedIds={setSelectedIds}
                  clipboard={clipboard}
                  onSelectItem={handleFileLeftClick}
                  onEnterFolder={handleEnterFolder}
                  onOpenWorkbench={handleOpenWorkbench}
                  onContextMenuItem={handleContextMenuItem}
                  onContextMenuBlank={handleContextMenuBlank}
                  onOpenExternal={handleOpenFile}
                  onRevealItem={handleRevealFile}
                  onAssignShelf={handleAssignShelf}
                  onDeleteShelf={handleDeleteShelf}
                  onResetShelves={handleResetShelves}
                  onSmartClassify={handleSmartClassify}
                  isClassifying={classifying}
                  onCreateShelf={() => setShowCreateShelf(true)}
                />
              ) : viewMode === 'grid' ? (
                <FileGridView
                  items={sortedItems}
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
                  onOpenExternal={handleOpenFile}
                  onRevealItem={handleRevealFile}
                />
              ) : (
                <StorageTreemapView
                  scan={scan}
                  items={sortedItems}
                  onSelectItem={handleFileLeftClick}
                  onOpenItem={(item) => {
                    if (item.isDirectory) handleEnterFolder(item);
                    else if (canEditInBrowser(item)) handleOpenWorkbench(item, 'edit');
                    else if (canPreviewInBrowser(item)) handleOpenWorkbench(item, 'preview');
                    else handleOpenFile(item);
                  }}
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
            onOpenWorkbench={(item) => {
              setSelectedFile(null);
              handleOpenWorkbench(item, canEditInBrowser(item) ? 'edit' : 'preview');
            }}
            onEnterFolder={(item) => {
              setSelectedFile(null);
              handleEnterFolder(item);
            }}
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

      {/* Full In-Browser File Viewer & Live Editor Modal */}
      <AnimatePresence>
        {workbenchState && (
          <FileWorkbenchModal
            file={workbenchState.file}
            initialMode={workbenchState.mode}
            siblingFiles={isDeepSearchActive ? deepResults : sortedItems}
            onSelectFile={(next, nextMode) =>
              setWorkbenchState({ file: next, mode: nextMode || workbenchState.mode })
            }
            onShowProperties={(item) => setSelectedFile(item)}
            onClose={() => setWorkbenchState(null)}
            onSaved={() => {
              if (activeTab !== 'software' && activeTab !== 'processes') {
                loadWorkspaceScan(activeTab, subPath);
              }
            }}
            onOpenExternal={handleOpenFile}
            onReveal={handleRevealFile}
            onNotify={(t, d, tone) => notify(t, d, tone)}
          />
        )}
      </AnimatePresence>

      {/* Floating Bottom Desktop Action Bar (Multi-Select & Clipboard Dock) */}
      {activeTab !== 'software' && activeTab !== 'processes' && (selectedFileItems.length > 0 || (clipboard && clipboard.items.length > 0)) && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 surface-float border border-[var(--border-strong)] rounded-2xl px-3.5 py-2 shadow-2xl flex items-center gap-2 text-[12.5px]">
          {selectedFileItems.length > 0 ? (
            <>
              <span className="px-2 py-0.5 rounded-lg bg-blue-600 text-white font-bold text-[12px]">
                已选 {selectedFileItems.length} 项
              </span>
              <button
                onClick={() => handleCopyItems(selectedFileItems)}
                className="px-2.5 py-1 rounded-lg hover:bg-black/6 dark:hover:bg-white/10 text-[var(--ink-primary)] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Copy size={14} />
                <span>复制</span>
              </button>
              <button
                onClick={() => handleCutItems(selectedFileItems)}
                className="px-2.5 py-1 rounded-lg hover:bg-black/6 dark:hover:bg-white/10 text-[var(--ink-primary)] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Scissors size={14} />
                <span>剪切</span>
              </button>
              {clipboard && !scan?.isRemote && (
                <button
                  onClick={handlePasteHere}
                  className="px-2.5 py-1 rounded-lg bg-blue-600/12 hover:bg-blue-600/20 text-blue-700 dark:text-blue-300 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <ClipboardText size={14} />
                  <span>粘贴 ({clipboard.items.length})</span>
                </button>
              )}
              {selectedFileItems.length === 1 && (
                <button
                  onClick={() => handlePromptRename(selectedFileItems[0])}
                  className="px-2.5 py-1 rounded-lg hover:bg-black/6 dark:hover:bg-white/10 text-[var(--ink-primary)] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <TextAa size={14} />
                  <span>重命名</span>
                </button>
              )}
              <button
                onClick={() => handleTrashItems(selectedFileItems)}
                className="px-2.5 py-1 rounded-lg hover:bg-rose-500/12 text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Trash size={14} />
                <span>回收站</span>
              </button>
              <div className="w-px h-4 bg-[var(--border-subtle)]" />
              <button
                onClick={() => setSelectedIds(new Set())}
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
              {!scan?.isRemote && (
                <button
                  onClick={handlePasteHere}
                  className="px-3 py-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <ClipboardText size={14} weight="bold" />
                  <span>粘贴到当前目录 (Ctrl+V)</span>
                </button>
              )}
              <button
                onClick={() => setClipboard(null)}
                className="w-6 h-6 rounded-lg hover:bg-black/6 dark:hover:bg-white/10 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] flex items-center justify-center cursor-pointer"
              >
                <X size={14} />
              </button>
            </>
          ) : null}
        </div>
      )}

      {/* Right-Click File / Folder Context Menu */}
      {contextMenu && (() => {
        const targets =
          selectedFileItems.length > 1 && selectedIds.has(contextMenu.item.id)
            ? selectedFileItems
            : [contextMenu.item];
        const multi = targets.length > 1;
        return (
          <div
            className="fixed inset-0 z-50"
            onClick={() => setContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu(null);
            }}
          >
            <div
              style={{ left: contextMenu.x, top: contextMenu.y }}
              onClick={(e) => e.stopPropagation()}
              className="fixed w-[224px] py-1.5 rounded-xl surface-float border border-[var(--border-strong)] shadow-xl text-[12.5px] text-[var(--ink-primary)] select-none"
            >
              <div className="px-3 py-1.5 text-[11px] font-semibold text-[var(--ink-muted)] truncate border-b border-[var(--border-subtle)] mb-1">
                {multi ? `已选中 ${targets.length} 个项目` : contextMenu.item.name}
              </div>

              {!multi && (
                contextMenu.item.isDirectory ? (
                  <button
                    onClick={() => {
                      const it = contextMenu.item;
                      setContextMenu(null);
                      handleEnterFolder(it);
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
                        const it = contextMenu.item;
                        setContextMenu(null);
                        handleOpenWorkbench(it, 'preview');
                      }}
                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-blue-500/10 hover:text-blue-600 cursor-pointer"
                    >
                      <Eye size={14} weight="duotone" />
                      <span>直接预览</span>
                    </button>
                    {canEditInBrowser(contextMenu.item) && (
                      <button
                        onClick={() => {
                          const it = contextMenu.item;
                          setContextMenu(null);
                          handleOpenWorkbench(it, 'edit');
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-blue-500/10 hover:text-blue-600 font-semibold cursor-pointer"
                      >
                        <PencilSimple size={14} weight="duotone" />
                        <span>在线编辑文件</span>
                      </button>
                    )}
                  </>
                )
              )}

              {/* Native Desktop File Operations */}
              <div className="my-1 border-t border-[var(--border-subtle)]" />

              <button
                onClick={() => {
                  setContextMenu(null);
                  handleCopyItems(targets);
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
                  setContextMenu(null);
                  handleCutItems(targets);
                }}
                className="w-full px-3 py-1.5 text-left flex items-center justify-between hover:bg-blue-500/10 hover:text-blue-600 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Scissors size={14} />
                  <span>{multi ? `剪切 ${targets.length} 项` : '剪切'}</span>
                </span>
                <span className="text-[10.5px] font-mono text-[var(--ink-muted)]">Ctrl+X</span>
              </button>

              {clipboard && !scan?.isRemote && (
                <button
                  onClick={() => {
                    setContextMenu(null);
                    handlePasteHere();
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
                    const it = contextMenu.item;
                    setContextMenu(null);
                    handlePromptRename(it);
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
                  setContextMenu(null);
                  handleTrashItems(targets);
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
                      const it = contextMenu.item;
                      setContextMenu(null);
                      setSelectedFile(it);
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-blue-500/10 hover:text-blue-600 font-semibold cursor-pointer"
                  >
                    <Info size={14} weight="duotone" className="text-blue-600" />
                    <span>查看详细信息与属性</span>
                  </button>

                  <button
                    onClick={() => {
                      const it = contextMenu.item;
                      setContextMenu(null);
                      handleOpenFile(it);
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <ArrowSquareOut size={14} />
                    <span>使用系统默认程序打开</span>
                  </button>

                  <button
                    onClick={() => {
                      const it = contextMenu.item;
                      setContextMenu(null);
                      handleRevealFile(it);
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <FolderOpen size={14} />
                    <span>在资源管理器中定位</span>
                  </button>

                  <button
                    onClick={() => {
                      const p = contextMenu.item.path;
                      setContextMenu(null);
                      navigator.clipboard?.writeText(p);
                      notify('已复制完整路径', p, 'success');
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
      })()}

      {/* Right-Click Blank Area Context Menu */}
      {blankContextMenu && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setBlankContextMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setBlankContextMenu(null);
          }}
        >
          <div
            style={{ left: blankContextMenu.x, top: blankContextMenu.y }}
            onClick={(e) => e.stopPropagation()}
            className="fixed w-[216px] py-1.5 rounded-xl surface-float border border-[var(--border-strong)] shadow-xl text-[12.5px] text-[var(--ink-primary)] select-none"
          >
            <button
              disabled={!clipboard || Boolean(scan?.isRemote)}
              onClick={() => {
                setBlankContextMenu(null);
                handlePasteHere();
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
              disabled={Boolean(scan?.isRemote)}
              onClick={() => {
                setBlankContextMenu(null);
                handleCreateSubFolder();
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            >
              <FolderPlus size={14} />
              <span>新建文件夹</span>
            </button>

            <button
              onClick={() => {
                setBlankContextMenu(null);
                setShowCreateFile(true);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <FilePlus size={14} />
              <span>新建文档</span>
            </button>

            <div className="my-1 border-t border-[var(--border-subtle)]" />

            <button
              onClick={() => {
                setBlankContextMenu(null);
                setSelectedIds(new Set(sortedItems.map((i) => i.id)));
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
                setBlankContextMenu(null);
                scanCacheRef.current.clear();
                loadWorkspaceScan(activeTab, subPath);
              }}
              className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <ArrowsClockwise size={14} />
              <span>刷新当前目录</span>
            </button>
          </div>
        </div>
      )}

      {/* Modals & Command Palette */}
      <AnimatePresence>
        {showAddFolder && (
          <AddFolderModal
            knownPaths={knownPaths}
            remoteHosts={remoteHosts}
            onClose={() => setShowAddFolder(false)}
            onRemotesChanged={loadBootstrap}
            onAdded={async (wsId) => {
              setShowAddFolder(false);
              await loadBootstrap();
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
              await handleSmartClassify();
              setShowOrganize(false);
              setViewMode('shelves');
            }}
            onApplied={async (batchId, movedCount, label) => {
              setShowOrganize(false);
              scanCacheRef.current.clear();
              await loadWorkspaceScan(activeTab, subPath);
              notify(
                `已完成「${label}」`,
                `安全移动了 ${movedCount} 个项目，可随时一键撤回`,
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

        {showCreateFile && scan && (
          <CreateFileModal
            currentDir={scan.path}
            onClose={() => setShowCreateFile(false)}
            onCreate={handleCreateNewFile}
          />
        )}

        {remoteTerminalTarget && remoteHosts.length > 0 && (
          <RemoteTerminalModal
            remoteHosts={remoteHosts}
            initialHostId={remoteTerminalTarget.hostId}
            initialCwd={remoteTerminalTarget.cwd}
            onClose={() => setRemoteTerminalTarget(null)}
            onNotify={(t, d, tone) => notify(t, d, tone)}
          />
        )}

        {showCommand && (
          <CommandPalette
            workspaces={workspaces}
            files={scan?.items || []}
            apps={softwareApps}
            onClose={() => setShowCommand(false)}
            onSelectWorkspace={(id) => handleSelectTab(id)}
            onOpenFile={(file) => {
              if (file.isDirectory) handleEnterFolder(file);
              else if (canPreviewInBrowser(file)) handleOpenWorkbench(file, 'preview');
              else handleOpenFile(file);
            }}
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

function CreateFileModal({
  currentDir,
  onClose,
  onCreate,
}: {
  currentDir: string;
  onClose: () => void;
  onCreate: (fileName: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onCreate(name.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        onClick={(e) => e.stopPropagation()}
        className="surface-float rounded-2xl w-full max-w-[420px] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FilePlus size={18} weight="duotone" className="text-blue-600" />
            <h3 className="text-[15px] font-bold text-[var(--ink-primary)]">新建本地文档</h3>
          </div>
          <button onClick={onClose} className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer">
            <X size={17} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[12.5px] font-semibold text-[var(--ink-primary)]">
              文件名（默认自动补全 .txt，也可写 .md / .json）
            </label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：1201新口播脚本.txt 或 项目说明.md"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[13px] text-[var(--ink-primary)] outline-none focus:border-blue-500"
            />
            <div className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
              保存位置：{currentDir}
            </div>
          </div>

          <div className="pt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl border border-[var(--border-strong)] text-[12.5px] font-semibold text-[var(--ink-secondary)] cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!name.trim() || saving}
              className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[12.5px] font-semibold cursor-pointer"
            >
              {saving ? '创建中...' : '创建并立即编辑'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
