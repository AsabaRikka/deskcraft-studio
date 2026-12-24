import { store } from './store.js';
import { todoManager } from './todo.js';
import { workspaceStore } from './workspaceStore.js';
import { browserSync } from './browserSync.js';
import { registerBookmarkRoutes } from './routes/bookmarks.js';
import { registerEfficiencyRoutes } from './routes/efficiency.js';
import { registerConnectorAndTaskRoutes } from './routes/connectorsAndTasks.js';
import { registerBrowserSyncRoutes } from './routes/browserSync.js';
import { registerPreviewRoutes } from './routes/previews.js';

export async function initCurioServices() {
  await store.init();
  await todoManager.init();
  await workspaceStore.init();
  await browserSync.initAutoSync();
}

export function registerCurioRoutes(app) {
  registerBookmarkRoutes(app);
  registerEfficiencyRoutes(app);
  registerConnectorAndTaskRoutes(app);
  registerBrowserSyncRoutes(app);
  registerPreviewRoutes(app);
}
