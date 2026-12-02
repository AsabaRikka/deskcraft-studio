import path from 'node:path';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadState, saveState, makeId } from '../store.mjs';
import { buildMountBatScript } from '../../remote-agent/webdav.mjs';
import {
  agentRequest,
  getRemoteHostById,
  testRemoteHostConnection,
  browseRemoteHost,
  pipeRemoteTerminalExec,
} from '../remote.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function readLocalAgentPort() {
  try {
    const cfgPath = path.join(__dirname, '..', '..', 'remote-agent', 'agent-config.json');
    if (existsSync(cfgPath)) {
      const parsed = JSON.parse(await fs.readFile(cfgPath, 'utf8'));
      if (parsed.port) return Number(parsed.port);
    }
  } catch {
    // fallback default
  }
  return 3848;
}

export function registerRemoteRoutes(app) {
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
          // Best-effort auto-pin
        }
      }

      await saveState(state);
      res.json({ ok: true, remote: { id: remote.id, name: remote.name, host: remote.host, port: remote.port } });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/remotes/deploy-target', async (req, res) => {
    try {
      const agentPort = await readLocalAgentPort();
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

  app.post('/api/remotes/:id/mount-smb', async (req, res) => {
    try {
      const remote = await getRemoteHostById(req.params.id);
      if (!remote) return res.status(404).json({ error: '远程节点不存在' });
      const agentPort = await readLocalAgentPort();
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

  app.post('/api/remotes/:id/ssh-mutual', async (req, res) => {
    try {
      const remote = await getRemoteHostById(req.params.id);
      if (!remote) return res.status(404).json({ error: '远程节点不存在' });
      const agentPort = await readLocalAgentPort();
      const r = await fetch(`http://127.0.0.1:${agentPort}/panel-api/ssh/pair-mutual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host: remote.host, ...(req.body || {}) }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) return res.status(r.status).json({ error: data.error || '双向 SSH 免密配置失败' });
      res.json(data);
    } catch (err) {
      res.status(503).json({ error: `请先启动本机托盘节点：${err.message}` });
    }
  });

  app.post('/api/remotes/:id/ssh-open', async (req, res) => {
    try {
      const remote = await getRemoteHostById(req.params.id);
      if (!remote) return res.status(404).json({ error: '远程节点不存在' });
      const agentPort = await readLocalAgentPort();
      const r = await fetch(`http://127.0.0.1:${agentPort}/panel-api/ssh/open-terminal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host: remote.host, ...(req.body || {}) }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) return res.status(r.status).json({ error: data.error || '打开原生交互终端失败' });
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
}
