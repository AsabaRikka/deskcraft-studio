import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Normalize Windows semicolon-delimited NO_PROXY into standard comma-delimited list
// so Node's `--use-env-proxy` routes overseas sites via Clash while keeping localhost/LAN/Tailscale direct.
const DEFAULT_BYPASS = ['localhost', '127.0.0.1', '::1', '192.168.*', '10.*', '172.16.*', '100.*', '*.local', '*.ts.net'];
const existingNoProxy = String(process.env.NO_PROXY || process.env.no_proxy || '')
  .split(/[;,\s]+/)
  .map((s) => s.trim().replace(/^\[|\]$/g, ''))
  .filter(Boolean);
const mergedNoProxy = Array.from(new Set([...existingNoProxy, ...DEFAULT_BYPASS])).join(',');
process.env.NO_PROXY = mergedNoProxy;
process.env.no_proxy = mergedNoProxy;

import { initCurioServices, registerCurioRoutes } from './curio/routes.js';
import { registerWorkspaceRoutes } from './routes/workspaces.mjs';
import { registerRemoteRoutes } from './routes/remotes.mjs';
import { registerFileRoutes } from './routes/files.mjs';
import { registerSystemRoutes } from './routes/system.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.API_PORT || process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '30mb' }));

// Mount modular domain routers
registerCurioRoutes(app);
registerWorkspaceRoutes(app);
registerRemoteRoutes(app);
registerFileRoutes(app);
registerSystemRoutes(app);

// Serve built single-entry frontend in production (never cache index.html so F5 always loads latest bundle)
const distDir = path.resolve(__dirname, '../dist');
if (existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      },
    })
  );
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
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
