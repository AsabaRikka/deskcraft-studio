import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadState, saveState, makeId } from './store.mjs';
import { initCurioServices, registerCurioRoutes } from './curio/routes.js';
import { buildMountBatScript } from '../remote-agent/webdav.mjs';
import {
  parseOfficeBuffer,
  buildDocxBufferFromText,
  buildSheetBufferFromData,
} from './office.mjs';
import {
  getKnownWindowsPaths,
  browseLocalDirectories,
  resolveWorkspaceRoot,
  scanWorkspace,
  smartClassifyDirectory,
  resetWorkspaceShelves,
  deepSearchFiles,
  readTextPreview,
  writeTextFile,
  createNewTextFile,
  streamMediaFile,
  pickNativeFolder,
  pickNativeExecutable,
  openInSystem,
  revealInExplorer,
  previewOrganizePlan,
  executeOrganizePlan,
  undoOrganizeBatch,
  moveSingleItem,
  copyItemsToDir,
  moveItemsBatch,
  trashItemsToRecycleBin,
  createSubFolder,
  renameFileItem,
  isPathAllowed,
} from './files.mjs';
import {
  scanInstalledSoftware,
  getSoftwareIconPng,
  launchSoftware,
  uninstallSoftware,
  addCustomSoftware,
  removeCustomSoftware,
  updateSoftwareMeta,
} from './software.mjs';
import {
  listProcesses,
  getProcessDetails,
  killProcessByPid,
  killProcessGroup,
  setProcessPriority,
  getProcessIconPng,
} from './processes.mjs';
import {
  agentRequest,
  getRemoteHostById,
  testRemoteHostConnection,
  browseRemoteHost,
  scanRemoteWorkspace,
  smartClassifyRemoteWorkspace,
  deepSearchRemoteWorkspace,
  pipeRemoteStream,
  pipeRemoteTerminalExec,
} from './remote.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.API_PORT || process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '30mb' }));

// Mount Curio (Project 59) bookmark, sticky notes, todo, calendar, markdown & browser sync APIs
registerCurioRoutes(app);

// Health & workspaces bootstrap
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

// Remote Host Management (Tailscale / LAN DeskCraft Agents)
app.get('/api/remotes', async (_req, res) => {
  try {
    const state = await loadState();
    res.json({
      remotes: (state.remoteHosts || []).map((r) => ({
        id: r.id,
        name: r.name,
        host: r.host,
        port: r.port,
        addedAt: r.addedAt,
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/remotes/test', async (req, res) => {
  try {
    const { host, port = 3848, token } = req.body || {};
    const info = await testRemoteHostConnection({ host, port, token });
    res.json({ ok: true, info });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/remotes', async (req, res) => {
  try {
    const { name, host, port = 3848, token } = req.body || {};
    const info = await testRemoteHostConnection({ host, port, token });
    const state = await loadState();
    const cleanHost = String(host).trim();
    const cleanPort = Number(port || 3848);
    const existing = (state.remoteHosts || []).find(
      (r) => r.host.toLowerCase() === cleanHost.toLowerCase() && Number(r.port) === cleanPort
    );
    if (existing) {
      existing.name = (name || info.nodeName || cleanHost).trim();
      existing.token = String(token).trim();
      await saveState(state);
      return res.json({
        remote: { id: existing.id, name: existing.name, host: existing.host, port: existing.port, addedAt: existing.addedAt },
        info,
      });
    }

    const remote = {
      id: makeId('rm'),
      name: (name || info.nodeName || cleanHost).trim(),
      host: cleanHost,
      port: cleanPort,
      token: String(token).trim(),
      addedAt: Date.now(),
    };
    state.remoteHosts.push(remote);
    await saveState(state);
    res.json({
      remote: { id: remote.id, name: remote.name, host: remote.host, port: remote.port, addedAt: remote.addedAt },
      info,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/remotes/:id', async (req, res) => {
  try {
    const state = await loadState();
    state.remoteHosts = (state.remoteHosts || []).filter((r) => r.id !== req.params.id);
    state.folders = state.folders.filter((f) => f.remoteHostId !== req.params.id);
    await saveState(state);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Auto-pair upsert called by local remote-agent when a target PC deploys/connects back!
app.post('/api/remotes/auto-pair', async (req, res) => {
  try {
    const ip = String(req.socket?.remoteAddress || '');
    if (ip !== '127.0.0.1' && ip !== '::1' && ip !== '::ffff:127.0.0.1') {
      return res.status(403).json({ error: '仅允许本机协同节点自动注册' });
    }
    const { name, host, port = 3848, token } = req.body || {};
    if (!host || !token) return res.status(400).json({ error: 'host 与 token 不能为空' });
    const state = await loadState();
    const cleanHost = String(host).trim();
    const cleanPort = Number(port || 3848);
    const cleanName = String(name || cleanHost).trim();
    let remote = (state.remoteHosts || []).find(
      (r) => r.host.toLowerCase() === cleanHost.toLowerCase() && Number(r.port) === cleanPort
    );
    if (remote) {
      remote.name = cleanName;
      remote.token = String(token).trim();
    } else {
      remote = {
        id: makeId('rm'),
        name: cleanName,
        host: cleanHost,
        port: cleanPort,
        token: String(token).trim(),
        addedAt: Date.now(),
      };
      state.remoteHosts = state.remoteHosts || [];
      state.remoteHosts.push(remote);
    }

    // Automatically pin remote PC's Desktop into the left sidebar if none pinned yet!
    const hasWs = (state.folders || []).some((f) => f.remoteHostId === remote.id);
    if (!hasWs) {
      try {
        const info = await testRemoteHostConnection({ host: remote.host, port: remote.port, token: remote.token });
        const remoteDesktop = info?.system?.desktop || info?.system?.drives?.[0] || 'C:\\';
        state.folders.push({
          id: makeId('ws'),
          name: `${remote.name} 的桌面`,
          path: remoteDesktop,
          accent: '#0284C7',
          icon: 'remote',
          isRemote: true,
          remoteHostId: remote.id,
          remoteHostName: remote.name,
          addedAt: Date.now(),
        });
      } catch {
        // Best-effort auto-pin; remote host is still saved even if temporarily restarting
      }
    }

    await saveState(state);
    res.json({ ok: true, remote: { id: remote.id, name: remote.name, host: remote.host, port: remote.port } });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Proxy one-click Tailscale deploy/update from DeskCraft Web UI -> local remote-agent
app.post('/api/remotes/deploy-target', async (req, res) => {
  try {
    let agentPort = 3848;
    try {
      const cfgPath = path.join(__dirname, '..', 'remote-agent', 'agent-config.json');
      if (existsSync(cfgPath)) {
        const parsed = JSON.parse(await fs.readFile(cfgPath, 'utf8'));
        if (parsed.port) agentPort = Number(parsed.port);
      }
    } catch {}
    const r = await fetch(`http://127.0.0.1:${agentPort}/panel-api/deploy-target`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body || {}),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(r.status).json({ error: data.error || '本机托盘节点调用失败' });
    res.json(data);
  } catch (err) {
    res.status(503).json({ error: `请先启动本机托盘节点（remote-agent）：${err.message}` });
  }
});

// Proxy one-click high-speed SMB 3.1.1 full-disk mount from DeskCraft Web UI -> local remote-agent
app.post('/api/remotes/:id/mount-smb', async (req, res) => {
  try {
    const remote = await getRemoteHostById(req.params.id);
    if (!remote) return res.status(404).json({ error: '远程节点不存在' });
    let agentPort = 3848;
    try {
      const cfgPath = path.join(__dirname, '..', 'remote-agent', 'agent-config.json');
      if (existsSync(cfgPath)) {
        const parsed = JSON.parse(await fs.readFile(cfgPath, 'utf8'));
        if (parsed.port) agentPort = Number(parsed.port);
      }
    } catch {}
    const r = await fetch(`http://127.0.0.1:${agentPort}/panel-api/mount-peer-smb`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ host: remote.host, mutual: true, autoEnablePeer: true }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(r.status).json({ error: data.error || 'SMB 挂载失败' });
    res.json(data);
  } catch (err) {
    res.status(503).json({ error: `请先启动本机托盘节点：${err.message}` });
  }
});

app.get('/api/remotes/:id/browse', async (req, res) => {
  try {
    const remote = await getRemoteHostById(req.params.id);
    if (!remote) return res.status(404).json({ error: '远程节点不存在' });
    const targetPath = String(req.query.path || '');
    const data = await browseRemoteHost(remote, targetPath);
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/remotes/:id/mount-script', async (req, res) => {
  try {
    const remote = await getRemoteHostById(req.params.id);
    if (!remote) return res.status(404).json({ error: '远程节点不存在' });
    const drive = String(req.query.drive || 'Y').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1) || 'Y';
    const safeName = String(remote.name || remote.host).replace(/[<>:"/\\|?*]/g, '_');
    const bat = buildMountBatScript({
      nodeName: remote.name,
      host: remote.host,
      port: remote.port,
      token: remote.token,
      driveLetter: drive,
    });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(`挂载_${safeName}_为${drive}盘.bat`)}`
    );
    res.send(bat);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Remote Terminal (Remote-SSH style streaming shell) & Clipboard Sync Proxy
app.post('/api/remotes/:id/terminal/exec', async (req, res) => {
  try {
    const remote = await getRemoteHostById(req.params.id);
    if (!remote) return res.status(404).json({ error: '远程节点不存在' });
    pipeRemoteTerminalExec(req, res, remote, req.body || {});
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/remotes/:id/terminal/kill', async (req, res) => {
  try {
    const remote = await getRemoteHostById(req.params.id);
    if (!remote) return res.status(404).json({ error: '远程节点不存在' });
    const result = await agentRequest(remote, '/agent/terminal/kill', {
      method: 'POST',
      body: req.body || {},
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/remotes/:id/clipboard', async (req, res) => {
  try {
    const remote = await getRemoteHostById(req.params.id);
    if (!remote) return res.status(404).json({ error: '远程节点不存在' });
    const data = await agentRequest(remote, '/agent/clipboard');
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/remotes/:id/clipboard', async (req, res) => {
  try {
    const remote = await getRemoteHostById(req.params.id);
    if (!remote) return res.status(404).json({ error: '远程节点不存在' });
    const data = await agentRequest(remote, '/agent/clipboard', {
      method: 'POST',
      body: req.body || {},
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Add custom folder workspace (Local OR Remote Tailscale/LAN host!)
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
    if (duplicate) {
      return res.json({ workspace: duplicate, existed: true });
    }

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

// Scan workspace files (supports nested subPath drill-down & Remote Agent workspaces!)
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

// Smart AI + Semantic Auto-Classify (Local & Remote folders + files!)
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

// Save custom shelf & visual file assignment (supports subfolder scopes!)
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

// Smart Organize preview, apply, undo (supports subPath!)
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

// Recursive deep search across local & remote mounted workspaces!
app.get('/api/files/deep-search', async (req, res) => {
  try {
    const query = String(req.query.q || '');
    const scope = String(req.query.scope || 'all');
    const category = String(req.query.category || 'all');
    const searchContent = req.query.content === '1';

    const state = await loadState();
    const remoteWs = state.folders.filter((f) => Boolean(f.remoteHostId));
    const singleRemote = scope !== 'all' ? remoteWs.find((f) => f.id === scope) : null;

    if (singleRemote) {
      const remote = await getRemoteHostById(singleRemote.remoteHostId);
      const hits = remote
        ? await deepSearchRemoteWorkspace(singleRemote, remote, { q: query, category, searchContent })
        : [];
      return res.json({ query, scope, total: hits.length, results: hits });
    }

    const localData = await deepSearchFiles({ query, scope, category, searchContent });
    let combined = [...localData.results];

    if (scope === 'all' && remoteWs.length > 0) {
      const remoteJobs = await Promise.allSettled(
        remoteWs.map(async (ws) => {
          const remote = await getRemoteHostById(ws.remoteHostId);
          if (!remote) return [];
          return deepSearchRemoteWorkspace(ws, remote, { q: query, category, searchContent });
        })
      );
      for (const r of remoteJobs) {
        if (r.status === 'fulfilled') combined = combined.concat(r.value);
      }
      combined.sort((a, b) => b.mtimeMs - a.mtimeMs);
      combined = combined.slice(0, 120);
    }

    res.json({ query, scope, total: combined.length, results: combined });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// File operations, live edit, creation & range-streaming media preview (Local + Remote proxy!)
app.get('/api/files/stream', async (req, res) => {
  try {
    const targetPath = String(req.query.path || '');
    const remoteHostId = String(req.query.remoteHostId || '');
    if (remoteHostId) {
      const remote = await getRemoteHostById(remoteHostId);
      if (!remote) return res.status(404).end();
      return pipeRemoteStream(req, res, remote, targetPath);
    }
    if (!(await isPathAllowed(targetPath)) || !existsSync(targetPath)) {
      return res.status(404).end();
    }
    streamMediaFile(req, res, targetPath);
  } catch {
    res.status(404).end();
  }
});

app.get('/api/files/image', async (req, res) => {
  try {
    const targetPath = String(req.query.path || '');
    const remoteHostId = String(req.query.remoteHostId || '');
    if (remoteHostId) {
      const remote = await getRemoteHostById(remoteHostId);
      if (!remote) return res.status(404).end();
      res.setHeader('Cache-Control', 'public, max-age=300');
      return pipeRemoteStream(req, res, remote, targetPath);
    }
    if (!(await isPathAllowed(targetPath)) || !existsSync(targetPath)) {
      return res.status(404).end();
    }
    const resolved = path.resolve(targetPath);
    const st = await fs.stat(resolved);
    const etag = `W/"${Math.floor(st.mtimeMs)}-${st.size}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }
    res.sendFile(resolved, { dotfiles: 'allow', etag: false });
  } catch {
    res.status(404).end();
  }
});

app.get('/api/files/text', async (req, res) => {
  try {
    const targetPath = String(req.query.path || '');
    const remoteHostId = String(req.query.remoteHostId || '');
    if (remoteHostId) {
      const remote = await getRemoteHostById(remoteHostId);
      if (!remote) return res.status(404).json({ error: '远程节点不存在' });
      const preview = await agentRequest(remote, `/agent/text?path=${encodeURIComponent(targetPath)}`);
      return res.json(preview);
    }
    const preview = await readTextPreview(targetPath);
    res.json(preview);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/write', async (req, res) => {
  try {
    const { targetPath, content, remoteHostId } = req.body || {};
    if (remoteHostId) {
      const remote = await getRemoteHostById(remoteHostId);
      if (!remote) return res.status(404).json({ error: '远程节点不存在' });
      const result = await agentRequest(remote, '/agent/write', {
        method: 'POST',
        body: { targetPath, content },
      });
      return res.json(result);
    }
    const result = await writeTextFile(targetPath, content);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Read Office Document (.docx / .xlsx / .xls / .ods / .csv / .tsv) for live preview & editing
app.get('/api/files/office', async (req, res) => {
  try {
    const targetPath = String(req.query.path || '');
    const remoteHostId = String(req.query.remoteHostId || '');
    const ext = path.extname(targetPath).toLowerCase();
    let buffer;
    if (remoteHostId) {
      const remote = await getRemoteHostById(remoteHostId);
      if (!remote) return res.status(404).json({ error: '远程节点不存在' });
      const r = await fetch(`http://${remote.host}:${remote.port}/agent/stream?path=${encodeURIComponent(targetPath)}`, {
        headers: { 'X-Agent-Token': remote.token },
      });
      if (!r.ok) return res.status(r.status).json({ error: '读取远程文档失败' });
      buffer = Buffer.from(await r.arrayBuffer());
    } else {
      if (!(await isPathAllowed(targetPath)) || !existsSync(targetPath)) {
        return res.status(404).json({ error: '文件不存在或无权访问' });
      }
      buffer = await fs.readFile(targetPath);
    }
    const parsed = await parseOfficeBuffer(buffer, ext);
    res.json(parsed);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Save edited Office Document (.docx / .xlsx / .xls / .csv / .tsv) back to disk (local or remote!)
app.post('/api/files/office/save', async (req, res) => {
  try {
    const { targetPath, remoteHostId, kind, text, sheets } = req.body || {};
    if (!targetPath) return res.status(400).json({ error: '缺少目标文件路径' });
    const ext = path.extname(targetPath).toLowerCase();
    let buf;
    if (kind === 'docx' || ext === '.docx') {
      buf = await buildDocxBufferFromText(text ?? '');
    } else {
      buf = buildSheetBufferFromData(sheets || [], ext);
    }

    if (remoteHostId) {
      const remote = await getRemoteHostById(remoteHostId);
      if (!remote) return res.status(404).json({ error: '远程节点不存在' });
      const result = await agentRequest(remote, '/agent/write-binary', {
        method: 'POST',
        body: { targetPath, base64: buf.toString('base64') },
      });
      return res.json(result);
    }
    if (!(await isPathAllowed(targetPath))) {
      return res.status(403).json({ error: '无权写入该路径' });
    }
    await fs.writeFile(targetPath, buf);
    const st = await fs.stat(targetPath);
    res.json({ ok: true, size: st.size, mtimeMs: st.mtimeMs });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Save edited binary file (e.g. Canvas annotated PNG/JPEG image) back to disk (overwrite or copy!)
app.post('/api/files/write-binary', async (req, res) => {
  try {
    const { targetPath, remoteHostId, base64, saveAsCopy = false } = req.body || {};
    if (!targetPath || !base64) return res.status(400).json({ error: '缺少文件路径或内容' });
    let finalPath = targetPath;
    if (saveAsCopy) {
      const ext = path.extname(targetPath);
      const stem = targetPath.slice(0, targetPath.length - ext.length);
      finalPath = `${stem}_已编辑_${Date.now().toString().slice(-4)}${ext}`;
    }
    const cleanB64 = String(base64).replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(cleanB64, 'base64');

    if (remoteHostId) {
      const remote = await getRemoteHostById(remoteHostId);
      if (!remote) return res.status(404).json({ error: '远程节点不存在' });
      const result = await agentRequest(remote, '/agent/write-binary', {
        method: 'POST',
        body: { targetPath: finalPath, base64: buf.toString('base64') },
      });
      return res.json({ ...result, path: finalPath });
    }
    if (!(await isPathAllowed(finalPath))) {
      return res.status(403).json({ error: '无权写入该路径' });
    }
    await fs.writeFile(finalPath, buf);
    const st = await fs.stat(finalPath);
    res.json({ ok: true, path: finalPath, size: st.size, mtimeMs: st.mtimeMs });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/create', async (req, res) => {
  try {
    const { parentDir, fileName, content = '', remoteHostId } = req.body || {};
    if (remoteHostId) {
      const remote = await getRemoteHostById(remoteHostId);
      if (!remote) return res.status(404).json({ error: '远程节点不存在' });
      const created = await agentRequest(remote, '/agent/create', {
        method: 'POST',
        body: { parentDir, fileName, content },
      });
      return res.json(created);
    }
    const created = await createNewTextFile(parentDir, fileName, content);
    res.json(created);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/open', async (req, res) => {
  try {
    const { targetPath } = req.body || {};
    openInSystem(targetPath);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/reveal', async (req, res) => {
  try {
    const { targetPath } = req.body || {};
    revealInExplorer(targetPath);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/mkdir', async (req, res) => {
  try {
    const { parentDir, name } = req.body || {};
    const created = await createSubFolder(parentDir, name);
    res.json(created);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/rename', async (req, res) => {
  try {
    const { itemPath, newName, remoteHostId } = req.body || {};
    if (remoteHostId) {
      const remote = await getRemoteHostById(remoteHostId);
      if (!remote) return res.status(404).json({ error: '远程节点不存在' });
      const renamed = await agentRequest(remote, '/agent/rename', {
        method: 'POST',
        body: { itemPath, newName },
      });
      return res.json(renamed);
    }
    const renamed = await renameFileItem(itemPath, newName);
    res.json(renamed);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/move', async (req, res) => {
  try {
    const { fromPath, toDir } = req.body || {};
    const result = await moveSingleItem(fromPath, toDir);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/copy', async (req, res) => {
  try {
    const { fromPaths = [], toDir } = req.body || {};
    const result = await copyItemsToDir(fromPaths, toDir);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/move-batch', async (req, res) => {
  try {
    const { fromPaths = [], toDir } = req.body || {};
    const result = await moveItemsBatch(fromPaths, toDir);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/trash', async (req, res) => {
  try {
    const { paths = [] } = req.body || {};
    const result = await trashItemsToRecycleBin(paths);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Local Drive & Folder Browser (instant & reliable replacement for flaky WinForms popup)
app.get('/api/files/browse-local', async (req, res) => {
  try {
    const targetPath = String(req.query.path || '');
    const data = await browseLocalDirectories(targetPath);
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Native Windows Pickers
app.post('/api/dialog/pick-folder', async (_req, res) => {
  try {
    const selected = await pickNativeFolder();
    res.json({ path: selected });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/dialog/pick-executable', async (_req, res) => {
  try {
    const selected = await pickNativeExecutable();
    res.json({ path: selected });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Software Manager endpoints
app.get('/api/software', async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const apps = await scanInstalledSoftware(force);
    res.json({ apps, scannedAt: Date.now() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/software/:id/icon', async (req, res) => {
  try {
    const pngPath = await getSoftwareIconPng(req.params.id);
    if (!pngPath) return res.status(404).end();
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(path.resolve(pngPath), { dotfiles: 'allow' });
  } catch {
    res.status(404).end();
  }
});

app.post('/api/software/:id/launch', async (req, res) => {
  try {
    const meta = await launchSoftware(req.params.id);
    res.json({ ok: true, meta });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/software/:id/uninstall', async (req, res) => {
  try {
    const result = await uninstallSoftware(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/software/:id/meta', async (req, res) => {
  try {
    const meta = await updateSoftwareMeta(req.params.id, req.body || {});
    res.json({ ok: true, meta });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/software/custom', async (req, res) => {
  try {
    const item = await addCustomSoftware(req.body || {});
    res.json({ app: item });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/software/custom/:id', async (req, res) => {
  try {
    await removeCustomSoftware(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Process Manager endpoints
app.get('/api/processes', async (_req, res) => {
  try {
    const data = await listProcesses();
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/processes/icon', async (req, res) => {
  try {
    const exePath = String(req.query.path || '');
    const pngPath = await getProcessIconPng(exePath);
    if (!pngPath) return res.status(404).end();
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(path.resolve(pngPath), { dotfiles: 'allow' });
  } catch {
    res.status(404).end();
  }
});

app.get('/api/processes/:pid/details', async (req, res) => {
  try {
    const details = await getProcessDetails(req.params.pid);
    res.json(details);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/processes/:pid/kill', async (req, res) => {
  try {
    const { includeTree = false } = req.body || {};
    const result = await killProcessByPid(req.params.pid, Boolean(includeTree));
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/processes/kill-group', async (req, res) => {
  try {
    const { name } = req.body || {};
    const result = await killProcessGroup(name);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/processes/:pid/priority', async (req, res) => {
  try {
    const { priority } = req.body || {};
    const result = await setProcessPriority(req.params.pid, priority);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Serve built single-entry frontend in production
const distDir = path.resolve(__dirname, '../dist');
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

async function start() {
  await initCurioServices();
  app.listen(PORT, '127.0.0.1', () => {
    console.log(`[DeskCraft + Curio Unified API] running at http://127.0.0.1:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start unified server:', err);
  process.exit(1);
});
