import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api/client.js';
import { Sidebar } from './components/layout/Sidebar.jsx';
import { TopBar } from './components/layout/TopBar.jsx';
import { BatchProgressBar } from './components/layout/BatchProgressBar.jsx';
import { BatchActionBar } from './components/layout/BatchActionBar.jsx';
import { DetailDrawer } from './components/gallery/DetailDrawer.jsx';
import { GalleryMainView } from './components/gallery/GalleryMainView.jsx';
import { TodoWorkspace } from './components/efficiency/TodoWorkspace.jsx';
import { StickyNotesWorkspace } from './components/efficiency/StickyNotesWorkspace.jsx';
import { MarkdownWorkspace } from './components/efficiency/MarkdownWorkspace.jsx';
import { CalendarWorkspace } from './components/efficiency/CalendarWorkspace.jsx';
import { AddBookmarkModal } from './components/modals/AddBookmarkModal.jsx';
import { ImportModal } from './components/modals/ImportModal.jsx';
import { SettingsModal } from './components/modals/SettingsModal.jsx';
import { BrowserSyncModal } from './components/modals/BrowserSyncModal.jsx';
import { MsTodoConnectModal } from './components/modals/MsTodoConnectModal.jsx';
import { useCurioData } from './hooks/useCurioData.js';
import { useCurioFilters } from './hooks/useCurioFilters.js';
import { useCurioActions } from './hooks/useCurioActions.js';

export default function App({ sectionMode, onSwitchSuite } = {}) {
  const [activeMdNoteId, setActiveMdNoteId] = useState(null);
  const [lastWorkspaceTool, setLastWorkspaceTool] = useState('todo');
  const [workspaceMode, setWorkspaceModeState] = useState(() =>
    sectionMode === 'workspace' ? 'todo' : 'gallery'
  );
  const [previewEpoch, setPreviewEpoch] = useState(0);

  // Multi-select batch management
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  // Overlays & toast
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncInitialTab, setSyncInitialTab] = useState('browsers');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [msConnectOpen, setMsConnectOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, tone = 'neutral') => {
    setToast({ id: Date.now(), message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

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

  const data = useCurioData(showToast);
  const filters = useCurioFilters(data.bookmarks);

  const handleToggleSelectCard = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllInView = () => {
    setSelectedIds(new Set(filters.filteredBookmarks.slice(0, 200).map((b) => b.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setSelectionMode(false);
  };

  const actions = useCurioActions({
    data,
    filters,
    selection: { selectedIds, clearSelection },
    showToast,
    setWorkspaceMode,
    setActiveMdNoteId,
    setSelectedId,
  });

  const openSyncHub = (tab = 'browsers') => {
    setSyncInitialTab(tab);
    setSyncOpen(true);
  };

  const selectedBookmark = useMemo(
    () => data.bookmarks.find((b) => b.id === selectedId) || null,
    [data.bookmarks, selectedId]
  );

  const visibleTask = data.activeTask && data.activeTask.id !== data.dismissedTaskId ? data.activeTask : null;
  const anyBridgeOnline = Boolean(data.syncStatus?.browsers?.some((b) => b.bridgeOnline));
  const anyLocalConnected = Boolean(
    data.syncStatus?.syncConfig?.connections?.chrome?.enabled ||
      data.syncStatus?.syncConfig?.connections?.edge?.enabled
  );
  const pendingSyncCount = data.syncStatus?.pendingOps?.length || 0;
  const openTodoCount = useMemo(
    () => (data.todoState?.tasks || []).filter((t) => t.status !== 'completed').length,
    [data.todoState]
  );

  return (
    <div className="min-h-dvh flex bg-[#FAFAFA] text-[#111214]">
      <Sidebar
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        workspaceMode={workspaceMode}
        onSelectWorkspace={setWorkspaceMode}
        openTodoCount={openTodoCount}
        stickiesCount={data.stickies.length}
        mdNotesCount={data.mdNotes.length}
        eventsCount={data.calendarEvents.length}
        msTodoConnected={Boolean(data.todoState?.msStatus?.connected)}
        stats={data.stats}
        categories={data.settings.categories || []}
        activeView={filters.activeView}
        onSelectView={filters.setActiveView}
        activeSource={filters.activeSource}
        onSelectSource={filters.setActiveSource}
        activePlatform={filters.activePlatform}
        onSelectPlatform={filters.setActivePlatform}
        activeCategory={filters.activeCategory}
        onSelectCategory={filters.setActiveCategory}
        activeHealth={filters.activeHealth}
        onSelectHealth={filters.setActiveHealth}
        aiEnabled={Boolean(data.settings.aiEnabled && data.settings.apiKey)}
        syncStatus={data.syncStatus}
        classifyMode={filters.classifyMode}
        onSelectClassifyMode={filters.setClassifyMode}
        onOpenRealBrowser={(targetBrowser) => {
          if (targetBrowser === 'chrome' || targetBrowser === 'edge') {
            filters.setRealBrowser(targetBrowser);
          }
          filters.setClassifyMode('real');
        }}
        onOpenSync={openSyncHub}
        onOpenSettings={() => setSettingsOpen(true)}
        onSwitchSuite={handleSuiteSwitch}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          workspaceMode={workspaceMode}
          search={filters.search}
          onSearchChange={(val) => {
            if (workspaceMode !== 'gallery') setWorkspaceMode('gallery');
            if (filters.classifyMode === 'real' && val.trim()) filters.setClassifyMode('virtual');
            filters.setSearch(val);
          }}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenAdd={() => setAddOpen(true)}
          onOpenSync={() => openSyncHub('browsers')}
          onStartHealthCheck={() => actions.handleStartHealthCheck()}
          onStartOrganize={() => actions.handleStartOrganize()}
          isBatchRunning={data.activeTask?.status === 'running'}
          pendingSyncCount={pendingSyncCount}
          anyBridgeOnline={anyBridgeOnline}
          anyLocalConnected={anyLocalConnected}
          filteredCount={filters.filteredBookmarks.length}
        />

        {workspaceMode === 'todo' ? (
          <main className="flex-1 pb-20">
            <TodoWorkspace
              todoState={data.todoState}
              onCreateList={actions.handleCreateTodoList}
              onDeleteList={actions.handleDeleteTodoList}
              onCreateTask={actions.handleCreateTodoTask}
              onUpdateTask={actions.handleUpdateTodoTask}
              onDeleteTask={actions.handleDeleteTodoTask}
              onSyncMsTodo={actions.handleSyncMsTodo}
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
              stickies={data.stickies}
              onCreate={actions.handleCreateSticky}
              onUpdate={actions.handleUpdateSticky}
              onDelete={actions.handleDeleteSticky}
              onPromoteToMd={actions.handlePromoteStickyToMd}
              onSendToTodo={actions.handleStickyToTodo}
            />
          </main>
        ) : workspaceMode === 'markdown' ? (
          <main className="flex-1">
            <MarkdownWorkspace
              notes={data.mdNotes}
              initialSelectedId={activeMdNoteId}
              onCreate={actions.handleCreateMdNote}
              onUpdate={actions.handleUpdateMdNote}
              onDelete={actions.handleDeleteMdNote}
              onSendToTodo={actions.handleMdNoteToTodo}
            />
          </main>
        ) : workspaceMode === 'calendar' ? (
          <main className="flex-1 pb-20">
            <CalendarWorkspace
              events={data.calendarEvents}
              todoTasks={data.todoState?.tasks || []}
              onCreateEvent={actions.handleCreateEvent}
              onDeleteEvent={actions.handleDeleteEvent}
              onToggleTodoTask={actions.handleUpdateTodoTask}
            />
          </main>
        ) : (
          <GalleryMainView
            filters={filters}
            stats={data.stats}
            loading={data.loading}
            activeTask={data.activeTask}
            previewEpoch={previewEpoch}
            onBumpPreviewEpoch={() => {
              setPreviewEpoch((n) => n + 1);
              showToast('正在重新加载当前页面网页预览图…');
            }}
            selectionMode={selectionMode}
            selectedIds={selectedIds}
            onToggleSelectionMode={() => {
              if (selectionMode) clearSelection();
              else setSelectionMode(true);
            }}
            onToggleSelectCard={handleToggleSelectCard}
            onSelectBookmark={(bm) => setSelectedId(bm.id)}
            onToggleFavorite={actions.handleToggleFavorite}
            onQuickCheck={actions.handleQuickCheck}
            onQuickAddTodo={(bm) => actions.handleAddBookmarksToTodo([bm.id])}
            checkingId={actions.checkingId}
            onOpenAdd={() => setAddOpen(true)}
            onOpenSync={openSyncHub}
            onReloadData={() => data.loadData(true)}
            onStartHealthCheck={actions.handleStartHealthCheck}
            onBulkCleanDead={actions.handleBulkCleanDead}
            onBulkMarkCleanup={actions.handleBulkMarkCleanup}
            showToast={showToast}
          />
        )}
      </div>

      {/* Drawers & Modals */}
      <DetailDrawer
        bookmark={selectedBookmark}
        categories={data.settings.categories || []}
        onClose={() => setSelectedId(null)}
        onUpdate={actions.handleUpdateBookmark}
        onDelete={actions.handleDeleteBookmark}
        onCheck={actions.handleCheckById}
        onEnrich={actions.handleEnrichById}
        onFollowup={actions.handleFollowupBookmark}
        onAddTodo={(bm) => actions.handleAddBookmarksToTodo([bm.id])}
        onAddExtractedTasks={actions.handleAddExtractedTasks}
        onSaveToMdNote={actions.handleSaveBookmarkToMd}
      />

      <BatchActionBar
        selectedCount={selectedIds.size}
        totalInView={filters.filteredBookmarks.length}
        categories={data.settings.categories || []}
        onSelectAll={handleSelectAllInView}
        onClear={clearSelection}
        onBulkCategory={actions.handleBulkCategory}
        onBulkAddTag={actions.handleBulkAddTag}
        onBulkToTodo={async () => {
          await actions.handleAddBookmarksToTodo([...selectedIds]);
          clearSelection();
        }}
        onBulkOrganize={() => {
          actions.handleStartOrganize({ ids: [...selectedIds] });
          clearSelection();
        }}
        onBulkHealthCheck={() => {
          actions.handleStartHealthCheck({ ids: [...selectedIds] });
          clearSelection();
        }}
        onBulkMarkCleanup={() => actions.handleBulkMarkCleanup(true)}
        onBulkDelete={actions.handleBulkDeleteSelected}
      />

      <MsTodoConnectModal
        open={msConnectOpen}
        msStatus={data.todoState?.msStatus}
        onClose={() => setMsConnectOpen(false)}
        onStartDeviceCode={api.startMsDeviceCode}
        onPollDeviceCode={actions.handlePollMsDeviceCode}
        onConnectToken={actions.handleConnectMsToken}
        onSyncNow={actions.handleSyncMsTodo}
        onDisconnect={actions.handleDisconnectMsTodo}
      />

      <AddBookmarkModal
        open={addOpen}
        categories={data.settings.categories || []}
        onClose={() => setAddOpen(false)}
        onAdd={actions.handleAddBookmark}
      />

      <BrowserSyncModal
        open={syncOpen}
        initialTab={syncInitialTab}
        syncStatus={data.syncStatus}
        stats={data.stats}
        onClose={() => setSyncOpen(false)}
        onRefreshStatus={actions.handleRefreshSyncStatus}
        onUpdateConfig={actions.handleUpdateSyncConfig}
        onPull={actions.handlePullSync}
        onPush={actions.handlePushSync}
        onAlign={actions.handleAlignBrowsers}
        onPullBilibiliPublic={actions.handlePullBilibiliPublic}
        onImportChatFile={actions.handleImportChatFile}
        onOpenManualImport={() => setImportOpen(true)}
      />

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImportFile={actions.handleImportFile}
        onStartHealthCheck={actions.handleStartHealthCheck}
        onStartOrganize={actions.handleStartOrganize}
      />

      <SettingsModal
        open={settingsOpen}
        settings={data.settings}
        onClose={() => setSettingsOpen(false)}
        onSave={actions.handleSaveSettings}
        onTestAi={api.testAi}
        onResetDemo={actions.handleResetDemo}
      />

      <BatchProgressBar
        task={visibleTask}
        onCancel={actions.handleCancelTask}
        onDismiss={() => data.setDismissedTaskId(data.activeTask?.id)}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-full text-[13px] font-medium shadow-lg border backdrop-blur-md transition-all bg-[#111214] text-white border-white/10">
          {toast.message}
        </div>
      )}
    </div>
  );
}
