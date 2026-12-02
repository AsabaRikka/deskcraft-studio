export type FileCategory =
  | 'documents'
  | 'images'
  | 'media'
  | 'archives'
  | 'code'
  | 'shortcuts'
  | 'folders'
  | 'others';

export type SmartTopic =
  | 'scripts_docs'
  | 'video_assets'
  | 'design_ae'
  | 'code_dev'
  | 'packages_archive'
  | 'shortcuts_tools'
  | 'general';

export interface RemoteHostEntry {
  id: string;
  name: string;
  host: string;
  port: number;
  addedAt?: number;
}

export interface WorkspaceEntry {
  id: string;
  name: string;
  path: string;
  accent: string;
  icon: string;
  isSystem?: boolean;
  isRemote?: boolean;
  remoteHostId?: string;
  remoteHostName?: string;
  exists?: boolean;
  addedAt?: number;
}

export interface CustomShelf {
  id: string;
  name: string;
  accent: string;
}

export interface FileItem {
  id: string;
  name: string;
  path: string;
  relativePath?: string;
  ext: string;
  isDirectory: boolean;
  category: FileCategory;
  smartTopic: SmartTopic;
  summaryHint?: string;
  shelfId: string;
  size: number;
  childCount: number;
  mtimeMs: number;
  birthtimeMs: number;
  isStale: boolean;
  canPreviewImage: boolean;
  canPreviewText: boolean;
  canPreviewVideo?: boolean;
  canPreviewAudio?: boolean;
  canPreviewPdf?: boolean;
  remoteHostId?: string;
  remoteHostName?: string;
}

export interface DeepSearchHit extends FileItem {
  workspaceId: string;
  workspaceName: string;
  workspaceAccent: string;
  relativePath: string;
  parentSubPath: string;
  matchSnippet?: string;
}

export interface BreadcrumbSegment {
  label: string;
  subPath: string;
}

export interface OrganizeMove {
  from: string;
  to: string;
  name?: string;
  size?: number;
  ext?: string;
  category?: FileCategory;
}

export interface OrganizeHistoryBatch {
  id: string;
  workspacePath: string;
  label: string;
  createdAt: number;
  count: number;
  createdDirs: string[];
  moves: OrganizeMove[];
}

export interface WorkspaceScanResult {
  workspaceId: string;
  shelfScopeKey: string;
  isRemote?: boolean;
  remoteHostId?: string;
  remoteHostName?: string;
  rootPath: string;
  path: string;
  subPath: string;
  breadcrumbs: BreadcrumbSegment[];
  scannedAt: number;
  items: FileItem[];
  customShelves: CustomShelf[];
  stats: {
    totalItems: number;
    totalFiles: number;
    totalFolders: number;
    totalSize: number;
    staleCount: number;
    installerCount: number;
    cleanlinessScore: number;
    categoryBreakdown: Record<string, { count: number; size: number }>;
    topicBreakdown?: Record<string, { count: number; size: number }>;
  };
  history: OrganizeHistoryBatch[];
}

export interface OrganizePreviewGroup {
  targetFolder: string;
  destDir: string;
  reason: string;
  files: {
    name: string;
    from: string;
    to: string;
    size: number;
    ext: string;
    category: FileCategory;
  }[];
}

export interface OrganizePreviewPlan {
  strategy: string;
  workspacePath: string;
  totalMoves: number;
  totalBytes: number;
  groups: OrganizePreviewGroup[];
}

export type SoftwareCategory =
  | 'all'
  | 'pinned'
  | 'dev'
  | 'design'
  | 'productivity'
  | 'network'
  | 'media'
  | 'system'
  | 'other';

export interface SoftwareItem {
  id: string;
  name: string;
  version: string;
  publisher: string;
  installLocation: string;
  exePath: string;
  shortcutPath: string;
  iconSource: string;
  uninstallString: string;
  sizeBytes: number;
  installDate: string;
  defaultCategory: Exclude<SoftwareCategory, 'all' | 'pinned'>;
  category: Exclude<SoftwareCategory, 'all' | 'pinned'>;
  isCustom: boolean;
  canLaunch: boolean;
  pinned: boolean;
  note: string;
  tags: string[];
  launchCount: number;
  lastLaunchedAt: number | null;
  hasIcon: boolean;
}

export type FileViewMode = 'shelves' | 'grid' | 'treemap';
export type GridLayoutMode = 'large' | 'medium' | 'compact' | 'list';
export type SortMode = 'name' | 'size' | 'mtime' | 'category';

export interface FileClipboardState {
  mode: 'copy' | 'cut';
  items: { id: string; name: string; path: string; isDirectory: boolean }[];
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone?: 'info' | 'success' | 'error';
  undoBatchId?: string;
}

export type ProcessPriority = 'Idle' | 'BelowNormal' | 'Normal' | 'AboveNormal' | 'High';

export interface ProcessItem {
  pid: number;
  name: string;
  displayName: string;
  title: string;
  hasWindow: boolean;
  memoryBytes: number;
  privateBytes: number;
  memoryPercent: number;
  cpuSeconds: number;
  threads: number;
  handles: number;
  exePath: string;
  hasIcon: boolean;
  priority: string;
  startTimeMs: number;
  isProtected: boolean;
  isSystemBg: boolean;
  isSelf: boolean;
}

export interface SystemTelemetry {
  cpuPercent: number;
  cpuCores: number;
  cpuModel: string;
  totalMemoryBytes: number;
  usedMemoryBytes: number;
  freeMemoryBytes: number;
  memoryPercent: number;
  uptimeSeconds: number;
  processCount: number;
  windowAppCount: number;
}

export interface ProcessScanResult {
  scannedAt: number;
  system: SystemTelemetry;
  processes: ProcessItem[];
}

export interface ProcessDetails {
  pid: number;
  parentPid: number;
  commandLine: string;
  executablePath: string;
}

