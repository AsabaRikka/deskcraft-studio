import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { loadState } from '../store.mjs';
import {
  parseOfficeBuffer,
  buildDocxBufferFromText,
  buildSheetBufferFromData,
} from '../office.mjs';
import {
  browseLocalDirectories,
  deepSearchFiles,
  readTextPreview,
  writeTextFile,
  createNewTextFile,
  streamMediaFile,
  pickNativeFolder,
  pickNativeExecutable,
  openInSystem,
  revealInExplorer,
  moveSingleItem,
  copyItemsToDir,
  moveItemsBatch,
  trashItemsToRecycleBin,
  createSubFolder,
  renameFileItem,
  isPathAllowed,
} from '../files.mjs';
import {
  agentRequest,
  getRemoteHostById,
  deepSearchRemoteWorkspace,
  pipeRemoteStream,
} from '../remote.mjs';

export function registerFileRoutes(app) {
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

  app.post('/api/files/office/save', async (req, res) => {
    try {
      const { targetPath, remoteHostId, kind, text, sheets } = req.body || {};
      if (!targetPath) return res.status(400).json({ error: '缺少目标文件路径' });
      const ext = path.extname(targetPath).toLowerCase();
      const buf =
        kind === 'docx' || ext === '.docx'
          ? await buildDocxBufferFromText(text ?? '')
          : buildSheetBufferFromData(sheets || [], ext);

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

  app.get('/api/files/browse-local', async (req, res) => {
    try {
      const targetPath = String(req.query.path || '');
      const data = await browseLocalDirectories(targetPath);
      res.json(data);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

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
}
