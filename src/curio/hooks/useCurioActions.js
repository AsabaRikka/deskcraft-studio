import { useState } from 'react';
import { api } from '../api/client.js';

export function useCurioActions({
  data,
  filters,
  selection,
  showToast,
  setWorkspaceMode,
  setActiveMdNoteId,
  setSelectedId,
}) {
  const {
    bookmarks,
    setBookmarks,
    setSyncStatus,
    todoState,
    setTodoState,
    setStickies,
    setMdNotes,
    setCalendarEvents,
    setSettings,
    setActiveTask,
    setDismissedTaskId,
    loadData,
  } = data;

  const { filteredBookmarks, deadBookmarks, setActiveHealth, clearFilters } = filters;
  const { selectedIds, clearSelection } = selection;

  const [checkingId, setCheckingId] = useState(null);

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

  const handleStartHealthCheck = async (customPayload) => {
    try {
      let payload = customPayload;
      if (!payload || typeof payload === 'string') {
        const uncheckedInView = filteredBookmarks.filter(
          (b) => !b.healthStatus || b.healthStatus === 'unchecked'
        );
        const targetPool = uncheckedInView.length > 0 ? uncheckedInView : filteredBookmarks;
        payload = { ids: targetPool.slice(0, 50).map((b) => b.id) };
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
        const unsummarizedInView = filteredBookmarks.filter((b) => !b.summary || !b.coverImage);
        const targetPool = unsummarizedInView.length > 0 ? unsummarizedInView : filteredBookmarks;
        payload = { ids: targetPool.slice(0, 30).map((b) => b.id) };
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

  // Batch Operations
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

  const handleFollowupBookmark = async (id, payload) => {
    const res = await api.followupBookmark(id, payload);
    if (res.bookmark) {
      setBookmarks((prev) => prev.map((b) => (b.id === id ? res.bookmark : b)));
    }
    return res;
  };

  // Todo / Efficiency handlers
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
    showToast(
      `Microsoft To Do 同步完成（拉取 ${res.summary?.pulledTasks ?? 0} 条，推送 ${res.summary?.pushedTasks ?? 0} 条）`
    );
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

  return {
    checkingId,
    handleAddBookmark,
    handleUpdateBookmark,
    handleDeleteBookmark,
    handleToggleFavorite,
    handleQuickCheck,
    handleCheckById,
    handleEnrichById,
    handleStartHealthCheck,
    handleStartOrganize,
    handleCancelTask,
    handleBulkCleanDead,
    handleRefreshSyncStatus,
    handleUpdateSyncConfig,
    handlePullSync,
    handlePushSync,
    handleAlignBrowsers,
    handlePullBilibiliPublic,
    handleImportChatFile,
    handleBulkCategory,
    handleBulkAddTag,
    handleBulkMarkCleanup,
    handleBulkDeleteSelected,
    handleFollowupBookmark,
    handleAddBookmarksToTodo,
    handleAddExtractedTasks,
    handleCreateTodoList,
    handleDeleteTodoList,
    handleCreateTodoTask,
    handleUpdateTodoTask,
    handleDeleteTodoTask,
    handleSyncMsTodo,
    handlePollMsDeviceCode,
    handleConnectMsToken,
    handleDisconnectMsTodo,
    handleCreateSticky,
    handleUpdateSticky,
    handleDeleteSticky,
    handlePromoteStickyToMd,
    handleStickyToTodo,
    handleCreateMdNote,
    handleUpdateMdNote,
    handleDeleteMdNote,
    handleSaveBookmarkToMd,
    handleMdNoteToTodo,
    handleCreateEvent,
    handleDeleteEvent,
    handleImportFile,
    handleSaveSettings,
    handleResetDemo,
  };
}
