async function request(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? options.headers || {}
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `请求失败 (${res.status})`);
    err.code = data.code;
    throw err;
  }
  return data;
}

export const api = {
  getBookmarks: () => request('/api/bookmarks'),

  createBookmark: (payload) =>
    request('/api/bookmarks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateBookmark: (id, patch) =>
    request(`/api/bookmarks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteBookmark: (id) =>
    request(`/api/bookmarks/${id}`, {
      method: 'DELETE',
    }),

  bulkDeleteBookmarks: (ids) =>
    request('/api/bookmarks/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  bulkUpdateBookmarks: (payload) =>
    request('/api/bookmarks/bulk-update', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  followupBookmark: (id, payload) =>
    request(`/api/bookmarks/${id}/followup`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Microsoft To Do & Plans APIs
  getTodoState: () => request('/api/todo'),

  createTodoList: (title) =>
    request('/api/todo/lists', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),

  deleteTodoList: (id) =>
    request(`/api/todo/lists/${id}`, {
      method: 'DELETE',
    }),

  createTodoTask: (payload) =>
    request('/api/todo/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTodoTask: (id, patch) =>
    request(`/api/todo/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteTodoTask: (id) =>
    request(`/api/todo/tasks/${id}`, {
      method: 'DELETE',
    }),

  createTodoFromBookmarks: (payload) =>
    request('/api/todo/from-bookmarks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  startMsDeviceCode: (payload) =>
    request('/api/todo/ms/device-code', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  pollMsDeviceCode: () =>
    request('/api/todo/ms/poll', {
      method: 'POST',
    }),

  connectMsToken: (token) =>
    request('/api/todo/ms/connect-token', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  syncMsTodo: () =>
    request('/api/todo/ms/sync', {
      method: 'POST',
    }),

  disconnectMsTodo: () =>
    request('/api/todo/ms/disconnect', {
      method: 'POST',
    }),

  // Sticky Notes
  getStickies: () => request('/api/stickies'),

  createSticky: (payload) =>
    request('/api/stickies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSticky: (id, patch) =>
    request(`/api/stickies/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteSticky: (id) =>
    request(`/api/stickies/${id}`, {
      method: 'DELETE',
    }),

  // Markdown Notes
  getMdNotes: () => request('/api/mdnotes'),

  createMdNote: (payload) =>
    request('/api/mdnotes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createMdNoteFromBookmark: (bookmarkId) =>
    request(`/api/mdnotes/from-bookmark/${bookmarkId}`, {
      method: 'POST',
    }),

  updateMdNote: (id, patch) =>
    request(`/api/mdnotes/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteMdNote: (id) =>
    request(`/api/mdnotes/${id}`, {
      method: 'DELETE',
    }),

  // Calendar Events
  getEvents: () => request('/api/events'),

  createEvent: (payload) =>
    request('/api/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateEvent: (id, patch) =>
    request(`/api/events/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteEvent: (id) =>
    request(`/api/events/${id}`, {
      method: 'DELETE',
    }),

  checkBookmark: (id) =>
    request(`/api/bookmarks/${id}/check`, {
      method: 'POST',
    }),

  enrichBookmark: (id) =>
    request(`/api/bookmarks/${id}/enrich`, {
      method: 'POST',
    }),

  // Chrome & Edge Sync APIs
  getSyncStatus: () => request('/api/sync/status'),

  updateSyncConfig: (patch) =>
    request('/api/sync/config', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  pullBrowserSync: (payload = { browser: 'all' }) =>
    request('/api/sync/pull', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  pushBrowserSync: (payload) =>
    request('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  alignBrowsers: (payload) =>
    request('/api/sync/align', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  clearSyncOps: (browser) =>
    request('/api/sync/ops/clear', {
      method: 'POST',
      body: JSON.stringify({ browser }),
    }),

  // Real Browser Folder Management APIs (Direct Chrome / Edge folder operations)
  getBrowserFolderTree: (browser) =>
    request(`/api/browser-folders/${encodeURIComponent(browser)}/tree`),

  createBrowserFolder: (browser, payload) =>
    request(`/api/browser-folders/${encodeURIComponent(browser)}/create`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  renameBrowserFolder: (browser, payload) =>
    request(`/api/browser-folders/${encodeURIComponent(browser)}/rename`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteBrowserFolder: (browser, payload) =>
    request(`/api/browser-folders/${encodeURIComponent(browser)}/delete`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  moveBrowserBookmarks: (browser, payload) =>
    request(`/api/browser-folders/${encodeURIComponent(browser)}/move`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  applyVirtualToBrowser: (browser, payload) =>
    request(`/api/browser-folders/${encodeURIComponent(browser)}/apply-virtual`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  smartReorgBrowser: (browser, payload) =>
    request(`/api/browser-folders/${encodeURIComponent(browser)}/smart-reorg`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  cleanBrowserTitles: (browser, payload) =>
    request(`/api/browser-folders/${encodeURIComponent(browser)}/clean-titles`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  unifyBrowsers: (payload) =>
    request('/api/browser-folders/unify', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  getPreviewPrecacheStatus: () => request('/api/curio/preview/precache/status'),

  startPreviewPrecache: (payload) =>
    request('/api/curio/preview/precache', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),

  cancelPreviewPrecache: () =>
    request('/api/curio/preview/precache/cancel', {
      method: 'POST',
    }),

  restoreBrowserBackup: (browser, payload) =>
    request(`/api/browser-folders/${encodeURIComponent(browser)}/restore`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Multi-Platform Connectors (Bilibili / Xiaohongshu / Douyin / Gemini / ChatGPT / MuseAI / Doubao)
  ingestPlatform: (payload) =>
    request('/api/connectors/ingest', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  importChatExport: (file, platform = 'auto') => {
    const form = new FormData();
    form.append('file', file);
    form.append('platform', platform);
    return request('/api/connectors/import-chats', {
      method: 'POST',
      body: form,
    });
  },

  pullBilibiliPublic: (input) =>
    request('/api/connectors/bilibili-public', {
      method: 'POST',
      body: JSON.stringify({ input }),
    }),

  importFile: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/api/bookmarks/import', {
      method: 'POST',
      body: form,
    });
  },

  importHtmlText: (html) =>
    request('/api/bookmarks/import', {
      method: 'POST',
      body: JSON.stringify({ html }),
    }),

  resetDemo: () =>
    request('/api/bookmarks/reset-demo', {
      method: 'POST',
    }),

  getActiveTask: () => request('/api/tasks/active'),

  startHealthCheck: (payload = { scope: 'all' }) =>
    request('/api/tasks/health-check', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  startOrganize: (payload = { scope: 'unsummarized' }) =>
    request('/api/tasks/organize', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  cancelTask: (id) =>
    request(`/api/tasks/${id}/cancel`, {
      method: 'POST',
    }),

  getSettings: () => request('/api/settings'),

  saveSettings: (settings) =>
    request('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  testAi: (settings) =>
    request('/api/settings/test-ai', {
      method: 'POST',
      body: JSON.stringify(settings),
    }),
};
