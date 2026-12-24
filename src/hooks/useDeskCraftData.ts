import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DeepSearchHit,
  FileCategory,
  FileItem,
  ProcessItem,
  ProcessScanResult,
  RemoteHostEntry,
  SoftwareItem,
  SortMode,
  WorkspaceEntry,
  WorkspaceScanResult,
} from '../types';
import { api } from '../api/client';
import { FILE_CATEGORY_META } from '../utils/format';

type NotifyFn = (
  title: string,
  description?: string,
  tone?: 'info' | 'success' | 'error',
  undoBatchId?: string
) => void;

interface UseDeskCraftDataOptions {
  activeTab: string;
  subPath: string;
  sortMode: SortMode;
  searchQuery: string;
  searchScope: 'all' | 'current';
  searchCategory: 'all' | FileCategory;
  searchContent: boolean;
  setSelectedFile: React.Dispatch<React.SetStateAction<FileItem | null>>;
  setSelectedApp: React.Dispatch<React.SetStateAction<SoftwareItem | null>>;
  setSelectedProc: React.Dispatch<React.SetStateAction<ProcessItem | null>>;
  notify: NotifyFn;
}

export function useDeskCraftData({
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
}: UseDeskCraftDataOptions) {
  const [workspaces, setWorkspaces] = useState<WorkspaceEntry[]>([]);
  const [remoteHosts, setRemoteHosts] = useState<RemoteHostEntry[]>([]);
  const [knownPaths, setKnownPaths] = useState({
    desktop: '',
    downloads: '',
    documents: '',
    pictures: '',
  });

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

  const [deepResults, setDeepResults] = useState<DeepSearchHit[]>([]);
  const [deepSearching, setDeepSearching] = useState(false);

  const scanCacheRef = useRef<Map<string, WorkspaceScanResult>>(new Map());
  const softwareLoadedRef = useRef(false);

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

  const loadWorkspaceScan = useCallback(
    async (workspaceId: string, nextSubPath = '') => {
      const cacheKey = `${workspaceId}::${nextSubPath}`;
      const cached = scanCacheRef.current.get(cacheKey);
      if (cached) {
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
    },
    [setSelectedFile]
  );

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
    [notify, setSelectedApp]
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
    [notify, setSelectedProc]
  );

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (activeTab === 'software' && !softwareLoadedRef.current) {
      softwareLoadedRef.current = true;
      loadSoftware(false);
    }
  }, [activeTab, loadSoftware]);

  useEffect(() => {
    if (activeTab !== 'processes') return;
    loadProcesses(false);
    if (!autoRefreshProcesses) return;
    const timer = setInterval(() => {
      loadProcesses(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [activeTab, autoRefreshProcesses, loadProcesses]);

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
  }, [activeTab, subPath, loadWorkspaceScan, setSelectedApp, setSelectedFile, setSelectedProc]);

  const isDeepSearchActive =
    searchQuery.trim().length > 0 && activeTab !== 'software' && activeTab !== 'processes';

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

  const refreshCurrentScan = useCallback(async () => {
    scanCacheRef.current.clear();
    await loadWorkspaceScan(activeTab, subPath);
  }, [activeTab, subPath, loadWorkspaceScan]);

  return {
    workspaces,
    remoteHosts,
    knownPaths,
    scan,
    setScan,
    scanning,
    scanError,
    scanCacheRef,
    softwareApps,
    setSoftwareApps,
    loadingSoftware,
    processData,
    loadingProcesses,
    autoRefreshProcesses,
    setAutoRefreshProcesses,
    cpuHistory,
    memHistory,
    deepResults,
    deepSearching,
    isDeepSearchActive,
    activeWorkspace,
    runningExeSet,
    sortedItems,
    loadBootstrap,
    loadWorkspaceScan,
    refreshCurrentScan,
    loadSoftware,
    loadProcesses,
  };
}
