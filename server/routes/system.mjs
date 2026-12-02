import path from 'node:path';
import {
  scanInstalledSoftware,
  getSoftwareIconPng,
  launchSoftware,
  uninstallSoftware,
  addCustomSoftware,
  removeCustomSoftware,
  updateSoftwareMeta,
} from '../software.mjs';
import {
  listProcesses,
  getProcessDetails,
  killProcessByPid,
  killProcessGroup,
  setProcessPriority,
  getProcessIconPng,
} from '../processes.mjs';

export function registerSystemRoutes(app) {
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
}
