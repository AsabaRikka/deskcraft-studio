import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SquaresFour,
  Rows,
  Trash,
  ArrowsClockwise,
  X,
  SortAscending,
  Tag,
  CheckSquare,
  ArrowUpRight,
  ShieldCheck,
  Browsers,
  Sparkle,
} from '@phosphor-icons/react';
import { api } from './api/client.js';
import { Sidebar } from './components/Sidebar.jsx';
import { TopBar } from './components/TopBar.jsx';
import { MasonryGrid } from './components/MasonryGrid.jsx';
import { RealBrowserFoldersPanel } from './components/RealBrowserFoldersPanel.jsx';
import { DetailDrawer } from './components/DetailDrawer.jsx';
import { AddBookmarkModal } from './components/AddBookmarkModal.jsx';
import { ImportModal } from './components/ImportModal.jsx';
import { SettingsModal } from './components/SettingsModal.jsx';
import { BrowserSyncModal } from './components/BrowserSyncModal.jsx';
import { BatchProgressBar } from './components/BatchProgressBar.jsx';
import { BatchActionBar } from './components/BatchActionBar.jsx';
import { TodoWorkspace } from './components/TodoWorkspace.jsx';
import { MsTodoConnectModal } from './components/MsTodoConnectModal.jsx';
import { StickyNotesWorkspace } from './components/StickyNotesWorkspace.jsx';
import { MarkdownWorkspace } from './components/MarkdownWorkspace.jsx';
import { CalendarWorkspace } from './components/CalendarWorkspace.jsx';
import { EmptyState } from './components/EmptyState.jsx';
import { getPlatformMeta } from './components/platformMeta.js';

export default function App({ sectionMode, onSwitchSuite } = {}) {
  const [bookmarks, setBookmarks] = useState([]);
  const [stats, setStats] = useState(null);
  const [syncStatus, setSyncStatus] = useState(null);
  const [todoState, setTodoState] = useState({ lists: [], tasks: [], msStatus: { connected: false } });
  const [stickies, setStickies] = useState([]);
  const [mdNotes, setMdNotes] = useState([]);
  const [activeMdNoteId, setActiveMdNoteId] = useState(null);
  const [calendarEvents, setCalendarEvents] = useState([]);
  const [settings, setSettings] = useState({
    aiEnabled: false,
    categories: [
      '设计灵感',
      '开发与工程',
      'AI 与前沿',
      '效率工具',
      '阅读与文章',
      '影音与视觉',
      '生活与收藏',
    ],
    concurrency: 5,
    timeoutMs: 10000,
  });
  const [loading, setLoading] = useState(true);

  // Workspace & Filters: Pillar 1 ('todo' | 'stickies' | 'markdown' | 'calendar') vs Pillar 3 ('gallery')
  const [lastWorkspaceTool, setLastWorkspaceTool] = useState('todo');
  const [workspaceMode, setWorkspaceModeState] = useState(() =>
    sectionMode === 'workspace' ? 'todo' : 'gallery'
  );

  const setWorkspaceMode = useCallback(
    (next) => {
      setWorkspaceModeState(next);
      if (next !== 'gallery') {
        setLastWorkspaceTool(next);
        if (sectionMode && sectionMode !== 'workspace') {
          onSwitchSuite?.('workspace');
        }
      } else if (sectionMode && sectionMode !== 'gallery') {
        onSwitchSuite?.('gallery');
      }
    },
    [sectionMode, onSwitchSuite]
  );

  useEffect(() => {
    if (sectionMode === 'workspace') {
      setWorkspaceModeState((prev) => (prev === 'gallery' ? lastWorkspaceTool : prev));
    } else if (sectionMode === 'gallery') {
      setWorkspaceModeState('gallery');
    }
  }, [sectionMode, lastWorkspaceTool]);

  const handleSuiteSwitch = useCallback(
    (target) => {
      if (target === 'workspace') {
        setWorkspaceModeState((prev) => (prev === 'gallery' ? lastWorkspaceTool : prev));
      } else if (target === 'gallery') {
        setWorkspaceModeState('gallery');
      }
      onSwitchSuite?.(target);
    },
    [onSwitchSuite, lastWorkspaceTool]
  );
  const [activeView, setActiveView] = useState('all'); // 'all' | 'favorites' | 'cleanup'
  const [classifyMode, setClassifyMode] = useState('virtual'); // 'virtual' (Web-only) | 'real' (Direct Browser Folders)
  const [realBrowser, setRealBrowser] = useState('chrome'); // 'chrome' | 'edge'
  const [activeSource, setActiveSource] = useState('all');
  const [activePlatform, setActivePlatform] = useState(null);
  const [activeCategory, setActiveCategory] = useState(null);
  const [activeHealth, setActiveHealth] = useState('all');
  const [activeTag, setActiveTag] = useState(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [compact, setCompact] = useState(false);
  const [previewEpoch, setPreviewEpoch] = useState(0);

  // Multi-select batch management
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  // Overlays
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncInitialTab, setSyncInitialTab] = useState('browsers');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [msConnectOpen, setMsConnectOpen] = useState(false);

  // Live states
  const [checkingId, setCheckingId] = useState(null);
  const [activeTask, setActiveTask] = useState(null);
  const [dismissedTaskId, setDismissedTaskId] = useState(null);
  const [toast, setToast] = useState(null);
  const lastSyncStampRef = useRef('');

  const showToast = useCallback((message, tone = 'neutral') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [bmRes, setRes, syncRes, todoRes, stickyRes, mdRes, evtRes] = await Promise.all([
          api.getBookmarks(),
          api.getSettings(),
          api.getSyncStatus().catch(() => null),
          api.getTodoState().catch(() => null),
          api.getStickies().catch(() => null),
          api.getMdNotes().catch(() => null),
          api.getEvents().catch(() => null),
        ]);
        setBookmarks(bmRes.bookmarks || []);
        setStats(bmRes.stats || null);
        if (setRes.settings) setSettings(setRes.settings);
        if (todoRes) setTodoState(todoRes);
        if (stickyRes?.stickies) setStickies(stickyRes.stickies);
        if (mdRes?.notes) setMdNotes(mdRes.notes);
        if (evtRes?.events) setCalendarEvents(evtRes.events);
        if (syncRes) {
          setSyncStatus(syncRes);
          const stamp = (syncRes.browsers || [])
            .map((b) => `${b.id}:${b.lastSync?.syncedAt || ''}`)
            .join('|');
          lastSyncStampRef.current = stamp;
        }
      } catch (err) {
        showToast(err?.message || '加载书签失败', 'error');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadData(false);
    api
      .getActiveTask()
      .then((res) => {
        if (res?.task?.status === 'running') {
          setActiveTask(res.task);
        }
      })
      .catch(() => {});
  }, [loadData]);

  // Lightly poll sync status every 12s to reflect live Chrome/Edge additions or extension status
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const syncRes = await api.getSyncStatus();
        setSyncStatus(syncRes);
        const stamp = (syncRes.browsers || [])
          .map((b) => `${b.id}:${b.lastSync?.syncedAt || ''}`)
          .join('|');
        if (lastSyncStampRef.current && stamp !== lastSyncStampRef.current) {
          lastSyncStampRef.current = stamp;
          const bmRes = await api.getBookmarks();
          setBookmarks(bmRes.bookmarks || []);
          setStats(bmRes.stats || null);
        }
      } catch {
        // ignore transient errors
      }
    }, 12000);
    return () => clearInterval(timer);
  }, []);

  // Poll running batch tasks
  useEffect(() => {
    if (!activeTask || activeTask.status !== 'running') return;
    const timer = setInterval(async () => {
      try {
        const res = await api.getActiveTask();
        if (res.task) {
          setActiveTask(res.task);
          await loadData(true);
          if (res.task.status !== 'running') {
            clearInterval(timer);
          }
        }
      } catch {
        // ignore
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [activeTask, loadData]);

  const selectedBookmark = useMemo(
    () => bookmarks.find((b) => b.id === selectedId) || null,
    [bookmarks, selectedId]
  );

  const filteredBookmarks = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = bookmarks.filter((bm) => {
      if (activeView === 'favorites' && !bm.favorite) return false;
      if (activeView === 'cleanup' && !bm.needsSourceCleanup) return false;

      if (activeSource !== 'all') {
        const srcs = Array.isArray(bm.sources) ? bm.sources : [];
        if (activeSource === 'chrome' && !srcs.includes('chrome')) return false;
        if (activeSource === 'edge' && !srcs.includes('edge')) return false;
        if (activeSource === 'both' && !(srcs.includes('chrome') && srcs.includes('edge'))) {
          return false;
        }
      }

      if (activePlatform) {
        const srcs = Array.isArray(bm.sources) ? bm.sources : [];
        if (bm.platform !== activePlatform && !srcs.includes(activePlatform)) {
          return false;
        }
      }

      if (activeCategory && (bm.category || '未分类') !== activeCategory) return false;

      if (activeHealth !== 'all') {
        if (activeHealth === 'dead') {
          if (bm.healthStatus !== 'dead' && bm.healthStatus !== 'timeout') return false;
        } else if ((bm.healthStatus || 'unchecked') !== activeHealth) {
          return false;
        }
      }

      if (activeTag && !(Array.isArray(bm.tags) && bm.tags.includes(activeTag))) {
        return false;
      }

      if (q) {
        const hay = [
          bm.title,
          bm.summary,
          bm.description,
          bm.excerpt,
          bm.author,
          bm.collectionName,
          bm.domain,
          bm.siteName,
          bm.category,
          bm.originalFolder,
          bm.notes,
          ...(bm.tags || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    if (sortBy === 'latency') {
      list = [...list].sort((a, b) => (a.latencyMs ?? 99999) - (b.latencyMs ?? 99999));
    } else if (sortBy === 'domain') {
      list = [...list].sort((a, b) => (a.domain || '').localeCompare(b.domain || ''));
    } else {
      list = [...list].sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
    }

    return list;
  }, [
    bookmarks,
    activeView,
    activeSource,
    activePlatform,
    activeCategory,
    activeHealth,
    activeTag,
    search,
    sortBy,
  ]);

  const deadBookmarks = useMemo(
    () => bookmarks.filter((b) => b.healthStatus === 'dead' || b.healthStatus === 'timeout'),
    [bookmarks]
  );

  const hasFilters = Boolean(
    activeView !== 'all' ||
      activeSource !== 'all' ||
      activePlatform ||
      activeCategory ||
      activeHealth !== 'all' ||
      activeTag ||
      search.trim()
  );

  const clearFilters = () => {
    setActiveView('all');
    setActiveSource('all');
    setActivePlatform(null);
    setActiveCategory(null);
    setActiveHealth('all');
    setActiveTag(null);
    setSearch('');
  };

  // Actions
  const handleAddBookmark = async (payload) => {
    const res = await api.createBookmark(payload);
    await loadData(true);
    showToast(`已归档至「${res.bookmark.category}」并加入浏览器同步队列`);
  };

  const handleUpdateBookmark = async (id, patch) => {
    const res = await api.updateBookmark(id, patch);
    setBookmarks((prev) => prev.map((b) => (b.id === id ? res.bookmark : b)));
    loadData(true);
    return res.bookmark;
  };

  const handleDeleteBookmark = async (id) => {
    await api.deleteBookmark(id);
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
    await loadData(true);
    showToast('已删除书签并同步至队列');
  };

  const handleToggleFavorite = async (bm) => {
    await handleUpdateBookmark(bm.id, { favorite: !bm.favorite });
  };

  const handleQuickCheck = async (bm) => {
    setCheckingId(bm.id);
    try {
      const res = await api.checkBookmark(bm.id);
      setBookmarks((prev) => prev.map((b) => (b.id === bm.id ? res.bookmark : b)));
      loadData(true);
      const statusLabel =
        res.bookmark.healthStatus === 'live'
          ? `可用 (${res.bookmark.latencyMs}ms)`
          : res.bookmark.healthStatus === 'redirect'
            ? '检测到重定向'
            : '链接不可达';
      showToast(`${bm.domain}：${statusLabel}`);
      return res.bookmark;
    } catch (err) {
      showToast(err?.message || '检测失败', 'error');
    } finally {
      setCheckingId(null);
    }
  };

  const handleCheckById = async (id) => {
    const bm = bookmarks.find((b) => b.id === id);
    if (bm) return handleQuickCheck(bm);
  };

  const handleEnrichById = async (id) => {
    const res = await api.enrichBookmark(id);
    setBookmarks((prev) => prev.map((b) => (b.id === id ? res.bookmark : b)));
    loadData(true);
    showToast('已刷新封面、概要与智能分类');
    return res;
  };

  // Smart batch targeting: prioritize unchecked/unsummarized inside current filtered view (capped at 50 per click for huge libraries)
  const handleStartHealthCheck = async (customPayload) => {
    try {
      let payload = customPayload;
      if (!payload || typeof payload === 'string') {
        const uncheckedInView = filteredBookmarks.filter(
          (b) => !b.healthStatus || b.healthStatus === 'unchecked'
        );
        const targetPool = uncheckedInView.length > 0 ? uncheckedInView : filteredBookmarks;
        const batch = targetPool.slice(0, 50).map((b) => b.id);
        payload = { ids: batch };
      }
      const res = await api.startHealthCheck(payload);
      setDismissedTaskId(null);
      setActiveTask(res.task);
    } catch (err) {
      showToast(err?.message || '无法启动测活', 'error');
    }
  };

  const handleStartOrganize = async (customPayload) => {
    try {
      let payload = customPayload;
      if (!payload || typeof payload === 'string') {
        const unsummarizedInView = filteredBookmarks.filter(
          (b) => !b.summary || !b.coverImage
        );
        const targetPool = unsummarizedInView.length > 0 ? unsummarizedInView : filteredBookmarks;
        const batch = targetPool.slice(0, 30).map((b) => b.id);
        payload = { ids: batch };
      }
      const res = await api.startOrganize(payload);
      setDismissedTaskId(null);
      setActiveTask(res.task);
    } catch (err) {
      showToast(err?.message || '无法启动智能整理', 'error');
    }
  };

  const handleCancelTask = async (id) => {
    await api.cancelTask(id);
    const res = await api.getActiveTask();
    setActiveTask(res.task);
    loadData(true);
  };

  const handleBulkCleanDead = async () => {
    if (deadBookmarks.length === 0) return;
    const ids = deadBookmarks.map((b) => b.id);
    const res = await api.bulkDeleteBookmarks(ids);
    await loadData(true);
    setActiveHealth('all');
    showToast(`已清理 ${res.removed} 条失效书签（已加入浏览器同步删除队列）`);
  };

  // Browser sync handlers
  const handleRefreshSyncStatus = async () => {
    const syncRes = await api.getSyncStatus();
    setSyncStatus(syncRes);
    await loadData(true);
  };

  const handleUpdateSyncConfig = async (patch) => {
    await api.updateSyncConfig(patch);
    const syncRes = await api.getSyncStatus();
    setSyncStatus(syncRes);
  };

  const handlePullSync = async (browser = 'all', profile) => {
    const res = await api.pullBrowserSync({ browser, profile });
    if (res.status) setSyncStatus(res.status);
    await loadData(true);
    return res;
  };

  const handlePushSync = async (payload) => {
    const res = await api.pushBrowserSync(payload);
    if (res.status) setSyncStatus(res.status);
    await loadData(true);
    return res;
  };

  const handleAlignBrowsers = async (payload) => {
    const res = await api.alignBrowsers(payload);
    if (res.status) setSyncStatus(res.status);
    await loadData(true);
    return res;
  };

  const handlePullBilibiliPublic = async (input) => {
    const res = await api.pullBilibiliPublic(input);
    await loadData(true);
    return res;
  };

  const handleImportChatFile = async (file, platformHint) => {
    const res = await api.importChatExport(file, platformHint);
    await loadData(true);
    return res;
  };

  const openSyncHub = (tab = 'browsers') => {
    setSyncInitialTab(tab);
    setSyncOpen(true);
  };

  // Multi-select & Batch Operations
  const handleToggleSelectCard = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllInView = () => {
    setSelectedIds(new Set(filteredBookmarks.slice(0, 200).map((b) => b.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectionMode(false);
  };

  const handleBulkCategory = async (category) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    const res = await api.bulkUpdateBookmarks({ ids, category });
    await loadData(true);
    clearSelection();
    showToast(`已将 ${res.updatedCount} 条归入虚拟分类「${category}」（不影响浏览器原收藏夹）`);
  };

  const handleBulkAddTag = async (tag) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    const res = await api.bulkUpdateBookmarks({ ids, addTag: tag });
    await loadData(true);
    clearSelection();
    showToast(`已为 ${res.updatedCount} 条添加标签「${tag}」`);
  };

  const handleBulkMarkCleanup = async (flag = true, customIds) => {
    const ids = customIds || [...selectedIds];
    if (ids.length === 0) return;
    const res = await api.bulkUpdateBookmarks({ ids, needsSourceCleanup: flag });
    await loadData(true);
    if (!customIds) clearSelection();
    showToast(flag ? `已将 ${res.updatedCount} 条加入「原平台待清理」` : `已移出待清理清单`);
  };

  const handleBulkDeleteSelected = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    const res = await api.bulkDeleteBookmarks(ids);
    await loadData(true);
    clearSelection();
    showToast(`已删除 ${res.removed} 条记录（浏览器书签已入同步删除队列）`);
  };

  // AI Interactive Follow-up & To Do Integration
  const handleFollowupBookmark = async (id, payload) => {
    const res = await api.followupBookmark(id, payload);
    if (res.bookmark) {
      setBookmarks((prev) => prev.map((b) => (b.id === id ? res.bookmark : b)));
    }
    return res;
  };

  const handleAddBookmarksToTodo = async (ids) => {
    if (!ids || ids.length === 0) return;
    const res = await api.createTodoFromBookmarks({ ids, myDay: true });
    if (res.state) setTodoState(res.state);
    showToast(
      `已创建 ${res.createdCount} 条待办计划${
        todoState?.msStatus?.connected ? '（已同步至 Microsoft To Do）' : ''
      }`
    );
  };

  const handleAddExtractedTasks = async (bookmark, tasks) => {
    let lastState = null;
    for (const t of tasks) {
      const res = await api.createTodoTask({
        title: t.title,
        body: t.body || '',
        myDay: true,
        sourceBookmarkId: bookmark.id,
        sourceUrl: bookmark.url,
        sourcePlatform: bookmark.platform || bookmark.domain,
      });
      if (res.state) lastState = res.state;
    }
    if (lastState) setTodoState(lastState);
    showToast(`已发送 ${tasks.length} 条拆解待办到「计划」`);
  };

  // Todo CRUD & MS To Do Sync handlers
  const handleCreateTodoList = async (title) => {
    const res = await api.createTodoList(title);
    if (res.state) setTodoState(res.state);
    return res;
  };

  const handleDeleteTodoList = async (id) => {
    const res = await api.deleteTodoList(id);
    if (res.state) setTodoState(res.state);
  };

  const handleCreateTodoTask = async (payload) => {
    const res = await api.createTodoTask(payload);
    if (res.state) setTodoState(res.state);
    return res;
  };

  const handleUpdateTodoTask = async (id, patch) => {
    const res = await api.updateTodoTask(id, patch);
    if (res.state) setTodoState(res.state);
    return res;
  };

  const handleDeleteTodoTask = async (id) => {
    const res = await api.deleteTodoTask(id);
    if (res.state) setTodoState(res.state);
  };

  const handleSyncMsTodo = async () => {
    const res = await api.syncMsTodo();
    if (res.state) setTodoState(res.state);
    showToast(`Microsoft To Do 同步完成（拉取 ${res.summary?.pulledTasks ?? 0} 条，推送 ${res.summary?.pushedTasks ?? 0} 条）`);
    return res;
  };

  const handlePollMsDeviceCode = async () => {
    const res = await api.pollMsDeviceCode();
    if (res.state) setTodoState(res.state);
    return res;
  };

  const handleConnectMsToken = async (token) => {
    const res = await api.connectMsToken(token);
    if (res.state) setTodoState(res.state);
    return res;
  };

  const handleDisconnectMsTodo = async () => {
    const res = await api.disconnectMsTodo();
    if (res.state) setTodoState(res.state);
  };

  // Sticky Notes handlers
  const handleCreateSticky = async (payload) => {
    const res = await api.createSticky(payload);
    if (res.stickies) setStickies(res.stickies);
    showToast('已添加便签');
  };

  const handleUpdateSticky = async (id, patch) => {
    const res = await api.updateSticky(id, patch);
    if (res.stickies) setStickies(res.stickies);
  };

  const handleDeleteSticky = async (id) => {
    const res = await api.deleteSticky(id);
    if (res.stickies) setStickies(res.stickies);
    showToast('已删除便签');
  };

  const handlePromoteStickyToMd = async (sticky) => {
    const res = await api.createMdNote({
      title: sticky.title || '便签整理笔记',
      folder: '便签归档',
      content: `# ${sticky.title || '便签笔记'}\n\n${sticky.content || ''}\n`,
    });
    if (res.notes) setMdNotes(res.notes);
    if (res.note?.id) {
      setActiveMdNoteId(res.note.id);
      setWorkspaceMode('markdown');
    }
    showToast('已升级为 Markdown 笔记');
  };

  const handleStickyToTodo = async (sticky) => {
    const res = await api.createTodoTask({
      title: sticky.title || sticky.content?.slice(0, 40) || '便签待办',
      body: sticky.content || '',
      myDay: true,
    });
    if (res.state) setTodoState(res.state);
    showToast('已发送到「计划 · To Do」');
  };

  // Markdown Notes handlers
  const handleCreateMdNote = async (payload) => {
    const res = await api.createMdNote(payload);
    if (res.notes) setMdNotes(res.notes);
    return res;
  };

  const handleUpdateMdNote = async (id, patch) => {
    const res = await api.updateMdNote(id, patch);
    if (res.notes) setMdNotes(res.notes);
    return res;
  };

  const handleDeleteMdNote = async (id) => {
    const res = await api.deleteMdNote(id);
    if (res.notes) setMdNotes(res.notes);
    showToast('已删除笔记');
  };

  const handleSaveBookmarkToMd = async (bookmark) => {
    const res = await api.createMdNoteFromBookmark(bookmark.id);
    if (res.notes) setMdNotes(res.notes);
    if (res.note?.id) {
      setActiveMdNoteId(res.note.id);
      setSelectedId(null);
      setWorkspaceMode('markdown');
    }
    showToast('已存入 Markdown 笔记并打开');
  };

  const handleMdNoteToTodo = async (note) => {
    const res = await api.createTodoTask({
      title: `完善笔记：${note.title}`,
      body: (note.content || '').slice(0, 300),
      myDay: true,
      sourceUrl: note.sourceUrl || '',
    });
    if (res.state) setTodoState(res.state);
    showToast('已发送到「计划 · To Do」');
  };

  // Calendar Events handlers
  const handleCreateEvent = async (payload) => {
    const res = await api.createEvent(payload);
    if (res.events) setCalendarEvents(res.events);
    showToast('已添加日程');
  };

  const handleDeleteEvent = async (id) => {
    const res = await api.deleteEvent(id);
    if (res.events) setCalendarEvents(res.events);
    showToast('已删除日程');
  };

  const handleImportFile = async (file) => {
    const res = await api.importFile(file);
    await loadData(true);
    return res;
  };

  const handleSaveSettings = async (nextSettings) => {
    const res = await api.saveSettings(nextSettings);
    setSettings(res.settings);
    await loadData(true);
    showToast('设置已保存');
  };

  const handleResetDemo = async () => {
    await api.resetDemo();
    clearFilters();
    await loadData(true);
    showToast('已恢复精选示例书签库');
  };

  const headingTitle = (() => {
    if (activeView === 'favorites') return '星标精选';
    if (activeView === 'cleanup') return '原平台待清理清单';
    if (activePlatform) {
      const pm = getPlatformMeta(activePlatform);
      const base = pm ? pm.fullLabel : activePlatform;
      return activeCategory ? `${base} · ${activeCategory}` : base;
    }
    if (activeSource === 'chrome') return activeCategory ? `Chrome · ${activeCategory}` : 'Google Chrome 收藏夹';
    if (activeSource === 'edge') return activeCategory ? `Edge · ${activeCategory}` : 'Microsoft Edge 收藏夹';
    if (activeSource === 'both') return activeCategory ? `双端共有 · ${activeCategory}` : 'Chrome & Edge 双端共有';
    if (activeCategory) return activeCategory;
    if (activeHealth === 'live') return '正常可用的链接';
    if (activeHealth === 'redirect') return '已重定向的链接';
    if (activeHealth === 'dead') return '失效与超时链接';
    if (activeHealth === 'unchecked') return '待检测的链接';
    return '全部收藏';
  })();

  const visibleTask = activeTask && activeTask.id !== dismissedTaskId ? activeTask : null;
  const anyBridgeOnline = Boolean(syncStatus?.browsers?.some((b) => b.bridgeOnline));
  const anyLocalConnected = Boolean(
    syncStatus?.syncConfig?.connections?.chrome?.enabled ||
      syncStatus?.syncConfig?.connections?.edge?.enabled
  );
  const pendingSyncCount = syncStatus?.pendingOps?.length || 0;
  const openTodoCount = useMemo(
    () => (todoState?.tasks || []).filter((t) => t.status !== 'completed').length,
    [todoState]
  );

  return (
    <div className="min-h-dvh flex bg-[#FAFAFA] text-[#111214]">
      <Sidebar
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        workspaceMode={workspaceMode}
        onSelectWorkspace={setWorkspaceMode}
        openTodoCount={openTodoCount}
        stickiesCount={stickies.length}
        mdNotesCount={mdNotes.length}
        eventsCount={calendarEvents.length}
        msTodoConnected={Boolean(todoState?.msStatus?.connected)}
        stats={stats}
        categories={settings.categories || []}
        activeView={activeView}
        onSelectView={setActiveView}
        activeSource={activeSource}
        onSelectSource={setActiveSource}
        activePlatform={activePlatform}
        onSelectPlatform={setActivePlatform}
        activeCategory={activeCategory}
        onSelectCategory={setActiveCategory}
        activeHealth={activeHealth}
        onSelectHealth={setActiveHealth}
        aiEnabled={Boolean(settings.aiEnabled && settings.apiKey)}
        syncStatus={syncStatus}
        classifyMode={classifyMode}
        onSelectClassifyMode={setClassifyMode}
        onOpenRealBrowser={(targetBrowser) => {
          if (targetBrowser === 'chrome' || targetBrowser === 'edge') {
            setRealBrowser(targetBrowser);
          }
          setClassifyMode('real');
        }}
        onOpenSync={openSyncHub}
        onOpenSettings={() => setSettingsOpen(true)}
        onSwitchSuite={handleSuiteSwitch}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          workspaceMode={workspaceMode}
          search={search}
          onSearchChange={(val) => {
            if (workspaceMode !== 'gallery') setWorkspaceMode('gallery');
            if (classifyMode === 'real' && val.trim()) setClassifyMode('virtual');
            setSearch(val);
          }}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenAdd={() => setAddOpen(true)}
          onOpenSync={() => openSyncHub('browsers')}
          onStartHealthCheck={() => handleStartHealthCheck()}
          onStartOrganize={() => handleStartOrganize()}
          isBatchRunning={activeTask?.status === 'running'}
          pendingSyncCount={pendingSyncCount}
          anyBridgeOnline={anyBridgeOnline}
          anyLocalConnected={anyLocalConnected}
          filteredCount={filteredBookmarks.length}
        />

        {workspaceMode === 'todo' ? (
          <main className="flex-1 pb-20">
            <TodoWorkspace
              todoState={todoState}
              onCreateList={handleCreateTodoList}
              onDeleteList={handleDeleteTodoList}
              onCreateTask={handleCreateTodoTask}
              onUpdateTask={handleUpdateTodoTask}
              onDeleteTask={handleDeleteTodoTask}
              onSyncMsTodo={handleSyncMsTodo}
              onOpenConnectModal={() => setMsConnectOpen(true)}
              onOpenBookmarkById={(bmId) => {
                setWorkspaceMode('gallery');
                setSelectedId(bmId);
              }}
            />
          </main>
        ) : workspaceMode === 'stickies' ? (
          <main className="flex-1 pb-20">
            <StickyNotesWorkspace
              stickies={stickies}
              onCreate={handleCreateSticky}
              onUpdate={handleUpdateSticky}
              onDelete={handleDeleteSticky}
              onPromoteToMd={handlePromoteStickyToMd}
              onSendToTodo={handleStickyToTodo}
            />
          </main>
        ) : workspaceMode === 'markdown' ? (
          <main className="flex-1">
            <MarkdownWorkspace
              notes={mdNotes}
              initialSelectedId={activeMdNoteId}
              onCreate={handleCreateMdNote}
              onUpdate={handleUpdateMdNote}
              onDelete={handleDeleteMdNote}
              onSendToTodo={handleMdNoteToTodo}
            />
          </main>
        ) : workspaceMode === 'calendar' ? (
          <main className="flex-1 pb-20">
            <CalendarWorkspace
              events={calendarEvents}
              todoTasks={todoState?.tasks || []}
              onCreateEvent={handleCreateEvent}
              onDeleteEvent={handleDeleteEvent}
              onToggleTodoTask={handleUpdateTodoTask}
            />
          </main>
        ) : (
        <main className="flex-1 px-4 sm:px-6 lg:px-8 pt-5 pb-24 max-w-[1680px] w-full mx-auto">
          {/* Virtual vs Real Classification Mode Switcher Bar */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white border border-black/[0.06] px-3.5 py-2.5 shadow-[0_1px_4px_rgba(17,18,20,0.03)]">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#F4F5F7] border border-black/[0.04]">
              <button
                type="button"
                onClick={() => setClassifyMode('virtual')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-all cursor-pointer ${
                  classifyMode === 'virtual'
                    ? 'bg-[#111214] text-white shadow-xs'
                    : 'text-[#5A606B] hover:text-[#111214]'
                }`}
              >
                <Sparkle size={14} weight={classifyMode === 'virtual' ? 'fill' : 'regular'} className={classifyMode === 'virtual' ? 'text-emerald-400' : 'text-emerald-600'} />
                <span>虚拟分类</span>
                <span
                  className={`text-[10.5px] px-1.5 py-0.5 rounded-full font-medium ${
                    classifyMode === 'virtual'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  仅前端 · 不改浏览器
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeSource === 'edge') setRealBrowser('edge');
                  else if (activeSource === 'chrome') setRealBrowser('chrome');
                  setClassifyMode('real');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-all cursor-pointer ${
                  classifyMode === 'real'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-[#5A606B] hover:text-[#111214]'
                }`}
              >
                <Browsers size={14} weight={classifyMode === 'real' ? 'fill' : 'regular'} />
                <span>真实分类</span>
                <span
                  className={`text-[10.5px] px-1.5 py-0.5 rounded-full font-medium ${
                    classifyMode === 'real'
                      ? 'bg-white/20 text-white'
                      : 'bg-blue-50 text-[#2563EB]'
                  }`}
                >
                  直改 Chrome / Edge 收藏夹
                </span>
              </button>
            </div>

            {classifyMode === 'virtual' ? (
              <div className="inline-flex items-center gap-1.5 text-[12px] text-emerald-800 bg-emerald-50/80 border border-emerald-200/70 rounded-xl px-3 py-1.5">
                <ShieldCheck size={15} weight="fill" className="text-emerald-600 shrink-0" />
                <span>
                  当前为<strong>虚拟分类模式</strong>：分组、标签与 AI 整理仅保存在 Web 前端，绝不修改浏览器原有收藏夹文件夹结构
                </span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 text-[12px] text-blue-900 bg-blue-50/85 border border-blue-200/80 rounded-xl px-3 py-1.5">
                <Browsers size={15} weight="fill" className="text-[#2563EB] shrink-0" />
                <span>
                  当前为<strong>真实分类模式</strong>：直接操作浏览器真实文件夹（新建 / 重命名 / 删除 / 拖拽移动），每次修改前自动备份可一键还原
                </span>
              </div>
            )}
          </div>

          {classifyMode === 'real' ? (
            <RealBrowserFoldersPanel
              initialBrowser={realBrowser}
              onBrowserChange={setRealBrowser}
              onChanged={() => loadData(true)}
              onOpenSync={openSyncHub}
              showToast={showToast}
            />
          ) : (
          <>
          {/* Gallery Sub-header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
            <div className="flex items-baseline gap-3 flex-wrap">
              <h1 className="text-[24px] sm:text-[26px] font-semibold tracking-[-0.025em] text-[#111214] leading-tight">
                {headingTitle}
              </h1>
              <span className="text-[13px] text-[#8E95A2] tabular-nums">
                {filteredBookmarks.length} 项
              </span>
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-[12px] text-[#2563EB] hover:text-[#1D4ED8] inline-flex items-center gap-1 cursor-pointer"
                >
                  <X size={12} />
                  清除筛选
                </button>
              )}
            </div>

            {/* Sort, Multi-Select & Density Controls */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setPreviewEpoch((n) => n + 1);
                  showToast('正在重新加载当前页面网页预览图…');
                }}
                title="重新加载所有卡片的网页预览截图"
                className="h-8.5 px-3 rounded-full text-[12.5px] font-medium border bg-white text-[#4B505A] border-black/[0.07] hover:bg-[#F3F4F6] hover:text-[#111214] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowsClockwise size={14} />
                <span>刷新预览图</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (selectionMode) clearSelection();
                  else setSelectionMode(true);
                }}
                className={`h-8.5 px-3 rounded-full text-[12.5px] font-medium border inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  selectionMode || selectedIds.size > 0
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-white text-[#4B505A] border-black/[0.07] hover:bg-[#F3F4F6]'
                }`}
              >
                <CheckSquare size={14} weight={selectionMode ? 'fill' : 'regular'} />
                <span>{selectionMode ? '退出批量' : '批量管理'}</span>
              </button>

              <div className="inline-flex items-center gap-1.5 h-8.5 px-3 rounded-full bg-white border border-black/[0.07] text-[12.5px] text-[#4B505A]">
                <SortAscending size={14} className="text-[#8E95A2]" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="bg-transparent focus:outline-none cursor-pointer text-[12.5px] text-[#2A2D34]"
                  aria-label="排序方式"
                >
                  <option value="newest">最新收藏</option>
                  <option value="latency">响应速度</option>
                  <option value="domain">站点域名</option>
                </select>
              </div>

              <div className="inline-flex items-center p-0.5 rounded-full bg-white border border-black/[0.07]">
                <button
                  type="button"
                  onClick={() => setCompact(false)}
                  title="画廊视图"
                  className={`h-7.5 px-2.5 rounded-full text-[12px] inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    !compact ? 'bg-[#111214] text-white' : 'text-[#5A606B] hover:text-[#111214]'
                  }`}
                >
                  <SquaresFour size={14} />
                  <span className="hidden sm:inline">画廊</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompact(true)}
                  title="紧凑瀑布流"
                  className={`h-7.5 px-2.5 rounded-full text-[12px] inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    compact ? 'bg-[#111214] text-white' : 'text-[#5A606B] hover:text-[#111214]'
                  }`}
                >
                  <Rows size={14} />
                  <span className="hidden sm:inline">紧凑</span>
                </button>
              </div>
            </div>
          </div>

          {/* Horizontal Tag Filter Strip */}
          {stats?.topTags?.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-4 mb-2">
              <span className="inline-flex items-center gap-1 text-[11.5px] text-[#8E95A2] pr-1.5 shrink-0">
                <Tag size={13} />
                标签
              </span>
              {stats.topTags.slice(0, 16).map((t) => {
                const isActive = activeTag === t.name;
                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => setActiveTag(isActive ? null : t.name)}
                    className={`px-3 py-1 rounded-full text-[12px] whitespace-nowrap transition-all cursor-pointer border ${
                      isActive
                        ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                        : 'bg-white text-[#4B505A] border-black/[0.06] hover:border-black/[0.14] hover:text-[#111214]'
                    }`}
                  >
                    {t.name}
                    <span
                      className={`ml-1.5 text-[10.5px] tabular-nums ${
                        isActive ? 'text-white/80' : 'text-[#9CA3AF]'
                      }`}
                    >
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Contextual Source-Platform Cleanup Banner */}
          {activeView === 'cleanup' && filteredBookmarks.length > 0 && (
            <div className="mb-6 rounded-2xl bg-amber-50/75 border border-amber-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[13px] text-amber-950">
                这里汇总了你标记需要在原平台（B站 / 小红书 / 抖音 / AI 对话）手动取消收藏或删除的 <strong>{filteredBookmarks.length}</strong> 条记录，可逐条打开确认后清理。
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    filteredBookmarks.slice(0, 5).forEach((b) => window.open(b.url, '_blank', 'noopener'));
                  }}
                  className="h-8.5 px-3.5 rounded-full bg-white border border-amber-300/80 text-amber-900 text-[12.5px] font-medium hover:bg-amber-100/50 inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>打开前 5 条原页核对</span>
                  <ArrowUpRight size={13} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleBulkMarkCleanup(false, filteredBookmarks.map((b) => b.id))
                  }
                  className="h-8.5 px-3.5 rounded-full bg-[#111214] text-white text-[12.5px] font-medium hover:bg-[#23252A] cursor-pointer"
                >
                  清空待清理标记
                </button>
              </div>
            </div>
          )}

          {/* Contextual Dead-Link Cleanup Banner */}
          {activeHealth === 'dead' && deadBookmarks.length > 0 && (
            <div className="mb-6 rounded-2xl bg-rose-50/70 border border-rose-200/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[13px] text-rose-900">
                当前检测到 <strong>{deadBookmarks.length}</strong> 条失效或超时书签，清理后将同步加入浏览器移除队列。
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activeTask?.status === 'running'}
                  onClick={() =>
                    handleStartHealthCheck({ ids: deadBookmarks.map((b) => b.id) })
                  }
                  className="h-8.5 px-3.5 rounded-full bg-white border border-rose-200 text-rose-800 text-[12.5px] font-medium hover:bg-rose-100/50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowsClockwise size={13} />
                  重新复测
                </button>
                <button
                  type="button"
                  onClick={handleBulkCleanDead}
                  className="h-8.5 px-3.5 rounded-full bg-rose-600 text-white text-[12.5px] font-medium hover:bg-rose-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash size={13} />
                  一键清理失效书签
                </button>
              </div>
            </div>
          )}

          {/* Masonry Content / Skeleton / Empty */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-white rounded-2xl border border-black/[0.05] overflow-hidden animate-pulse"
                >
                  <div
                    className={`bg-[#EFEFF2] ${
                      i % 3 === 0 ? 'h-[220px]' : i % 2 === 0 ? 'h-[160px]' : 'h-[190px]'
                    }`}
                  />
                  <div className="p-4 space-y-2.5">
                    <div className="h-4 bg-[#EFEFF2] rounded-md w-4/5" />
                    <div className="h-3 bg-[#F3F4F6] rounded-md w-full" />
                    <div className="h-3 bg-[#F3F4F6] rounded-md w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredBookmarks.length === 0 ? (
            <EmptyState
              hasFilters={hasFilters}
              onClearFilters={clearFilters}
              onOpenAdd={() => setAddOpen(true)}
              onOpenImport={() => setSyncOpen(true)}
            />
          ) : (
            <MasonryGrid
              key={`grid-${previewEpoch}`}
              bookmarks={filteredBookmarks}
              compact={compact}
              selectedIds={selectedIds}
              selectionMode={selectionMode || selectedIds.size > 0}
              onToggleSelect={handleToggleSelectCard}
              onSelect={(bm) => setSelectedId(bm.id)}
              onToggleFavorite={handleToggleFavorite}
              onQuickCheck={handleQuickCheck}
              onQuickAddTodo={(bm) => handleAddBookmarksToTodo([bm.id])}
              checkingId={checkingId}
            />
          )}
          </>
          )}
        </main>
        )}
      </div>

      {/* Drawers & Modals */}
      <DetailDrawer
        bookmark={selectedBookmark}
        categories={settings.categories || []}
        onClose={() => setSelectedId(null)}
        onUpdate={handleUpdateBookmark}
        onDelete={handleDeleteBookmark}
        onCheck={handleCheckById}
        onEnrich={handleEnrichById}
        onFollowup={handleFollowupBookmark}
        onAddTodo={(bm) => handleAddBookmarksToTodo([bm.id])}
        onAddExtractedTasks={handleAddExtractedTasks}
        onSaveToMdNote={handleSaveBookmarkToMd}
      />

      <BatchActionBar
        selectedCount={selectedIds.size}
        totalInView={filteredBookmarks.length}
        categories={settings.categories || []}
        onSelectAll={handleSelectAllInView}
        onClear={clearSelection}
        onBulkCategory={handleBulkCategory}
        onBulkAddTag={handleBulkAddTag}
        onBulkToTodo={async () => {
          await handleAddBookmarksToTodo([...selectedIds]);
          clearSelection();
        }}
        onBulkOrganize={() => {
          handleStartOrganize({ ids: [...selectedIds] });
          clearSelection();
        }}
        onBulkHealthCheck={() => {
          handleStartHealthCheck({ ids: [...selectedIds] });
          clearSelection();
        }}
        onBulkMarkCleanup={() => handleBulkMarkCleanup(true)}
        onBulkDelete={handleBulkDeleteSelected}
      />

      <MsTodoConnectModal
        open={msConnectOpen}
        msStatus={todoState?.msStatus}
        onClose={() => setMsConnectOpen(false)}
        onStartDeviceCode={api.startMsDeviceCode}
        onPollDeviceCode={handlePollMsDeviceCode}
        onConnectToken={handleConnectMsToken}
        onSyncNow={handleSyncMsTodo}
        onDisconnect={handleDisconnectMsTodo}
      />

      <AddBookmarkModal
        open={addOpen}
        categories={settings.categories || []}
        onClose={() => setAddOpen(false)}
        onAdd={handleAddBookmark}
      />

      <BrowserSyncModal
        open={syncOpen}
        initialTab={syncInitialTab}
        syncStatus={syncStatus}
        stats={stats}
        onClose={() => setSyncOpen(false)}
        onRefreshStatus={handleRefreshSyncStatus}
        onUpdateConfig={handleUpdateSyncConfig}
        onPull={handlePullSync}
        onPush={handlePushSync}
        onAlign={handleAlignBrowsers}
        onPullBilibiliPublic={handlePullBilibiliPublic}
        onImportChatFile={handleImportChatFile}
        onOpenManualImport={() => setImportOpen(true)}
      />

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImportFile={handleImportFile}
        onStartHealthCheck={handleStartHealthCheck}
        onStartOrganize={handleStartOrganize}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onTestAi={api.testAi}
        onResetDemo={handleResetDemo}
      />

      <BatchProgressBar
        task={visibleTask}
        onCancel={handleCancelTask}
        onDismiss={() => setDismissedTaskId(activeTask?.id)}
      />

      {/* Transient Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-full text-[13px] font-medium shadow-lg border backdrop-blur-md transition-all bg-[#111214] text-white border-white/10">
          {toast.message}
        </div>
      )}
    </div>
  );
}
