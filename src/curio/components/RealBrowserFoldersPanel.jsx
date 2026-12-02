import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FolderSimple,
  FolderSimplePlus,
  FolderOpen,
  CaretDown,
  CaretRight,
  PencilSimple,
  Trash,
  ArrowsClockwise,
  ArrowUpRight,
  Check,
  ClockCounterClockwise,
  Sparkle,
  WarningCircle,
  Browsers,
  MagnifyingGlass,
  ArrowsLeftRight,
  GlobeSimple,
  SquaresFour,
  ListBullets,
  CloudArrowDown,
  StopCircle,
} from '@phosphor-icons/react';
import { api } from '../api/client.js';
import { RealBrowserMasonryCard } from './RealBrowserMasonryCard.jsx';

export function RealBrowserFoldersPanel({
  initialBrowser = 'chrome',
  onBrowserChange,
  onChanged,
  onOpenSync,
  showToast,
}) {
  const [browser, setBrowser] = useState(initialBrowser === 'edge' ? 'edge' : 'chrome');
  const [treeData, setTreeData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedFolderId, setSelectedFolderId] = useState('');
  const [expandedIds, setExpandedIds] = useState(() => new Set(['1', '2']));
  const [selectedNodeIds, setSelectedNodeIds] = useState(() => new Set());
  const [moveTargetId, setMoveTargetId] = useState('');
  const [filterText, setFilterText] = useState('');
  const [dragOverFolderId, setDragOverFolderId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [autoCloseBrowser, setAutoCloseBrowser] = useState(false);
  const [showBackups, setShowBackups] = useState(false);
  const [viewMode, setViewMode] = useState('masonry');
  const [includeSubfolders, setIncludeSubfolders] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [precacheStatus, setPrecacheStatus] = useState(null);

  const loadPrecacheStatus = useCallback(async () => {
    try {
      const s = await api.getPreviewPrecacheStatus();
      setPrecacheStatus(s);
      return s;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    loadPrecacheStatus();
  }, [loadPrecacheStatus]);

  useEffect(() => {
    if (!precacheStatus?.running) return undefined;
    const timer = setInterval(async () => {
      const s = await loadPrecacheStatus();
      if (s && !s.running) {
        loadTree(browser);
        onChanged?.();
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [precacheStatus?.running, loadPrecacheStatus, loadTree, browser, onChanged]);

  useEffect(() => {
    if (initialBrowser === 'chrome' || initialBrowser === 'edge') {
      setBrowser(initialBrowser);
    }
  }, [initialBrowser]);

  const loadTree = useCallback(
    async (targetBrowser = browser) => {
      setLoading(true);
      setError('');
      try {
        const res = await api.getBrowserFolderTree(targetBrowser);
        setTreeData(res);
        setSelectedNodeIds(new Set());
        const defaultRootId = res.roots?.[0]?.id || res.flatFolders?.[0]?.id || '';
        setSelectedFolderId((prev) =>
          prev && res.flatFolders?.some((f) => f.id === prev) ? prev : defaultRootId
        );
        setExpandedIds((prev) => {
          const next = new Set(prev);
          for (const r of res.roots || []) next.add(r.id);
          return next;
        });
        setMoveTargetId((prev) =>
          prev && res.flatFolders?.some((f) => f.id === prev) ? prev : defaultRootId
        );
      } catch (err) {
        setError(err?.message || '读取浏览器收藏夹失败');
        setTreeData(null);
      } finally {
        setLoading(false);
      }
    },
    [browser]
  );

  useEffect(() => {
    loadTree(browser);
  }, [browser, loadTree]);

  const activeFolder = useMemo(
    () => treeData?.flatFolders?.find((f) => f.id === selectedFolderId) || treeData?.roots?.[0] || null,
    [treeData, selectedFolderId]
  );

  // Build descendant folder ID set for the active folder so parent folders can show all bookmarks in waterfall!
  const activeDescendantIds = useMemo(() => {
    if (!treeData || !activeFolder) return new Set();
    const ids = new Set([activeFolder.id]);
    if (!includeSubfolders) return ids;
    const collect = (node) => {
      for (const ch of node.children || []) {
        ids.add(ch.id);
        collect(ch);
      }
    };
    const findAndCollect = (nodes) => {
      for (const n of nodes || []) {
        if (n.id === activeFolder.id) {
          collect(n);
          return true;
        }
        if (findAndCollect(n.children)) return true;
      }
      return false;
    };
    findAndCollect(treeData.roots || []);
    return ids;
  }, [treeData, activeFolder, includeSubfolders]);

  useEffect(() => {
    setVisibleLimit(60);
  }, [selectedFolderId, filterText, includeSubfolders, browser]);

  const folderItems = useMemo(() => {
    if (!treeData || !activeFolder) return [];
    const q = filterText.trim().toLowerCase();
    return (treeData.items || []).filter((item) => {
      if (!activeDescendantIds.has(item.folderId)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        (item.folderPath || '').toLowerCase().includes(q) ||
        (item.virtualCategory || '').toLowerCase().includes(q)
      );
    });
  }, [treeData, activeFolder, activeDescendantIds, filterText]);

  const runMutation = async (fn) => {
    setBusy(true);
    try {
      const res = await fn({ closeBrowser: autoCloseBrowser });
      showToast?.(res.message || '已同步修改浏览器收藏夹', 'success');
      await loadTree(browser);
      await onChanged?.();
    } catch (err) {
      const msg = err?.message || '操作失败';
      showToast?.(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateFolder = async (parentId) => {
    const parent = treeData?.flatFolders?.find((f) => f.id === parentId);
    const name = window.prompt(
      `在「${parent?.path || '书签栏'}」下新建真实浏览器文件夹：`,
      '新分类文件夹'
    );
    if (!name || !name.trim()) return;
    await runMutation((opts) =>
      api.createBrowserFolder(browser, { parentId, name: name.trim(), ...opts })
    );
  };

  const handleRenameFolder = async (folder) => {
    const next = window.prompt('输入新的真实浏览器文件夹名称：', folder.name);
    if (!next || !next.trim() || next.trim() === folder.name) return;
    await runMutation((opts) =>
      api.renameBrowserFolder(browser, { folderId: folder.id, name: next.trim(), ...opts })
    );
  };

  const handleDeleteFolder = async (folder) => {
    const ok = window.confirm(
      `确定删除浏览器文件夹「${folder.name}」吗？\n内部书签将安全移至上级目录（不会丢失），且删除前会自动备份原收藏夹。`
    );
    if (!ok) return;
    await runMutation((opts) =>
      api.deleteBrowserFolder(browser, {
        folderId: folder.id,
        moveChildrenToParent: true,
        ...opts,
      })
    );
  };

  const handleMoveSelected = async (targetId, overrideIds = null) => {
    const ids = overrideIds || Array.from(selectedNodeIds);
    if (ids.length === 0 || !targetId) return;
    await runMutation((opts) =>
      api.moveBrowserBookmarks(browser, {
        nodeIds: ids,
        targetFolderId: targetId,
        ...opts,
      })
    );
  };

  const handleApplyVirtualToBrowser = async (mode) => {
    const desc =
      mode === 'mirror'
        ? '将在浏览器书签栏新建/刷新「Curio 智能分类」镜像目录（不会动你现有的任何浏览器文件夹），且操作前自动备份。确认继续？'
        : '将把浏览器书签栏根目录下的散落书签，按 Curio 虚拟分类直接归入真实文件夹（操作前自动备份，可随时还原）。确认继续？';
    if (!window.confirm(desc)) return;
    await runMutation((opts) => api.applyVirtualToBrowser(browser, { mode, ...opts }));
  };

  const handleSmartReorg = async () => {
    const ok = window.confirm(
      `确定对 ${treeData?.name || browser} 执行一键智能重组吗？\n\n将把零散文件夹（常用1~5、重复导航站、深层嵌套）无损合并为 7 大清爽主题目录并去除完全重复链接；写入前自动创建备份，随时可点「备份还原」一键回退。`
    );
    if (!ok) return;
    await runMutation((opts) => api.smartReorgBrowser(browser, opts));
  };

  const handleCleanTitles = async () => {
    const ok = window.confirm(
      `确定批量净化 ${treeData?.name || browser} 中所有书签的显示名称吗？\n\n将自动去除飞书隐形乱码水印、冗余站点后缀（- 飞书云文档 / - ScienceDirect / - 知乎等）、HTML 标签，并为同名项（如 AdXray / Docs）补全唯一编号；操作前自动备份可一键还原。`
    );
    if (!ok) return;
    await runMutation((opts) => api.cleanBrowserTitles(browser, opts));
  };

  const handleUnifyBrowsers = async () => {
    const ok = window.confirm(
      '确定将 Edge 与 Chrome 收藏夹无损合并并完全统一吗？\n\n将取 Edge ∪ Chrome 全部唯一书签并集（零丢失），按统一的 7 大目录结构与精简命名写入双端；写入前会自动备份 Edge 与 Chrome 原书签，随时可一键还原。'
    );
    if (!ok) return;
    await runMutation((opts) => api.unifyBrowsers(opts));
  };

  const handleTogglePrecache = async () => {
    try {
      if (precacheStatus?.running) {
        const res = await api.cancelPreviewPrecache();
        showToast?.(res.message || '已停止预览缓存任务', 'info');
      } else {
        const res = await api.startPreviewPrecache({ force: false });
        if (res.status) setPrecacheStatus(res.status);
        showToast?.(
          res.status?.pending > 0
            ? `已启动后台全库预览缓存（待缓存 ${res.status.pending} 项，已缓存 ${res.status.alreadyCached} 项）`
            : '所有可抓取书签预览均已缓存完成',
          'success'
        );
      }
      await loadPrecacheStatus();
    } catch (err) {
      showToast?.(err?.message || '操作预览缓存任务失败', 'error');
    }
  };

  const handleRestoreBackup = async (backupName) => {
    if (!window.confirm(`确定将 ${treeData?.name} 收藏夹还原到备份 ${backupName} 吗？`)) return;
    setShowBackups(false);
    await runMutation((opts) => api.restoreBrowserBackup(browser, { backupName, ...opts }));
  };

  const toggleExpand = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderFolderNode = (folder) => {
    const hasKids = folder.children && folder.children.length > 0;
    const isExpanded = expandedIds.has(folder.id);
    const isSelected = activeFolder?.id === folder.id;
    const isDropOver = dragOverFolderId === folder.id;

    return (
      <div key={folder.id}>
        <div
          onClick={() => setSelectedFolderId(folder.id)}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOverFolderId(folder.id);
          }}
          onDragLeave={() => {
            if (dragOverFolderId === folder.id) setDragOverFolderId(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragOverFolderId(null);
            const raw = e.dataTransfer.getData('application/x-curio-browser-nodes');
            if (!raw) return;
            try {
              const ids = JSON.parse(raw);
              if (Array.isArray(ids) && ids.length > 0 && folder.id !== activeFolder?.id) {
                handleMoveSelected(folder.id, ids);
              }
            } catch {}
          }}
          style={{ paddingLeft: `${folder.depth * 14 + 8}px` }}
          className={`group flex items-center justify-between gap-1 pr-2 py-1.5 rounded-xl text-[12.5px] cursor-pointer transition-colors ${
            isDropOver
              ? 'bg-blue-600/15 ring-2 ring-blue-500 text-blue-700 font-semibold'
              : isSelected
                ? 'bg-[#111214] text-white font-medium'
                : 'text-[#3F444E] hover:bg-black/[0.045]'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (hasKids) toggleExpand(folder.id);
              }}
              className={`w-4 h-4 flex items-center justify-center shrink-0 ${hasKids ? 'cursor-pointer opacity-75' : 'opacity-0 pointer-events-none'}`}
            >
              {isExpanded ? <CaretDown size={11} weight="bold" /> : <CaretRight size={11} weight="bold" />}
            </button>
            {isSelected ? (
              <FolderOpen size={15} weight="fill" className="text-amber-300 shrink-0" />
            ) : (
              <FolderSimple size={15} weight="duotone" className="text-amber-600 shrink-0" />
            )}
            <span className="truncate">{folder.name}</span>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <div className="hidden group-hover:flex items-center gap-0.5 mr-1">
              <button
                type="button"
                disabled={busy}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCreateFolder(folder.id);
                }}
                title="在此文件夹下新建子文件夹"
                className={`w-5 h-5 rounded flex items-center justify-center cursor-pointer ${
                  isSelected ? 'hover:bg-white/20 text-white' : 'hover:bg-black/10 text-[#4B505A]'
                }`}
              >
                <FolderSimplePlus size={12} />
              </button>
              {!folder.isRoot && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRenameFolder(folder);
                    }}
                    title="重命名浏览器文件夹"
                    className={`w-5 h-5 rounded flex items-center justify-center cursor-pointer ${
                      isSelected ? 'hover:bg-white/20 text-white' : 'hover:bg-black/10 text-[#4B505A]'
                    }`}
                  >
                    <PencilSimple size={11} />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteFolder(folder);
                    }}
                    title="删除文件夹（内容安全移至上级）"
                    className={`w-5 h-5 rounded flex items-center justify-center cursor-pointer ${
                      isSelected ? 'hover:bg-rose-500/40 text-rose-200' : 'hover:bg-rose-500/15 text-rose-600'
                    }`}
                  >
                    <Trash size={11} />
                  </button>
                </>
              )}
            </div>
            <span
              className={`text-[10.5px] tabular-nums px-1.5 py-0.5 rounded-full ${
                isSelected ? 'bg-white/15 text-white/90' : 'text-[#8E95A2]'
              }`}
            >
              {folder.directCount > 0 ? folder.directCount : folder.totalCount}
            </span>
          </div>
        </div>

        {hasKids && isExpanded && (
          <div className="mt-0.5 space-y-0.5">{folder.children.map((ch) => renderFolderNode(ch))}</div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Real Browser Mode Warning & Control Banner */}
      <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-r from-blue-50/90 via-white to-indigo-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="inline-flex p-0.5 rounded-xl bg-white border border-black/[0.08] shadow-2xs">
              {[
                { id: 'chrome', label: 'Google Chrome' },
                { id: 'edge', label: 'Microsoft Edge' },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setBrowser(b.id);
                    onBrowserChange?.(b.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                    browser === b.id
                      ? 'bg-[#2563EB] text-white shadow-2xs'
                      : 'text-[#4B505A] hover:text-[#111214]'
                  }`}
                >
                  <Browsers size={14} weight={browser === b.id ? 'fill' : 'regular'} />
                  <span>{b.label}</span>
                </button>
              ))}
            </div>

            {treeData && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium border ${
                  treeData.bridgeOnline
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : treeData.running
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    treeData.bridgeOnline
                      ? 'bg-emerald-500'
                      : treeData.running
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  }`}
                />
                {treeData.bridgeOnline
                  ? '实时扩展在线 · 直接生效'
                  : treeData.running
                    ? `${treeData.name} 运行中`
                    : `${treeData.name} 未运行 · 可直接安全写入`}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={busy || !treeData}
              onClick={handleTogglePrecache}
              className={`h-8.5 px-3 rounded-xl text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                precacheStatus?.running
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-[#111214] hover:bg-[#2A2D34] text-white'
              }`}
            >
              {precacheStatus?.running ? (
                <>
                  <StopCircle size={14} weight="fill" />
                  <span>
                    停止缓存 ({(precacheStatus.alreadyCached || 0) + (precacheStatus.newlyCached || 0)}/
                    {precacheStatus.total || 0})
                  </span>
                </>
              ) : (
                <>
                  <CloudArrowDown size={14} weight="bold" />
                  <span>
                    缓存全库预览
                    {precacheStatus?.cachedFilesOnDisk ? ` (${precacheStatus.cachedFilesOnDisk})` : ''}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={busy || !treeData}
              onClick={handleUnifyBrowsers}
              className="h-8.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ArrowsLeftRight size={13} weight="bold" />
              <span>统一 Edge & Chrome</span>
            </button>

            <button
              type="button"
              disabled={busy || !treeData}
              onClick={handleSmartReorg}
              className="h-8.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkle size={13} weight="fill" />
              <span>一键智能重组（7大类+去重）</span>
            </button>

            <button
              type="button"
              disabled={busy || !treeData}
              onClick={handleCleanTitles}
              className="h-8.5 px-3 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-200 text-[12px] font-semibold text-emerald-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <PencilSimple size={13} weight="bold" />
              <span>净化书签名称</span>
            </button>

            <button
              type="button"
              disabled={busy || !treeData}
              onClick={() => handleApplyVirtualToBrowser('mirror')}
              className="h-8.5 px-3 rounded-xl bg-white hover:bg-blue-50 border border-blue-200 text-[12px] font-semibold text-blue-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkle size={13} weight="fill" />
              <span>虚拟分类镜像写入浏览器</span>
            </button>

            <button
              type="button"
              disabled={busy || !treeData}
              onClick={() => handleApplyVirtualToBrowser('reorganize-root')}
              className="h-8.5 px-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ArrowsLeftRight size={13} weight="bold" />
              <span>归类书签栏散落项</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowBackups((v) => !v)}
                className="h-8.5 px-3 rounded-xl bg-white hover:bg-[#F3F4F6] border border-black/[0.08] text-[12px] font-medium text-[#3F444E] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ClockCounterClockwise size={14} />
                <span>备份还原 ({treeData?.backups?.length || 0})</span>
              </button>

              {showBackups && (
                <div className="absolute right-0 mt-1.5 w-[310px] rounded-2xl bg-white border border-black/[0.08] shadow-xl p-2 z-30 space-y-1">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[#6B7280] border-b border-black/[0.06]">
                    每次修改前自动创建的原书签快照
                  </div>
                  {!treeData?.backups?.length ? (
                    <div className="px-3 py-4 text-center text-[12px] text-[#8E95A2]">暂无历史备份</div>
                  ) : (
                    treeData.backups.map((bk) => (
                      <button
                        key={bk.name}
                        type="button"
                        onClick={() => handleRestoreBackup(bk.name)}
                        className="w-full px-2.5 py-1.5 rounded-xl hover:bg-blue-50 text-left flex items-center justify-between gap-2 text-[11.5px] cursor-pointer"
                      >
                        <span className="truncate text-[#2A2D34] font-mono">{bk.name.replace('.Bookmarks.bak', '')}</span>
                        <span className="text-blue-600 font-semibold shrink-0">还原</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => loadTree(browser)}
              title="重新读取浏览器真实收藏夹"
              className="w-8.5 h-8.5 rounded-xl bg-white hover:bg-[#F3F4F6] border border-black/[0.08] text-[#4B505A] flex items-center justify-center cursor-pointer"
            >
              <ArrowsClockwise size={15} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Live Preview Pre-Cache & Proxy Status Bar */}
        {precacheStatus && (precacheStatus.running || precacheStatus.cachedFilesOnDisk > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/85 border border-indigo-200/70 text-[11.5px] text-[#3F444E]">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
                <span
                  className={`w-2 h-2 rounded-full ${
                    precacheStatus.running ? 'bg-indigo-500 animate-pulse' : 'bg-emerald-500'
                  }`}
                />
                {precacheStatus.running ? '后台全库预览缓存运行中' : '本地预览图缓存就绪'}
              </span>
              <span className="text-[#6B7280]">
                磁盘已缓存 <strong>{precacheStatus.cachedFilesOnDisk}</strong> 张（{precacheStatus.cachedTotalMB} MB）
              </span>
              {precacheStatus.running && (
                <span className="text-indigo-700 font-mono">
                  进度 {precacheStatus.processed}/{precacheStatus.processed + precacheStatus.pending} · 新增{' '}
                  {precacheStatus.newlyCached} · 跳过/失败 {precacheStatus.failed + precacheStatus.skipped}
                </span>
              )}
            </div>
            <div className="text-[11px] font-mono text-[#6B7280] truncate max-w-[360px]">
              {precacheStatus.proxy?.enabled
                ? `代理已启用 ${precacheStatus.proxy.proxyUrl}（本地/局域网直连）`
                : '直连模式（未检测到系统 HTTP 代理）'}
            </div>
          </div>
        )}

        {/* Browser Running Safety Notice */}
        {treeData?.running && !treeData?.bridgeOnline && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50/90 border border-amber-200/80 text-[12px] text-amber-900">
            <div className="flex items-center gap-2">
              <WarningCircle size={15} weight="fill" className="text-amber-600 shrink-0" />
              <span>
                检测到 <strong>{treeData.name}</strong> 正在运行：修改真实收藏夹需先关闭浏览器（或安装同步扩展实时写入）。
              </span>
            </div>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold select-none">
                <input
                  type="checkbox"
                  checked={autoCloseBrowser}
                  onChange={(e) => setAutoCloseBrowser(e.target.checked)}
                  className="accent-blue-600 rounded"
                />
                <span>操作时自动关闭 {treeData.name} 并保存</span>
              </label>
              <button
                type="button"
                onClick={() => onOpenSync?.('browsers')}
                className="text-blue-700 hover:underline font-semibold cursor-pointer"
              >
                安装实时扩展
              </button>
            </div>
          </div>
        )}
      </div>

      {error ? (
        <div className="rounded-2xl bg-white border border-rose-200 p-8 text-center space-y-2">
          <div className="text-[14px] font-semibold text-rose-700">{error}</div>
          <button
            type="button"
            onClick={() => loadTree(browser)}
            className="px-4 py-1.5 rounded-xl bg-[#111214] text-white text-[12.5px] font-medium cursor-pointer"
          >
            重试读取
          </button>
        </div>
      ) : loading && !treeData ? (
        <div className="rounded-2xl bg-white border border-black/[0.06] p-12 text-center text-[13px] text-[#6B7280]">
          正在读取 {browser === 'edge' ? 'Microsoft Edge' : 'Google Chrome'} 真实收藏夹目录树…
        </div>
      ) : treeData ? (
        <div className="grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] gap-4 items-start">
          {/* Left: Real Browser Folder Tree */}
          <div className="bg-white rounded-2xl border border-black/[0.06] shadow-2xs overflow-hidden">
            <div className="px-3.5 py-3 border-b border-black/[0.06] flex items-center justify-between gap-2 bg-[#FAFAFA]">
              <div>
                <div className="text-[13px] font-bold text-[#111214]">浏览器真实文件夹</div>
                <div className="text-[11px] text-[#8E95A2]">
                  {treeData.totalFolders} 个文件夹 · {treeData.totalBookmarks} 条书签
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleCreateFolder(activeFolder?.id || treeData.roots?.[0]?.id || 'bookmark_bar')}
                className="px-2.5 py-1 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <FolderSimplePlus size={13} weight="bold" />
                <span>新建</span>
              </button>
            </div>

            <div className="p-2 max-h-[68vh] overflow-y-auto space-y-1">
              {(treeData.roots || []).map((root) => renderFolderNode(root))}
            </div>
            <div className="px-3 py-2 border-t border-black/[0.05] bg-[#FAFAFA] text-[11px] text-[#8E95A2]">
              提示：直接把右侧书签拖拽到左侧任意文件夹即可移动
            </div>
          </div>

          {/* Right: Real Bookmarks Inside Selected Folder */}
          <div className="bg-white rounded-2xl border border-black/[0.06] shadow-2xs overflow-hidden">
            <div className="px-4 py-3 border-b border-black/[0.06] flex flex-wrap items-center justify-between gap-3 bg-[#FAFAFA]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <FolderOpen size={17} weight="duotone" className="text-amber-600 shrink-0" />
                  <span className="text-[14.5px] font-bold text-[#111214] truncate">
                    {activeFolder?.path || '书签栏'}
                  </span>
                  <span className="text-[11.5px] font-mono text-[#8E95A2]">{folderItems.length} 项</span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Waterfall vs List View Switcher */}
                <div className="inline-flex p-0.5 rounded-lg bg-[#EFEFF1] border border-black/[0.06]">
                  <button
                    type="button"
                    onClick={() => setViewMode('masonry')}
                    className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      viewMode === 'masonry'
                        ? 'bg-[#111214] text-white shadow-2xs'
                        : 'text-[#4B505A] hover:text-[#111214]'
                    }`}
                  >
                    <SquaresFour size={13} weight={viewMode === 'masonry' ? 'fill' : 'regular'} />
                    <span>画廊瀑布流</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      viewMode === 'list'
                        ? 'bg-[#111214] text-white shadow-2xs'
                        : 'text-[#4B505A] hover:text-[#111214]'
                    }`}
                  >
                    <ListBullets size={13} weight="bold" />
                    <span>列表</span>
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-white border border-black/[0.08] text-[11.5px] font-medium text-[#3F444E] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeSubfolders}
                    onChange={(e) => setIncludeSubfolders(e.target.checked)}
                    className="accent-blue-600 rounded"
                  />
                  <span>含子目录</span>
                </label>

                <div className="relative">
                  <MagnifyingGlass size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8E95A2]" />
                  <input
                    type="text"
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder="筛选当前文件夹书签…"
                    className="h-8 pl-7 pr-3 rounded-lg bg-white border border-black/[0.08] text-[12px] text-[#111214] outline-none focus:border-blue-500 w-[180px]"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (selectedNodeIds.size === folderItems.length && folderItems.length > 0) {
                      setSelectedNodeIds(new Set());
                    } else {
                      setSelectedNodeIds(new Set(folderItems.map((i) => i.nodeId)));
                    }
                  }}
                  className="h-8 px-2.5 rounded-lg bg-white hover:bg-[#F3F4F6] border border-black/[0.08] text-[12px] font-medium text-[#3F444E] cursor-pointer"
                >
                  {selectedNodeIds.size > 0 && selectedNodeIds.size === folderItems.length ? '取消全选' : '全选'}
                </button>

                {selectedNodeIds.size > 0 && (
                  <div className="flex items-center gap-1.5 bg-blue-50 border border-blue-200 rounded-xl px-2 py-1">
                    <span className="text-[11.5px] font-bold text-blue-700">已选 {selectedNodeIds.size} 项 →</span>
                    <select
                      value={moveTargetId}
                      onChange={(e) => setMoveTargetId(e.target.value)}
                      className="text-[12px] bg-white border border-blue-200 rounded-lg px-2 py-0.5 text-[#111214] max-w-[180px]"
                    >
                      {(treeData.flatFolders || []).map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.path}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy || !moveTargetId || moveTargetId === activeFolder?.id}
                      onClick={() => handleMoveSelected(moveTargetId)}
                      className="px-2.5 py-0.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-[11.5px] font-semibold cursor-pointer"
                    >
                      移动
                    </button>
                  </div>
                )}
              </div>
            </div>

            {folderItems.length === 0 ? (
              <div className="p-12 text-center text-[13px] text-[#8E95A2] space-y-2">
                <div>当前浏览器文件夹下暂无匹配书签</div>
              </div>
            ) : viewMode === 'masonry' ? (
              <div className="p-4 max-h-[72vh] overflow-y-auto bg-[#F8F9FB]">
                <div className="columns-1 sm:columns-2 xl:columns-3 2xl:columns-4 gap-3.5">
                  {folderItems.slice(0, visibleLimit).map((item) => (
                    <RealBrowserMasonryCard
                      key={item.nodeId}
                      item={item}
                      checked={selectedNodeIds.has(item.nodeId)}
                      showFolderBadge={includeSubfolders && activeDescendantIds.size > 1}
                      onDragStart={(e) => {
                        const dragIds = selectedNodeIds.has(item.nodeId)
                          ? Array.from(selectedNodeIds)
                          : [item.nodeId];
                        e.dataTransfer.setData('application/x-curio-browser-nodes', JSON.stringify(dragIds));
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onToggleSelect={() => {
                        setSelectedNodeIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.nodeId)) next.delete(item.nodeId);
                          else next.add(item.nodeId);
                          return next;
                        });
                      }}
                    />
                  ))}
                </div>
                {folderItems.length > visibleLimit && (
                  <div className="pt-4 pb-2 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisibleLimit((v) => v + 80)}
                      className="px-4 py-1.5 rounded-xl bg-white hover:bg-[#F3F4F6] border border-black/[0.1] text-[12px] font-semibold text-[#111214] cursor-pointer shadow-2xs"
                    >
                      加载更多书签（已显示 {visibleLimit} / {folderItems.length}）
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-black/[0.05] max-h-[72vh] overflow-y-auto">
                {folderItems.map((item) => {
                  const checked = selectedNodeIds.has(item.nodeId);
                  return (
                    <div
                      key={item.nodeId}
                      draggable
                      onDragStart={(e) => {
                        const dragIds = selectedNodeIds.has(item.nodeId)
                          ? Array.from(selectedNodeIds)
                          : [item.nodeId];
                        e.dataTransfer.setData('application/x-curio-browser-nodes', JSON.stringify(dragIds));
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onClick={() => {
                        setSelectedNodeIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.nodeId)) next.delete(item.nodeId);
                          else next.add(item.nodeId);
                          return next;
                        });
                      }}
                      className={`group flex items-center gap-3 px-4 py-2.5 cursor-pointer transition-colors ${
                        checked ? 'bg-blue-50/70' : 'hover:bg-[#FAFAFA]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNodeIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.nodeId)) next.delete(item.nodeId);
                            else next.add(item.nodeId);
                            return next;
                          });
                        }}
                        className={`w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                          checked
                            ? 'bg-blue-600 border-blue-600 text-white'
                            : 'border-black/[0.2] bg-white text-transparent group-hover:border-blue-400'
                        }`}
                      >
                        <Check size={11} weight="bold" />
                      </button>

                      {/* Mini Webpage Thumbnail if cached, else Favicon */}
                      {item.coverImage ? (
                        <img
                          src={item.coverImage}
                          alt=""
                          loading="lazy"
                          className="w-12 h-8 rounded-md object-cover object-top border border-black/[0.08] shrink-0 bg-[#F3F4F6]"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-[#F3F4F6] border border-black/[0.06] flex items-center justify-center shrink-0">
                          {item.favicon ? (
                            <img src={item.favicon} alt="" className="w-4 h-4 object-contain" />
                          ) : (
                            <GlobeSimple size={15} className="text-[#8E95A2]" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold text-[#111214] truncate">{item.title}</div>
                        <div className="text-[11px] text-[#8E95A2] truncate">{item.url}</div>
                      </div>

                      {item.virtualCategory && (
                        <span
                          title="此书签在 Curio 前端中的虚拟分类"
                          className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10.5px] font-medium shrink-0"
                        >
                          虚拟:{item.virtualCategory}
                        </span>
                      )}

                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="打开原网页"
                        className="w-7 h-7 rounded-lg hover:bg-black/[0.06] text-[#6B7280] hover:text-[#111214] flex items-center justify-center shrink-0"
                      >
                        <ArrowUpRight size={14} weight="bold" />
                      </a>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
