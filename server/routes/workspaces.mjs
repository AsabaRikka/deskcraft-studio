import path from 'node:path';
import { existsSync } from 'node:fs';
import { loadState, saveState, makeId } from '../store.mjs';
import {
  getKnownWindowsPaths,
  resolveWorkspaceRoot,
  scanWorkspace,
  smartClassifyDirectory,
  resetWorkspaceShelves,
  previewOrganizePlan,
  executeOrganizePlan,
  undoOrganizeBatch,
} from '../files.mjs';
import {
  getRemoteHostById,
  scanRemoteWorkspace,
  smartClassifyRemoteWorkspace,
} from '../remote.mjs';

export function registerWorkspaceRoutes(app) {
  app.get('/api/bootstrap', async (_req, res) => {
    try {
      const known = await getKnownWindowsPaths();
      const state = await loadState();
      const remoteMap = new Map((state.remoteHosts || []).map((r) => [r.id, r]));

      const workspaces = [
        {
          id: 'desktop',
          name: '我的桌面',
          path: known.desktop,
          accent: '#2563EB',
          icon: 'desktop',
          isSystem: true,
          isRemote: false,
          exists: existsSync(known.desktop),
        },
        ...state.folders.map((f) => {
          const remote = f.remoteHostId ? remoteMap.get(f.remoteHostId) : null;
          return {
            ...f,
            isSystem: false,
            isRemote: Boolean(f.remoteHostId),
            remoteHostName: remote?.name || f.remoteHostName || '',
            exists: f.remoteHostId ? true : existsSync(f.path),
          };
        }),
      ];

      res.json({
        workspaces,
        remoteHosts: (state.remoteHosts || []).map((r) => ({
          id: r.id,
          name: r.name,
          host: r.host,
          port: r.port,
          addedAt: r.addedAt,
        })),
        knownPaths: known,
        recentHistoryCount: state.history.length,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/workspaces', async (req, res) => {
    try {
      const { folderPath, name, accent = '#0D9488', icon = 'folder', remoteHostId } = req.body || {};
      const state = await loadState();

      if (remoteHostId) {
        const remote = await getRemoteHostById(remoteHostId);
        if (!remote) return res.status(404).json({ error: '所选远程电脑节点不存在' });
        if (!folderPath || !String(folderPath).trim()) {
          return res.status(400).json({ error: '请选择远程电脑上的文件夹路径' });
        }
        const cleanPath = String(folderPath).trim();
        const duplicate = state.folders.find(
          (f) => f.remoteHostId === remoteHostId && f.path.toLowerCase() === cleanPath.toLowerCase()
        );
        if (duplicate) return res.json({ workspace: duplicate, existed: true });

        const folder = {
          id: makeId('ws'),
          name: (name || cleanPath.split(/[\\/]/).filter(Boolean).pop() || cleanPath).trim(),
          path: cleanPath,
          accent,
          icon: 'remote',
          isRemote: true,
          remoteHostId: remote.id,
          remoteHostName: remote.name,
          addedAt: Date.now(),
        };
        state.folders.push(folder);
        await saveState(state);
        return res.json({ workspace: folder });
      }

      if (!folderPath || !existsSync(folderPath)) {
        return res.status(400).json({ error: '文件夹路径不存在，请检查路径' });
      }
      const resolved = path.resolve(folderPath);
      const known = await getKnownWindowsPaths();
      if (resolved.toLowerCase() === path.resolve(known.desktop).toLowerCase()) {
        return res.status(400).json({ error: '桌面已在默认工作区中' });
      }

      const duplicate = state.folders.find(
        (f) => !f.remoteHostId && path.resolve(f.path).toLowerCase() === resolved.toLowerCase()
      );
      if (duplicate) return res.json({ workspace: duplicate, existed: true });

      const folder = {
        id: makeId('ws'),
        name: (name || path.basename(resolved) || resolved).trim(),
        path: resolved,
        accent,
        icon,
        isRemote: false,
        addedAt: Date.now(),
      };
      state.folders.push(folder);
      await saveState(state);
      res.json({ workspace: folder });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/workspaces/:id', async (req, res) => {
    try {
      const state = await loadState();
      state.folders = state.folders.filter((f) => f.id !== req.params.id);
      delete state.customShelves[req.params.id];
      await saveState(state);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/workspaces/:id/scan', async (req, res) => {
    try {
      const subPath = String(req.query.subPath || '');
      const state = await loadState();
      const ws = state.folders.find((f) => f.id === req.params.id);
      if (ws?.remoteHostId) {
        const remote = await getRemoteHostById(ws.remoteHostId);
        if (!remote) return res.status(404).json({ error: '关联的远程主机配置已移除' });
        const data = await scanRemoteWorkspace(ws, remote, subPath);
        return res.json(data);
      }

      const targetPath = await resolveWorkspaceRoot(req.params.id);
      if (!targetPath) return res.status(404).json({ error: '工作区不存在' });
      const data = await scanWorkspace(req.params.id, targetPath, subPath);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/workspaces/:id/smart-classify', async (req, res) => {
    try {
      const { subPath = '' } = req.body || {};
      const state = await loadState();
      const ws = state.folders.find((f) => f.id === req.params.id);
      if (ws?.remoteHostId) {
        const remote = await getRemoteHostById(ws.remoteHostId);
        if (!remote) return res.status(404).json({ error: '关联的远程主机不存在' });
        const result = await smartClassifyRemoteWorkspace(ws, remote, subPath);
        return res.json(result);
      }

      const targetPath = await resolveWorkspaceRoot(req.params.id);
      if (!targetPath) return res.status(404).json({ error: '工作区不存在' });
      const result = await smartClassifyDirectory(req.params.id, targetPath, subPath);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/workspaces/:id/reset-shelves', async (req, res) => {
    try {
      const { shelfScopeKey } = req.body || {};
      await resetWorkspaceShelves(shelfScopeKey || req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/workspaces/:id/shelves', async (req, res) => {
    try {
      const { name, accent = '#2563EB', scopeKey } = req.body || {};
      if (!name || !name.trim()) return res.status(400).json({ error: '请输入收纳盒名称' });
      const key = scopeKey || req.params.id;
      const state = await loadState();
      const current = state.customShelves[key] || { shelves: [], assignments: {} };
      const shelf = { id: makeId('shelf'), name: name.trim(), accent };
      current.shelves.push(shelf);
      state.customShelves[key] = current;
      await saveState(state);
      res.json({ shelf });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete('/api/workspaces/:id/shelves/:shelfId', async (req, res) => {
    try {
      const key = String(req.query.scopeKey || req.params.id);
      const state = await loadState();
      const current = state.customShelves[key];
      if (current) {
        current.shelves = current.shelves.filter((s) => s.id !== req.params.shelfId);
        for (const [k, v] of Object.entries(current.assignments || {})) {
          if (v === req.params.shelfId) delete current.assignments[k];
        }
        await saveState(state);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/workspaces/:id/assign-shelf', async (req, res) => {
    try {
      const { fileName, shelfId, scopeKey } = req.body || {};
      if (!fileName || !shelfId) return res.status(400).json({ error: '缺少参数' });
      const key = scopeKey || req.params.id;
      const state = await loadState();
      const current = state.customShelves[key] || { shelves: [], assignments: {} };
      current.assignments[fileName] = shelfId;
      state.customShelves[key] = current;
      await saveState(state);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/workspaces/:id/organize/preview', async (req, res) => {
    try {
      const { strategy = 'by-semantic', subPath = '' } = req.body || {};
      const targetPath = await resolveWorkspaceRoot(req.params.id);
      if (!targetPath) return res.status(404).json({ error: '工作区不存在' });
      const plan = await previewOrganizePlan(req.params.id, targetPath, strategy, subPath);
      res.json(plan);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/workspaces/:id/organize/apply', async (req, res) => {
    try {
      const { moves = [], label = '智能整理', subPath = '' } = req.body || {};
      const rootPath = await resolveWorkspaceRoot(req.params.id);
      if (!rootPath) return res.status(404).json({ error: '工作区不存在' });
      const dirPath = subPath ? path.resolve(rootPath, subPath) : rootPath;
      const result = await executeOrganizePlan(dirPath, moves, label);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/organize/undo/:batchId', async (req, res) => {
    try {
      const result = await undoOrganizeBatch(req.params.batchId);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });
}
