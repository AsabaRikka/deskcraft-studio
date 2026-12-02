import type {
  WorkspaceEntry,
  RemoteHostEntry,
  WorkspaceScanResult,
  OrganizePreviewPlan,
  SoftwareItem,
  OrganizeMove,
  ProcessScanResult,
  ProcessDetails,
  ProcessPriority,
  DeepSearchHit,
} from '../types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data as T;
}

export const api = {
  bootstrap() {
    return request<{
      workspaces: WorkspaceEntry[];
      remoteHosts: RemoteHostEntry[];
      knownPaths: { desktop: string; downloads: string; documents: string; pictures: string };
      recentHistoryCount: number;
    }>('/api/bootstrap');
  },

  listRemotes() {
    return request<{ remotes: RemoteHostEntry[] }>('/api/remotes');
  },

  testRemote(payload: { host: string; port?: number; token: string }) {
    return request<{ ok: boolean; info: { nodeName: string; hostname: string; allowWrite: boolean } }>(
      '/api/remotes/test',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  addRemote(payload: { name?: string; host: string; port?: number; token: string }) {
    return request<{ remote: RemoteHostEntry; info: { nodeName: string; hostname: string } }>(
      '/api/remotes',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  removeRemote(id: string) {
    return request<{ ok: boolean }>(`/api/remotes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  browseRemote(id: string, targetPath = '') {
    const qs = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
    return request<{
      currentPath: string;
      parentPath: string;
      presets: { name: string; path: string }[];
      folders: { name: string; path: string; isDrive?: boolean }[];
    }>(`/api/remotes/${encodeURIComponent(id)}/browse${qs}`);
  },

  killRemoteTerminal(id: string, sessionId: string) {
    return request<{ ok: boolean; killed: boolean }>(
      `/api/remotes/${encodeURIComponent(id)}/terminal/kill`,
      { method: 'POST', body: JSON.stringify({ sessionId }) }
    );
  },

  getRemoteClipboard(id: string) {
    return request<{
      enabled: boolean;
      snapshot: { kind: string; preview: string; text?: string; from?: string; updatedAt?: number } | null;
    }>(`/api/remotes/${encodeURIComponent(id)}/clipboard`);
  },

  pushRemoteClipboard(id: string, text: string) {
    return request<{ ok: boolean; applied?: boolean }>(
      `/api/remotes/${encodeURIComponent(id)}/clipboard`,
      { method: 'POST', body: JSON.stringify({ kind: 'text', text, from: 'DeskCraft Web' }) }
    );
  },

  deployRemoteTarget(payload: { target: string; mountDrive?: string }) {
    return request<{
      ok: boolean;
      mode: 'push-update' | 'ssh-install' | 'bootstrap-needed';
      message: string;
      oneLineCmd?: string;
      batPath?: string;
      version?: string;
      installDir?: string;
    }>('/api/remotes/deploy-target', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  mountRemoteSmb(id: string) {
    return request<{
      ok: boolean;
      message: string;
      mounted?: { localDrive: string; remoteLetter: string; label: string; freeGB: number; totalGB: number }[];
    }>(`/api/remotes/${encodeURIComponent(id)}/mount-smb`, {
      method: 'POST',
      body: '{}',
    });
  },

  pairRemoteSshMutual(id: string) {
    return request<{
      ok: boolean;
      message: string;
      peerAlias?: string;
      localAlias?: string;
    }>(`/api/remotes/${encodeURIComponent(id)}/ssh-mutual`, {
      method: 'POST',
      body: '{}',
    });
  },

  openRemoteSshTerminal(id: string) {
    return request<{
      ok: boolean;
      command: string;
      message: string;
    }>(`/api/remotes/${encodeURIComponent(id)}/ssh-open`, {
      method: 'POST',
      body: '{}',
    });
  },

  addWorkspace(payload: {
    folderPath: string;
    name?: string;
    accent?: string;
    icon?: string;
    remoteHostId?: string;
  }) {
    return request<{ workspace: WorkspaceEntry; existed?: boolean }>('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  removeWorkspace(id: string) {
    return request<{ ok: boolean }>(`/api/workspaces/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  scanWorkspace(id: string, subPath = '') {
    const qs = subPath ? `?subPath=${encodeURIComponent(subPath)}` : '';
    return request<WorkspaceScanResult>(`/api/workspaces/${encodeURIComponent(id)}/scan${qs}`);
  },

  smartClassify(workspaceId: string, subPath = '') {
    return request<{ usedAi: boolean; shelfCount: number; classifiedCount: number }>(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/smart-classify`,
      { method: 'POST', body: JSON.stringify({ subPath }) }
    );
  },

  resetShelves(workspaceId: string, shelfScopeKey: string) {
    return request<{ ok: boolean }>(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/reset-shelves`,
      { method: 'POST', body: JSON.stringify({ shelfScopeKey }) }
    );
  },

  createShelf(workspaceId: string, payload: { name: string; accent: string; scopeKey?: string }) {
    return request<{ shelf: { id: string; name: string; accent: string } }>(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/shelves`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  deleteShelf(workspaceId: string, shelfId: string, scopeKey?: string) {
    const qs = scopeKey ? `?scopeKey=${encodeURIComponent(scopeKey)}` : '';
    return request<{ ok: boolean }>(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/shelves/${encodeURIComponent(shelfId)}${qs}`,
      { method: 'DELETE' }
    );
  },

  assignFileShelf(workspaceId: string, fileName: string, shelfId: string, scopeKey?: string) {
    return request<{ ok: boolean }>(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/assign-shelf`,
      { method: 'POST', body: JSON.stringify({ fileName, shelfId, scopeKey }) }
    );
  },

  previewOrganize(workspaceId: string, strategy: string, subPath = '') {
    return request<OrganizePreviewPlan>(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/organize/preview`,
      { method: 'POST', body: JSON.stringify({ strategy, subPath }) }
    );
  },

  applyOrganize(workspaceId: string, moves: OrganizeMove[], label: string, subPath = '') {
    return request<{
      batch: { id: string; count: number } | null;
      movedCount: number;
      errors: { file: string; reason: string }[];
    }>(`/api/workspaces/${encodeURIComponent(workspaceId)}/organize/apply`, {
      method: 'POST',
      body: JSON.stringify({ moves, label, subPath }),
    });
  },

  undoOrganize(batchId: string) {
    return request<{ restoredCount: number; errors: { file: string; reason: string }[] }>(
      `/api/organize/undo/${encodeURIComponent(batchId)}`,
      { method: 'POST' }
    );
  },

  deepSearch(params: {
    q: string;
    scope?: string;
    category?: string;
    searchContent?: boolean;
  }) {
    const qs = new URLSearchParams({
      q: params.q,
      scope: params.scope || 'all',
      category: params.category || 'all',
      content: params.searchContent ? '1' : '0',
    });
    return request<{ query: string; scope: string; total: number; results: DeepSearchHit[] }>(
      `/api/files/deep-search?${qs.toString()}`
    );
  },

  getFileImageUrl(filePath: string, remoteHostId?: string) {
    const qs = new URLSearchParams({ path: filePath });
    if (remoteHostId) qs.set('remoteHostId', remoteHostId);
    return `/api/files/image?${qs.toString()}`;
  },

  getFileStreamUrl(filePath: string, remoteHostId?: string) {
    const qs = new URLSearchParams({ path: filePath });
    if (remoteHostId) qs.set('remoteHostId', remoteHostId);
    return `/api/files/stream?${qs.toString()}`;
  },

  getFileText(filePath: string, remoteHostId?: string) {
    const qs = new URLSearchParams({ path: filePath });
    if (remoteHostId) qs.set('remoteHostId', remoteHostId);
    return request<{ content: string; truncated: boolean; size: number; mtimeMs: number }>(
      `/api/files/text?${qs.toString()}`
    );
  },

  writeFileText(targetPath: string, content: string, remoteHostId?: string) {
    return request<{ ok: boolean; size: number; mtimeMs: number }>('/api/files/write', {
      method: 'POST',
      body: JSON.stringify({ targetPath, content, remoteHostId }),
    });
  },

  getOfficeDocument(filePath: string, remoteHostId?: string) {
    const qs = new URLSearchParams({ path: filePath });
    if (remoteHostId) qs.set('remoteHostId', remoteHostId);
    return request<
      | { kind: 'docx'; html: string; text: string }
      | { kind: 'sheet'; sheets: { name: string; rows: string[][]; truncated?: boolean }[] }
    >(`/api/files/office?${qs.toString()}`);
  },

  saveOfficeDocument(payload: {
    targetPath: string;
    remoteHostId?: string;
    kind: 'docx' | 'sheet';
    text?: string;
    sheets?: { name: string; rows: string[][] }[];
  }) {
    return request<{ ok: boolean; size: number; mtimeMs: number }>('/api/files/office/save', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  writeFileBinary(payload: {
    targetPath: string;
    remoteHostId?: string;
    base64: string;
    saveAsCopy?: boolean;
  }) {
    return request<{ ok: boolean; path?: string; size: number; mtimeMs: number }>('/api/files/write-binary', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createTextFile(parentDir: string, fileName: string, content = '', remoteHostId?: string) {
    return request<{ path: string; name: string; ext: string; size: number; mtimeMs: number }>(
      '/api/files/create',
      {
        method: 'POST',
        body: JSON.stringify({ parentDir, fileName, content, remoteHostId }),
      }
    );
  },

  openPath(targetPath: string) {
    return request<{ ok: boolean }>('/api/files/open', {
      method: 'POST',
      body: JSON.stringify({ targetPath }),
    });
  },

  revealPath(targetPath: string) {
    return request<{ ok: boolean }>('/api/files/reveal', {
      method: 'POST',
      body: JSON.stringify({ targetPath }),
    });
  },

  createFolder(parentDir: string, name: string) {
    return request<{ path: string; name: string }>('/api/files/mkdir', {
      method: 'POST',
      body: JSON.stringify({ parentDir, name }),
    });
  },

  copyFiles(fromPaths: string[], toDir: string) {
    return request<{ copiedCount: number; errors: { path: string; reason: string }[] }>(
      '/api/files/copy',
      { method: 'POST', body: JSON.stringify({ fromPaths, toDir }) }
    );
  },

  moveFilesBatch(fromPaths: string[], toDir: string) {
    return request<{
      batch: { id: string; label: string; count: number } | null;
      movedCount: number;
      errors: { path: string; reason: string }[];
    }>('/api/files/move-batch', {
      method: 'POST',
      body: JSON.stringify({ fromPaths, toDir }),
    });
  },

  trashFiles(paths: string[]) {
    return request<{ trashedCount: number; errors: { path: string; reason: string }[] }>(
      '/api/files/trash',
      { method: 'POST', body: JSON.stringify({ paths }) }
    );
  },

  renameItem(itemPath: string, newName: string, remoteHostId?: string) {
    return request<{ path: string; name: string }>('/api/files/rename', {
      method: 'POST',
      body: JSON.stringify({ itemPath, newName, remoteHostId }),
    });
  },

  moveItem(fromPath: string, toDir: string) {
    return request<{ batch: { id: string }; dest: string }>('/api/files/move', {
      method: 'POST',
      body: JSON.stringify({ fromPath, toDir }),
    });
  },

  pickFolder() {
    return request<{ path: string | null }>('/api/dialog/pick-folder', { method: 'POST' });
  },

  browseLocal(targetPath = '') {
    const qs = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
    return request<{
      currentPath: string;
      parentPath: string;
      folders: { name: string; path: string; isDrive?: boolean }[];
    }>(`/api/files/browse-local${qs}`);
  },

  pickExecutable() {
    return request<{ path: string | null }>('/api/dialog/pick-executable', { method: 'POST' });
  },

  listSoftware(refresh = false) {
    return request<{ apps: SoftwareItem[]; scannedAt: number }>(
      `/api/software${refresh ? '?refresh=1' : ''}`
    );
  },

  getSoftwareIconUrl(appId: string) {
    return `/api/software/${encodeURIComponent(appId)}/icon`;
  },

  launchSoftware(appId: string) {
    return request<{ ok: boolean }>(`/api/software/${encodeURIComponent(appId)}/launch`, {
      method: 'POST',
    });
  },

  uninstallSoftware(appId: string) {
    return request<{ launched: boolean }>(`/api/software/${encodeURIComponent(appId)}/uninstall`, {
      method: 'POST',
    });
  },

  updateSoftwareMeta(
    appId: string,
    patch: Partial<Pick<SoftwareItem, 'pinned' | 'category' | 'note' | 'tags'>>
  ) {
    return request<{ ok: boolean }>(`/api/software/${encodeURIComponent(appId)}/meta`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  addCustomSoftware(payload: { name?: string; exePath: string; category?: string; note?: string }) {
    return request<{ app: SoftwareItem }>('/api/software/custom', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  removeCustomSoftware(appId: string) {
    return request<{ ok: boolean }>(`/api/software/custom/${encodeURIComponent(appId)}`, {
      method: 'DELETE',
    });
  },

  listProcesses() {
    return request<ProcessScanResult>('/api/processes');
  },

  getProcessIconUrl(exePath: string) {
    return `/api/processes/icon?path=${encodeURIComponent(exePath)}`;
  },

  getProcessDetails(pid: number) {
    return request<ProcessDetails>(`/api/processes/${pid}/details`);
  },

  killProcess(pid: number, includeTree = false) {
    return request<{ killedPid: number; name: string }>(`/api/processes/${pid}/kill`, {
      method: 'POST',
      body: JSON.stringify({ includeTree }),
    });
  },

  killProcessGroup(name: string) {
    return request<{ killedImage: string }>('/api/processes/kill-group', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  setProcessPriority(pid: number, priority: ProcessPriority) {
    return request<{ pid: number; priority: string }>(`/api/processes/${pid}/priority`, {
      method: 'PATCH',
      body: JSON.stringify({ priority }),
    });
  },
};
