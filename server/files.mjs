// Backward-compatible barrel exporting modular file services
export {
  CATEGORY_MAP,
  SMART_TOPICS,
  getKnownWindowsPaths,
  browseLocalDirectories,
  classifyFile,
  inferSmartTopic,
  getAllWorkspacesWithPaths,
  resolveWorkspaceRoot,
  getAllowedRoots,
  isPathAllowed,
} from './services/files/taxonomy.mjs';

export {
  clearScanCache,
  scanWorkspace,
  smartClassifyDirectory,
  resetWorkspaceShelves,
  deepSearchFiles,
} from './services/files/scanner.mjs';

export {
  readTextPreview,
  writeTextFile,
  createNewTextFile,
  streamMediaFile,
  openInSystem,
  revealInExplorer,
  moveSingleItem,
  copyItemsToDir,
  moveItemsBatch,
  trashItemsToRecycleBin,
  createSubFolder,
  renameFileItem,
} from './services/files/operations.mjs';

export {
  pickNativeFolder,
  pickNativeExecutable,
  previewOrganizePlan,
  executeOrganizePlan,
  undoOrganizeBatch,
} from './services/files/organizer.mjs';
