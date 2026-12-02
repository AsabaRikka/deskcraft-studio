import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
