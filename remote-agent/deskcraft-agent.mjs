/**
 * DeskCraft Remote Agent (Zero Dependencies · 100% Portable)
 * Thin HTTP orchestration entry — delegates domain logic to flat sibling modules
 * so deploy-sync.mjs can hot-sync the entire bundle seamlessly to remote PCs.
 */
import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { renderPanelHtml } from './panel-html.mjs';
import { createClipboardBridge } from './clipboard-sync.mjs';
import { createWebDavHandler } from './webdav.mjs';
import { SMB_USERNAME, getLocalSmbShares } from './smb-mount.mjs';
import { getLocalSshStatus } from './ssh-setup.mjs';
import { checkAndPullFromMaster } from './deploy-sync.mjs';
import {
  getSystemPathsAndDrives,
  getAutoStartStatus,
  isLocalhostRequest,
  sendJson,
  createAgentFs,
} from './agent-fs.mjs';
import { createPanelApiHandler } from './agent-panel-api.mjs';
import { createRemoteApiHandler } from './agent-remote-api.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_FILE = path.join(__dirname, 'agent-config.json');

const recentLogs = [];
function addLog(method, route, status, clientIp = '') {
  recentLogs.unshift({
    time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
    method,
    route,
    status,
    clientIp: String(clientIp || '').replace(/^::ffff:/, ''),
  });
  if (recentLogs.length > 60) recentLogs.length = 60;
}

async function saveConfigFile(cfg) {
  await fs.writeFile(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
  return cfg;
}

async function loadConfig() {
  try {
    const parsed = JSON.parse(await fs.readFile(CONFIG_FILE, 'utf8'));
    return {
      nodeName: parsed.nodeName || os.hostname(),
      port: Number(parsed.port || 3848),
      bindHost: parsed.bindHost || '0.0.0.0',
      token: parsed.token || crypto.randomBytes(18).toString('base64url'),
      allowWrite: parsed.allowWrite !== false,
      allowTerminal: parsed.allowTerminal !== false,
      allowAllDrives: parsed.allowAllDrives !== false,
      webdavEnabled: parsed.webdavEnabled !== false,
      smbEnabled: Boolean(parsed.smbEnabled),
      smbUser: parsed.smbUser || SMB_USERNAME,
      smbPassword: parsed.smbPassword || '',
      allowedRoots: Array.isArray(parsed.allowedRoots) ? parsed.allowedRoots : [],
      clipboardSync: parsed.clipboardSync !== false,
      autoSyncFromMaster: parsed.autoSyncFromMaster !== false,
      updateSource: parsed.updateSource && parsed.updateSource.host ? parsed.updateSource : null,
      peers: Array.isArray(parsed.peers) ? parsed.peers : [],
    };
  } catch {
    const initial = {
      nodeName: os.hostname(),
      port: 3848,
      bindHost: '0.0.0.0',
      token: crypto.randomBytes(18).toString('base64url'),
      allowWrite: true,
      allowTerminal: true,
      allowAllDrives: true,
      webdavEnabled: true,
      smbEnabled: false,
      smbUser: SMB_USERNAME,
      smbPassword: '',
      allowedRoots: [],
      clipboardSync: true,
      autoSyncFromMaster: true,
      updateSource: null,
      peers: [],
    };
    await saveConfigFile(initial);
    return initial;
  }
}

let config = await loadConfig();
const getConfig = () => config;
const updateConfig = async (next) => {
  config = await saveConfigFile(next);
  return config;
};

let cachedSmbStatus = { ready: false, userExists: false, shares: [] };
let cachedSmbStatusAt = 0;
let smbRefreshPromise = null;
function refreshSmbStatusBackground() {
  if (smbRefreshPromise) return smbRefreshPromise;
  smbRefreshPromise = getLocalSmbShares()
    .then((res) => {
      cachedSmbStatus = res;
      cachedSmbStatusAt = Date.now();
      return res;
    })
    .catch(() => cachedSmbStatus)
    .finally(() => { smbRefreshPromise = null; });
  return smbRefreshPromise;
}
async function getCachedSmbStatus(force = false) {
  if (force) return refreshSmbStatusBackground();
  if (Date.now() - cachedSmbStatusAt > 30000) refreshSmbStatusBackground();
  return cachedSmbStatus;
}

let cachedSshStatus = { ready: false, serviceRunning: false, port22Open: false, hasKeypair: false, aliases: [] };
let cachedSshStatusAt = 0;
let sshRefreshPromise = null;
function refreshSshStatusBackground() {
  if (sshRefreshPromise) return sshRefreshPromise;
  sshRefreshPromise = getLocalSshStatus({ ensureKey: false })
    .then((res) => {
      cachedSshStatus = res;
      cachedSshStatusAt = Date.now();
      return res;
    })
    .catch(() => cachedSshStatus)
    .finally(() => { sshRefreshPromise = null; });
  return sshRefreshPromise;
}
async function getCachedSshStatus(force = false) {
  if (force) return refreshSshStatusBackground();
  if (Date.now() - cachedSshStatusAt > 30000) refreshSshStatusBackground();
  return cachedSshStatus;
}

let cachedAutoStart = null;
async function getCachedAutoStart(force = false) {
  if (!force && cachedAutoStart !== null) return cachedAutoStart;
  cachedAutoStart = await getAutoStartStatus();
  return cachedAutoStart;
}

const clipboardBridge = createClipboardBridge({ getConfig, onLog: addLog });
const handleWebDav = createWebDavHandler({ getConfig, getSystemInfo: getSystemPathsAndDrives, onLog: addLog });
const agentFs = createAgentFs({ getConfig });

let server = null;
function restartHttpListener() {
  if (!server) return startHttpListener();
  server.close(() => startHttpListener());
}

const handlePanelApi = createPanelApiHandler({
  agentDir: __dirname,
  getConfig,
  updateConfig,
  getCachedSmbStatus,
  getCachedSshStatus,
  getCachedAutoStart,
  setCachedAutoStart: (v) => { cachedAutoStart = v; },
  clipboardBridge,
  recentLogs,
  addLog,
  restartHttpListener,
});

const { handleBootstrap, handleAgentApi } = createRemoteApiHandler({
  agentDir: __dirname,
  getConfig,
  updateConfig,
  agentFs,
  clipboardBridge,
  addLog,
});

async function handleRequest(req, res) {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = urlObj.pathname;

  if (pathname === '/dav' || pathname.startsWith('/dav/')) {
    return handleWebDav(req, res, urlObj);
  }

  if (req.method === 'OPTIONS') {
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Agent-Token',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    };
    if (config.webdavEnabled) {
      headers.DAV = '1, 2';
      headers['MS-Author-Via'] = 'DAV';
      headers.Allow = 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, MKCOL, MOVE, COPY, LOCK, UNLOCK';
    }
    res.writeHead(200, { ...headers, 'Content-Length': '0' });
    return res.end();
  }

  if (pathname === '/' && req.method === 'PROPFIND' && config.webdavEnabled) {
    return handleWebDav(req, res, new URL('/dav/', `http://${req.headers.host || '127.0.0.1'}`));
  }

  if (pathname.startsWith('/bootstrap/')) return handleBootstrap(req, res, urlObj);

  if (pathname === '/' || pathname === '/panel') {
    if (!isLocalhostRequest(req)) {
      return sendJson(res, 403, { error: '控制面板仅允许在本机 127.0.0.1 访问' });
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(renderPanelHtml());
  }

  if (pathname.startsWith('/panel-api/')) return handlePanelApi(req, res, urlObj);
  if (pathname.startsWith('/agent/')) return handleAgentApi(req, res, urlObj);

  sendJson(res, 404, { error: 'Not Found' });
}

function startHttpListener(retryCount = 0) {
  server = http.createServer(handleRequest);
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  server.on('connection', (socket) => {
    try { socket.setNoDelay(true); } catch {}
  });
  server.on('error', (err) => {
    if (err?.code === 'EADDRINUSE' && retryCount < 6) {
      setTimeout(() => startHttpListener(retryCount + 1), 500);
    } else {
      console.error('[DeskCraft Remote Agent] fatal listen error:', err.message);
      process.exit(1);
    }
  });
  server.listen(config.port, config.bindHost, () => {
    clipboardBridge.start();
    getCachedSmbStatus(true).catch(() => {});
    getCachedSshStatus(true).catch(() => {});
    getCachedAutoStart(true).catch(() => {});
    getSystemPathsAndDrives().catch(() => {});
    console.log(`[DeskCraft Remote Agent] "${config.nodeName}" listening on http://${config.bindHost}:${config.port}`);
    console.log(`[DeskCraft Control Panel] http://127.0.0.1:${config.port}/panel`);
  });
}

startHttpListener();

const isMasterDevRepo = existsSync(path.join(__dirname, '..', '.git'));
if (!isMasterDevRepo && config.autoSyncFromMaster && config.updateSource?.host) {
  const runAutoSync = () => {
    if (!config.autoSyncFromMaster || !config.updateSource?.host) return;
    checkAndPullFromMaster({
      agentDir: __dirname,
      getConfig,
      saveConfig: updateConfig,
      onLog: addLog,
      autoRestart: true,
    }).catch(() => {});
  };
  setTimeout(runAutoSync, 6000);
  setInterval(runAutoSync, 15 * 60 * 1000).unref();
}
