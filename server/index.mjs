import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadState, saveState, makeId } from './store.mjs';
import { initCurioServices, registerCurioRoutes } from './curio/index.js';
import {
  getKnownWindowsPaths,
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.API_PORT || process.env.PORT || 3847);

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Mount Curio (Project 59) bookmark, sticky notes, todo, calendar, markdown & browser sync APIs
registerCurioRoutes(app);

// Health & workspaces bootstrap
app.get('/api/bootstrap', async (_req, res) => {
  try {
    const known = await getKnownWindowsPaths();
    const state = await loadState();

    const workspaces = [
      {
        id: 'desktop',
        name: '我的桌面',
        path: known.desktop,
        accent: '#2563EB',
        icon: 'desktop',
        isSystem: true,
        exists: existsSync(known.desktop),
      },
      ...state.folders.map((f) => ({
        ...f,
        isSystem: false,
        exists: existsSync(f.path),
      })),
    ];

    res.json({
      workspaces,
      knownPaths: known,
      recentHistoryCount: state.history.length,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Add custom folder workspace
app.post('/api/workspaces', async (req, res) => {
  try {
    const { folderPath, name, accent = '#0D9488', icon = 'folder' } = req.body || {};
    if (!folderPath || !existsSync(folderPath)) {
      return res.status(400).json({ error: '文件夹路径不存在，请检查路径' });
    }
    const resolved = path.resolve(folderPath);
    const known = await getKnownWindowsPaths();
    if (resolved.toLowerCase() === path.resolve(known.desktop).toLowerCase()) {
      return res.status(400).json({ error: '桌面已在默认工作区中' });
    }

    const state = await loadState();
    const duplicate = state.folders.find((f) => path.resolve(f.path).toLowerCase() === resolved.toLowerCase());
    if (duplicate) {
      return res.json({ workspace: duplicate, existed: true });
    }

    const folder = {
      id: makeId('ws'),
      name: (name || path.basename(resolved) || resolved).trim(),
      path: resolved,
      accent,
      icon,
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

// Scan workspace files (supports nested subPath drill-down!)
app.get('/api/workspaces/:id/scan', async (req, res) => {
  try {
    const targetPath = await resolveWorkspaceRoot(req.params.id);
    if (!targetPath) return res.status(404).json({ error: '工作区不存在' });
    const subPath = String(req.query.subPath || '');
    const data = await scanWorkspace(req.params.id, targetPath, subPath);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Smart AI + Semantic Auto-Classify (folders + files!)
app.post('/api/workspaces/:id/smart-classify', async (req, res) => {
  try {
    const targetPath = await resolveWorkspaceRoot(req.params.id);
    if (!targetPath) return res.status(404).json({ error: '工作区不存在' });
    const { subPath = '' } = req.body || {};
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

// Recursive deep search across subfolders & all mounted workspaces
app.get('/api/files/deep-search', async (req, res) => {
  try {
    const query = String(req.query.q || '');
    const scope = String(req.query.scope || 'all');
    const category = String(req.query.category || 'all');
    const searchContent = req.query.content === '1';
    const data = await deepSearchFiles({ query, scope, category, searchContent });
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// File operations, live edit, creation & range-streaming media preview
app.get('/api/files/stream', async (req, res) => {
  try {
    const targetPath = String(req.query.path || '');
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
    if (!(await isPathAllowed(targetPath)) || !existsSync(targetPath)) {
      return res.status(404).end();
    }
    res.sendFile(path.resolve(targetPath), { dotfiles: 'allow' });
  } catch {
    res.status(404).end();
  }
});

app.get('/api/files/text', async (req, res) => {
  try {
    const targetPath = String(req.query.path || '');
    const preview = await readTextPreview(targetPath);
    res.json(preview);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/write', async (req, res) => {
  try {
    const { targetPath, content } = req.body || {};
    const result = await writeTextFile(targetPath, content);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/files/create', async (req, res) => {
  try {
    const { parentDir, fileName, content = '' } = req.body || {};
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
    const { itemPath, newName } = req.body || {};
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

// Serve built multi-entry frontend in production (/, /deskcraft.html, /curio.html)
const distDir = path.resolve(__dirname, '../dist');
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/deskcraft', (_req, res) => {
    res.sendFile(path.join(distDir, 'deskcraft.html'));
  });
  app.get('/curio', (_req, res) => {
    res.sendFile(path.join(distDir, 'curio.html'));
  });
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
