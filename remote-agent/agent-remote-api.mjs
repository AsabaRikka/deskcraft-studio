import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execRemoteCommand, killRemoteCommand } from './terminal-engine.mjs';
import { buildMountBatScript } from './webdav.mjs';
import {
  SMB_USERNAME,
  getLocalSmbShares,
  enableLocalSmbSharing,
  mountPeerSmbDrives,
} from './smb-mount.mjs';
import {
  getLocalSshStatus,
  enableLocalSshServer,
  testPasswordlessSsh,
  getCachedOpenSshZipPath,
  ensureLocalOpenSshZip,
} from './ssh-setup.mjs';
import {
  isAllowedSyncFile,
  buildBundleManifest,
  renderBootstrapPs1,
  applySelfUpdate,
  scheduleSilentHotRestart,
  syncRemoteToMainDeskCraft,
} from './deploy-sync.mjs';
import {
  getSystemPathsAndDrives,
  getNetworkAddresses,
  readJsonBody,
  sendJson,
} from './agent-fs.mjs';

export function createRemoteApiHandler({
  agentDir,
  getConfig,
  updateConfig,
  agentFs,
  clipboardBridge,
  addLog,
}) {
  function checkRemoteAuth(req, urlObj) {
    const config = getConfig();
    const headerToken = req.headers['x-agent-token'] || '';
    const authHeader = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const queryToken = urlObj.searchParams.get('token') || '';
    const provided = String(headerToken || authHeader || queryToken).trim();
    return provided.length > 0 && provided === config.token;
  }

  async function handleBootstrap(req, res, urlObj) {
    const pathname = urlObj.pathname;
    const config = getConfig();
    const tQuery = urlObj.searchParams.get('t') || urlObj.searchParams.get('token') || '';
    if (!checkRemoteAuth(req, urlObj) && !(tQuery && tQuery === config.token)) {
      addLog(req.method, pathname, 401, req.socket?.remoteAddress);
      return sendJson(res, 401, { error: '部署密钥无效' });
    }
    try {
      if (pathname === '/bootstrap/manifest.json' && req.method === 'GET') {
        const manifest = await buildBundleManifest(agentDir);
        const netInfo = getNetworkAddresses();
        return sendJson(res, 200, {
          ...manifest,
          nodeName: config.nodeName,
          masterHost: netInfo.tailscale[0]?.ip || netInfo.lan[0]?.ip || netInfo.hostname,
          masterPort: config.port,
        });
      }
      if (pathname === '/bootstrap/file' && req.method === 'GET') {
        const fileName = String(urlObj.searchParams.get('name') || '').trim();
        if (!isAllowedSyncFile(fileName)) return sendJson(res, 403, { error: '不允许拉取该文件' });
        const full = path.join(agentDir, fileName);
        if (!existsSync(full)) return sendJson(res, 404, { error: '文件不存在' });
        const buf = await fs.readFile(full);
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': buf.length });
        return res.end(buf);
      }
      if (pathname === '/bootstrap/install.ps1' && req.method === 'GET') {
        const netInfo = getNetworkAddresses();
        const masterParam = String(urlObj.searchParams.get('master') || '').trim();
        let masterHost = netInfo.tailscale[0]?.ip || netInfo.lan[0]?.ip || netInfo.hostname;
        let masterPort = config.port;
        if (masterParam) {
          const idx = masterParam.lastIndexOf(':');
          if (idx !== -1) {
            masterHost = masterParam.slice(0, idx);
            masterPort = Number(masterParam.slice(idx + 1)) || config.port;
          } else {
            masterHost = masterParam;
          }
        }
        const ps1 = renderBootstrapPs1({
          masterHost,
          masterPort,
          masterToken: config.token,
          masterName: urlObj.searchParams.get('masterName') || config.nodeName,
          targetPort: Number(urlObj.searchParams.get('targetPort') || 3848),
          targetToken: urlObj.searchParams.get('targetToken') || '',
          mountDrive: urlObj.searchParams.get('mountDrive') || '',
        });
        addLog('BOOTSTRAP', 'install.ps1', 200, req.socket?.remoteAddress);
        const b64 = Buffer.from(ps1, 'utf8').toString('base64');
        const asciiLoader = `$__s = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64}'))\r\nInvoke-Expression $__s\r\n`;
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=ascii' });
        return res.end(asciiLoader);
      }
      if (pathname === '/bootstrap/mount-master.bat' && req.method === 'GET') {
        const drive = String(urlObj.searchParams.get('drive') || 'Y').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1) || 'Y';
        const netInfo = getNetworkAddresses();
        const bestHost = netInfo.tailscale[0]?.ip || netInfo.lan[0]?.ip || netInfo.hostname;
        const bat = buildMountBatScript({ nodeName: config.nodeName, host: bestHost, port: config.port, token: config.token, driveLetter: drive });
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end(bat);
      }
      return sendJson(res, 404, { error: 'Not Found' });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  async function handleAgentApi(req, res, urlObj) {
    const pathname = urlObj.pathname;
    if (!checkRemoteAuth(req, urlObj)) {
      addLog(req.method, pathname, 401, req.socket?.remoteAddress);
      return sendJson(res, 401, { error: '访问密钥 Token 无效，请在远程节点面板中核对密钥' });
    }

    const config = getConfig();
    try {
      if (pathname === '/agent/info' && req.method === 'GET') {
        const net = getNetworkAddresses();
        const sys = await getSystemPathsAndDrives();
        addLog('GET', '/agent/info', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, {
          ok: true,
          nodeName: config.nodeName,
          hostname: os.hostname(),
          platform: process.platform,
          allowWrite: config.allowWrite,
          allowTerminal: config.allowTerminal,
          allowAllDrives: config.allowAllDrives,
          clipboardSync: config.clipboardSync,
          peerCount: (config.peers || []).length,
          network: net,
          system: sys,
        });
      }

      if (pathname === '/agent/pair-peer' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const host = String(body.host || '').trim();
        const port = Number(body.port || 3848);
        const token = String(body.token || '').trim();
        if (!host || !token) return sendJson(res, 400, { error: '参数缺失' });
        const peers = (config.peers || []).filter((p) => !(p.host === host && Number(p.port) === port));
        peers.push({ name: String(body.name || host), host, port, token });
        await updateConfig({ ...config, peers, clipboardSync: true });
        addLog('POST', '/agent/pair-peer', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { ok: true, peerCount: peers.length });
      }

      if (pathname === '/agent/pair-callback' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const remoteIp = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
        const host = String(body.host || remoteIp).trim();
        const port = Number(body.port || 3848);
        const token = String(body.token || '').trim();
        const nodeName = String(body.nodeName || host).trim();
        if (!host || !token) return sendJson(res, 400, { error: '回连参数缺失' });

        const peers = (config.peers || []).filter((p) => !(p.host.toLowerCase() === host.toLowerCase() && Number(p.port) === port));
        peers.push({
          name: nodeName,
          host,
          port,
          token,
          installDir: String(body.installDir || ''),
          bundleVersion: String(body.bundleVersion || ''),
        });
        await updateConfig({ ...config, peers, clipboardSync: true });
        syncRemoteToMainDeskCraft({ name: nodeName, host, port, token }).catch(() => {});

        if (body.smbReady && body.smbPassword && Array.isArray(body.smbShares) && body.smbShares.length > 0) {
          mountPeerSmbDrives({
            peerName: nodeName,
            host,
            smbUser: body.smbUser || SMB_USERNAME,
            smbPassword: body.smbPassword,
            shares: body.smbShares,
            removeWebDav: true,
          }).catch(() => {});
        }
        addLog('PAIR-CB', `${nodeName} (${host}:${port})`, 200, remoteIp);
        return sendJson(res, 200, { ok: true, peerCount: peers.length });
      }

      if (pathname === '/agent/smb-info' && req.method === 'GET') {
        const status = await getLocalSmbShares();
        return sendJson(res, 200, {
          ok: true,
          ready: Boolean(status.ready && config.smbPassword),
          nodeName: config.nodeName,
          smbUser: config.smbUser || SMB_USERNAME,
          smbPassword: status.ready ? config.smbPassword : '',
          shares: status.shares,
        });
      }

      if (pathname === '/agent/smb-enable' && req.method === 'POST') {
        const result = await enableLocalSmbSharing({ getSystemPathsAndDrives, getConfig, saveConfig: updateConfig });
        addLog('SMB-ON', `remote req -> ${result.shares.map((s) => s.share).join(',')}`, 200, req.socket?.remoteAddress);
        return sendJson(res, 200, result);
      }

      if (pathname === '/agent/mount-master-smb' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await mountPeerSmbDrives({
          peerName: body.peerName || body.host,
          host: body.host,
          smbUser: body.smbUser || SMB_USERNAME,
          smbPassword: body.smbPassword,
          shares: body.shares || [],
          removeWebDav: true,
        });
        addLog('SMB-MNT', `master ${body.peerName || body.host} -> ${result.mounted.map((m) => m.localDrive + ':').join(',')}`, 200, req.socket?.remoteAddress);
        return sendJson(res, 200, result);
      }

      if (pathname === '/agent/self-update' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await applySelfUpdate({
          agentDir,
          files: body.files || [],
          masterPeer: body.masterPeer || null,
          getConfig,
          saveConfig: updateConfig,
        });
        addLog('SELF-UPD', `v${result.version} (${result.updatedCount} files)`, 200, req.socket?.remoteAddress);
        sendJson(res, 200, result);
        if (body.restart !== false) scheduleSilentHotRestart(agentDir, 700);
        return;
      }

      if (pathname === '/agent/clipboard' && req.method === 'GET') {
        return sendJson(res, 200, { enabled: config.clipboardSync, snapshot: clipboardBridge.getLastSnapshot() });
      }

      if (pathname === '/agent/clipboard' && req.method === 'POST') {
        if (!config.clipboardSync) return sendJson(res, 200, { ok: false, reason: 'clipboard sync paused' });
        const body = await readJsonBody(req);
        const result = clipboardBridge.applyIncoming(body);
        if (result.applied) addLog('←CLIP', `${body.from || 'peer'} (${body.kind})`, 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (pathname === '/agent/terminal/exec' && req.method === 'POST') {
        if (!config.allowTerminal) return sendJson(res, 403, { error: '该远程节点已关闭远程终端权限，请在托盘面板开启' });
        const body = await readJsonBody(req);
        addLog('TERM', String(body.command || '').slice(0, 36), 200, req.socket?.remoteAddress);
        return execRemoteCommand(req, res, body);
      }

      if (pathname === '/agent/terminal/kill' && req.method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, { ok: true, ...killRemoteCommand(body.sessionId || 'default') });
      }

      if (pathname === '/agent/browse' && req.method === 'GET') {
        const data = await agentFs.browseDirectories(urlObj.searchParams.get('path') || '');
        addLog('GET', '/agent/browse', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, data);
      }

      if (pathname === '/agent/scan' && req.method === 'GET') {
        const data = await agentFs.scanDirectory(urlObj.searchParams.get('root') || '', urlObj.searchParams.get('subPath') || '');
        addLog('GET', '/agent/scan', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, data);
      }

      if (pathname === '/agent/deep-search' && req.method === 'GET') {
        const results = await agentFs.deepSearchInRoot(urlObj.searchParams.get('root') || '', {
          q: urlObj.searchParams.get('q') || '',
          category: urlObj.searchParams.get('category') || 'all',
          searchContent: urlObj.searchParams.get('content') === '1',
        });
        addLog('GET', '/agent/deep-search', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { results });
      }

      if (pathname === '/agent/text' && req.method === 'GET') {
        const filePath = urlObj.searchParams.get('path') || '';
        if (!agentFs.isPathAllowed(filePath)) return sendJson(res, 403, { error: '无权访问该路径' });
        const st = await fs.stat(filePath);
        const MAX_BYTES = 2 * 1024 * 1024;
        const readSize = Math.min(st.size, MAX_BYTES);
        const fd = await fs.open(filePath, 'r');
        try {
          const buf = Buffer.alloc(readSize);
          const { bytesRead } = await fd.read(buf, 0, readSize, 0);
          addLog('GET', '/agent/text', 200, req.socket?.remoteAddress);
          return sendJson(res, 200, { content: buf.subarray(0, bytesRead).toString('utf8'), truncated: st.size > MAX_BYTES, size: st.size, mtimeMs: st.mtimeMs });
        } finally {
          await fd.close();
        }
      }

      if (pathname === '/agent/stream' && req.method === 'GET') {
        const filePath = urlObj.searchParams.get('path') || '';
        if (!agentFs.isPathAllowed(filePath) || !existsSync(filePath)) {
          res.writeHead(404);
          return res.end();
        }
        return agentFs.streamFile(req, res, filePath);
      }

      if (pathname === '/agent/write' && req.method === 'POST') {
        if (!config.allowWrite) return sendJson(res, 403, { error: '远程节点当前为只读模式，请在节点面板开启写入权限' });
        const body = await readJsonBody(req);
        if (!agentFs.isPathAllowed(body.targetPath)) return sendJson(res, 403, { error: '无权修改该路径' });
        await fs.writeFile(body.targetPath, String(body.content ?? ''), 'utf8');
        const st = await fs.stat(body.targetPath);
        addLog('POST', '/agent/write', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { ok: true, size: st.size, mtimeMs: st.mtimeMs });
      }

      if (pathname === '/agent/write-binary' && req.method === 'POST') {
        if (!config.allowWrite) return sendJson(res, 403, { error: '远程节点当前为只读模式' });
        const body = await readJsonBody(req);
        if (!agentFs.isPathAllowed(body.targetPath)) return sendJson(res, 403, { error: '无权修改该路径' });
        await fs.writeFile(body.targetPath, Buffer.from(String(body.base64 || ''), 'base64'));
        const st = await fs.stat(body.targetPath);
        addLog('POST', '/agent/write-binary', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { ok: true, size: st.size, mtimeMs: st.mtimeMs });
      }

      if (pathname === '/agent/create' && req.method === 'POST') {
        if (!config.allowWrite) return sendJson(res, 403, { error: '远程节点当前为只读模式' });
        const body = await readJsonBody(req);
        if (!agentFs.isPathAllowed(body.parentDir)) return sendJson(res, 403, { error: '无权在此目录创建文件' });
        let clean = String(body.fileName || '').replace(/[<>:"/\\|?*]/g, '').trim();
        if (!clean) return sendJson(res, 400, { error: '文件名不能为空' });
        if (!path.extname(clean)) clean = `${clean}.txt`;
        const full = path.join(body.parentDir, clean);
        if (existsSync(full)) return sendJson(res, 400, { error: '同名文件已存在' });
        await fs.writeFile(full, String(body.content || ''), 'utf8');
        const st = await fs.stat(full);
        addLog('POST', '/agent/create', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { path: full, name: clean, ext: path.extname(clean).toLowerCase(), size: st.size, mtimeMs: st.mtimeMs });
      }

      if (pathname === '/agent/rename' && req.method === 'POST') {
        if (!config.allowWrite) return sendJson(res, 403, { error: '远程节点当前为只读模式' });
        const body = await readJsonBody(req);
        if (!agentFs.isPathAllowed(body.itemPath)) return sendJson(res, 403, { error: '无权修改该路径' });
        const clean = String(body.newName || '').replace(/[<>:"/\\|?*]/g, '').trim();
        if (!clean) return sendJson(res, 400, { error: '新名称不能为空' });
        const nextPath = path.join(path.dirname(body.itemPath), clean);
        if (existsSync(nextPath)) return sendJson(res, 400, { error: '目标名称已存在' });
        await fs.rename(body.itemPath, nextPath);
        addLog('POST', '/agent/rename', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, { path: nextPath, name: clean });
      }

      if (pathname === '/agent/ssh/status' && req.method === 'GET') {
        if (!config.allowTerminal) {
          return sendJson(res, 403, { error: '远程节点未开启终端访问权限' });
        }
        const ensureKey = urlObj.searchParams.get('ensureKey') !== '0';
        const status = await getLocalSshStatus({ ensureKey });
        const netInfo = getNetworkAddresses();
        return sendJson(res, 200, {
          ok: true,
          nodeName: config.nodeName,
          tailscaleIp: netInfo.tailscale[0]?.ip || netInfo.lan[0]?.ip || netInfo.hostname,
          ...status,
        });
      }

      if (pathname === '/agent/ssh/openssh-zip' && req.method === 'GET') {
        const zipPath = await ensureLocalOpenSshZip();
        if (!zipPath || !existsSync(zipPath)) {
          return sendJson(res, 404, { error: 'OpenSSH 安装包暂未就绪' });
        }
        const buf = await fs.readFile(zipPath);
        res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': buf.length });
        return res.end(buf);
      }

      if (pathname === '/agent/ssh/setup' && req.method === 'POST') {
        if (!config.allowTerminal) {
          return sendJson(res, 403, { error: '远程节点未开启终端访问权限' });
        }
        const body = await readJsonBody(req);
        const result = await enableLocalSshServer({
          peerPublicKey: String(body.peerPublicKey || '').trim(),
          peerAliases: Array.isArray(body.peerAliases) ? body.peerAliases : [],
          peerHost: String(body.peerHost || '').trim(),
          peerUser: String(body.peerUser || '').trim(),
          openSshZipUrl: String(body.openSshZipUrl || '').trim(),
          openSshZipToken: String(body.openSshZipToken || '').trim(),
        });
        addLog('SSH-SETUP', result.alias?.primaryAlias || 'sshd', 200, req.socket?.remoteAddress);
        return sendJson(res, 200, result);
      }

      if (pathname === '/agent/ssh/test' && req.method === 'POST') {
        if (!config.allowTerminal) {
          return sendJson(res, 403, { error: '远程节点未开启终端访问权限' });
        }
        const body = await readJsonBody(req);
        const target = String(body.target || '').trim();
        const result = await testPasswordlessSsh(target);
        return sendJson(res, result.ok ? 200 : 400, result);
      }

      return sendJson(res, 404, { error: 'Not Found' });
    } catch (err) {
      addLog(req.method, pathname, 500, req.socket?.remoteAddress);
      return sendJson(res, 500, { error: err.message });
    }
  }

  return { handleBootstrap, handleAgentApi };
}
