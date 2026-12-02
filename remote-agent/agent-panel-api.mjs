import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { buildMountBatScript } from './webdav.mjs';
import {
  SMB_USERNAME,
  getLocalSmbShares,
  enableLocalSmbSharing,
  disableLocalSmbSharing,
  mountPeerSmbDrives,
} from './smb-mount.mjs';
import {
  buildBundleManifest,
  checkAndPullFromMaster,
  deployOrUpdateTarget,
} from './deploy-sync.mjs';
import {
  getSystemPathsAndDrives,
  getNetworkAddresses,
  setAutoStart,
  isLocalhostRequest,
  readJsonBody,
  sendJson,
  runPowerShell,
} from './agent-fs.mjs';

export function createPanelApiHandler({
  agentDir,
  getConfig,
  updateConfig,
  getCachedSmbStatus,
  getCachedAutoStart,
  setCachedAutoStart,
  clipboardBridge,
  recentLogs,
  addLog,
  restartHttpListener,
}) {
  return async function handlePanelApi(req, res, urlObj) {
    const pathname = urlObj.pathname;
    if (!isLocalhostRequest(req)) {
      return sendJson(res, 403, { error: '仅允许本机访问控制面板 API' });
    }

    try {
      const config = getConfig();

      if (pathname === '/panel-api/status' && req.method === 'GET') {
        const net = getNetworkAddresses();
        const sys = await getSystemPathsAndDrives();
        const autoStart = await getCachedAutoStart(false);
        const manifest = await buildBundleManifest(agentDir);
        const smbStatus = await getCachedSmbStatus(false);
        const driveStats = [];
        for (const d of (sys.drives || ['C:\\']).slice(0, 6)) {
          try {
            const st = await fs.statfs(d);
            const totalGB = Number(((Number(st.blocks) * Number(st.bsize)) / (1024 ** 3)).toFixed(1));
            const freeGB = Number(((Number(st.bavail) * Number(st.bsize)) / (1024 ** 3)).toFixed(1));
            const freePct = totalGB > 0 ? Math.max(0, Math.min(100, Math.round((freeGB / totalGB) * 100))) : 0;
            driveStats.push({ letter: d.replace(/[^A-Za-z]/g, '').toUpperCase(), freeGB, totalGB, freePct });
          } catch {}
        }
        const safeConfig = { ...config, smbPassword: config.smbPassword ? '********' : '' };
        return sendJson(res, 200, {
          config: safeConfig,
          network: net,
          system: sys,
          driveStats,
          autoStart,
          smbStatus,
          pid: process.pid,
          uptimeSeconds: Math.floor(process.uptime()),
          agentDir,
          bundleVersion: manifest.version,
          bundleFileCount: manifest.fileCount,
          lastClipboard: clipboardBridge.getLastSnapshot(),
          logs: recentLogs,
        });
      }

      if (pathname === '/panel-api/smb-enable' && req.method === 'POST') {
        const result = await enableLocalSmbSharing({
          getSystemPathsAndDrives,
          getConfig,
          saveConfig: updateConfig,
        });
        await getCachedSmbStatus(true);
        addLog('SMB-ON', result.shares.map((s) => s.share).join(','), 200, '127.0.0.1');
        return sendJson(res, 200, result);
      }

      if (pathname === '/panel-api/smb-disable' && req.method === 'POST') {
        const result = await disableLocalSmbSharing({ getConfig, saveConfig: updateConfig });
        await getCachedSmbStatus(true);
        addLog('SMB-OFF', 'DC_*', 200, '127.0.0.1');
        return sendJson(res, 200, result);
      }

      if (pathname === '/panel-api/mount-peer-smb' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const peerHost = String(body.host || '').trim();
        const peers = Array.isArray(config.peers) ? config.peers : [];
        const peer = peerHost
          ? peers.find((p) => p.host.toLowerCase() === peerHost.toLowerCase() || (p.name && p.name.toLowerCase() === peerHost.toLowerCase()))
          : peers[0];
        if (!peer) {
          return sendJson(res, 400, { error: '当前没有已配对的远程电脑，请先连接或部署对方电脑' });
        }

        const smbInfoRes = await fetch(`http://${peer.host}:${peer.port || 3848}/agent/smb-info`, {
          headers: { 'X-Agent-Token': peer.token },
        });
        let smbInfo = await smbInfoRes.json().catch(() => ({}));
        if (!smbInfo.ready || !smbInfo.smbPassword) {
          if (body.autoEnablePeer !== false) {
            const enRes = await fetch(`http://${peer.host}:${peer.port || 3848}/agent/smb-enable`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Agent-Token': peer.token },
              body: '{}',
            });
            const enData = await enRes.json().catch(() => ({}));
            if (enRes.ok && enData.ok) {
              const retryRes = await fetch(`http://${peer.host}:${peer.port || 3848}/agent/smb-info`, {
                headers: { 'X-Agent-Token': peer.token },
              });
              smbInfo = await retryRes.json().catch(() => ({}));
            } else {
              return sendJson(res, 400, {
                error: enData.error || `请先在对方电脑 (${peer.name || peer.host}) 上点击一次「开启本机 SMB 共享」授权`,
              });
            }
          } else {
            return sendJson(res, 400, { error: `对方 (${peer.name || peer.host}) 尚未开启 SMB 共享` });
          }
        }

        const localMount = await mountPeerSmbDrives({
          peerName: smbInfo.nodeName || peer.name || peer.host,
          host: peer.host,
          smbUser: smbInfo.smbUser,
          smbPassword: smbInfo.smbPassword,
          shares: smbInfo.shares,
          removeWebDav: true,
        });
        addLog('SMB-MNT', `${peer.name || peer.host} -> ${localMount.mounted.map((m) => m.localDrive + ':').join(',')}`, 200, '127.0.0.1');

        let mutualMounted = null;
        if (body.mutual !== false) {
          const mySmb = await getLocalSmbShares();
          const curCfg = getConfig();
          if (mySmb.ready && curCfg.smbPassword) {
            const netInfo = getNetworkAddresses();
            const myHost = netInfo.tailscale[0]?.ip || netInfo.lan[0]?.ip || netInfo.hostname;
            try {
              const revRes = await fetch(`http://${peer.host}:${peer.port || 3848}/agent/mount-master-smb`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Agent-Token': peer.token },
                body: JSON.stringify({
                  peerName: curCfg.nodeName,
                  host: myHost,
                  smbUser: curCfg.smbUser || SMB_USERNAME,
                  smbPassword: curCfg.smbPassword,
                  shares: mySmb.shares,
                }),
              });
              if (revRes.ok) mutualMounted = await revRes.json().catch(() => null);
            } catch {}
          }
        }

        return sendJson(res, 200, {
          ...localMount,
          mutualMounted,
          message: mutualMounted?.ok ? `${localMount.message}；对端也已双向挂载本机硬盘！` : localMount.message,
        });
      }

      if (pathname === '/panel-api/deploy-target' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const result = await deployOrUpdateTarget({
          agentDir,
          rawTarget: body.target || body.host || '',
          sshUserOverride: body.sshUser || '',
          targetPortOverride: Number(body.port || 3848),
          targetTokenOverride: body.token || '',
          mountAsDrive: body.mountDrive || '',
          getConfig,
          saveConfig: updateConfig,
          getNetworkAddresses,
          getSystemPathsAndDrives,
          onLog: addLog,
        });
        return sendJson(res, 200, result);
      }

      if (pathname === '/panel-api/push-all-updates' && req.method === 'POST') {
        const peers = Array.isArray(config.peers) ? [...config.peers] : [];
        if (peers.length === 0) {
          return sendJson(res, 400, { error: '当前暂无已配对的远程电脑，请先填入目标 Tailscale 地址部署一次' });
        }
        const results = [];
        for (const p of peers) {
          try {
            const r = await deployOrUpdateTarget({
              agentDir,
              rawTarget: `${p.host}:${p.port || 3848}`,
              targetTokenOverride: p.token || '',
              getConfig,
              saveConfig: updateConfig,
              getNetworkAddresses,
              getSystemPathsAndDrives,
              onLog: addLog,
            });
            results.push({ name: p.name || p.host, host: p.host, ok: r.ok && r.mode !== 'bootstrap-needed', mode: r.mode, message: r.message });
          } catch (err) {
            results.push({ name: p.name || p.host, host: p.host, ok: false, message: err.message });
          }
        }
        const okCount = results.filter((x) => x.ok).length;
        return sendJson(res, 200, {
          ok: okCount > 0,
          okCount,
          total: results.length,
          results,
          message: `已推送更新：${okCount}/${results.length} 台在线电脑更新完成并重启`,
        });
      }

      if (pathname === '/panel-api/pull-update' && req.method === 'POST') {
        const result = await checkAndPullFromMaster({
          agentDir,
          getConfig,
          saveConfig: updateConfig,
          onLog: addLog,
          autoRestart: true,
        });
        return sendJson(res, 200, result);
      }

      if (pathname === '/panel-api/bootstrap-command' && req.method === 'GET') {
        const net = getNetworkAddresses();
        const masterHost = net.tailscale[0]?.ip || net.lan[0]?.ip || net.hostname;
        const manifest = await buildBundleManifest(agentDir);
        const mountDrive = String(urlObj.searchParams.get('mountDrive') || '').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1);
        const qs = new URLSearchParams({ t: config.token, master: `${masterHost}:${config.port}`, masterName: config.nodeName });
        if (mountDrive) qs.set('mountDrive', mountDrive);
        const bootstrapUrl = `http://${masterHost}:${config.port}/bootstrap/install.ps1?${qs.toString()}`;
        return sendJson(res, 200, { ok: true, bundleVersion: manifest.version, bootstrapUrl, oneLineCmd: `irm "${bootstrapUrl}" | iex` });
      }

      if (pathname === '/panel-api/config' && req.method === 'PUT') {
        const body = await readJsonBody(req);
        const portChanged = Number(body.port || config.port) !== config.port || (body.bindHost && body.bindHost !== config.bindHost);
        const nextCfg = await updateConfig({
          ...config,
          nodeName: String(body.nodeName || config.nodeName).trim() || os.hostname(),
          port: Math.max(1024, Math.min(65535, Number(body.port || config.port))),
          bindHost: String(body.bindHost || config.bindHost).trim() || '0.0.0.0',
          token: String(body.token || config.token).trim() || config.token,
          allowWrite: body.allowWrite !== undefined ? Boolean(body.allowWrite) : config.allowWrite,
          allowTerminal: body.allowTerminal !== undefined ? Boolean(body.allowTerminal) : config.allowTerminal,
          allowAllDrives: body.allowAllDrives !== undefined ? Boolean(body.allowAllDrives) : config.allowAllDrives,
          webdavEnabled: body.webdavEnabled !== undefined ? Boolean(body.webdavEnabled) : config.webdavEnabled,
          clipboardSync: body.clipboardSync !== undefined ? Boolean(body.clipboardSync) : config.clipboardSync,
          allowedRoots: Array.isArray(body.allowedRoots) ? body.allowedRoots.filter(Boolean) : config.allowedRoots,
        });
        sendJson(res, 200, { ok: true, config: nextCfg, restarting: portChanged });
        if (portChanged) setTimeout(() => restartHttpListener(), 300);
        return;
      }

      if (pathname === '/panel-api/export-mount-bat' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const drive = String(body.drive || 'Y').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1) || 'Y';
        const net = getNetworkAddresses();
        const sys = await getSystemPathsAndDrives();
        const bestHost = body.host || net.tailscale[0]?.ip || net.lan[0]?.ip || net.hostname;
        const safeNode = String(config.nodeName || os.hostname()).replace(/[<>:"/\\|?*]/g, '_');
        const batContent = buildMountBatScript({ nodeName: config.nodeName, host: bestHost, port: config.port, token: config.token, driveLetter: drive });
        const outDir = sys.desktop && existsSync(sys.desktop) ? sys.desktop : agentDir;
        const outFile = path.join(outDir, `挂载_${safeNode}_为${drive}盘.bat`);
        await fs.writeFile(outFile, batContent, 'utf8');
        return sendJson(res, 200, { ok: true, filePath: outFile, davUrl: `http://${bestHost}:${config.port}/dav` });
      }

      if (pathname === '/panel-api/mount-peer' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const drive = String(body.drive || 'Y').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1) || 'Y';
        const peerHost = String(body.host || '').trim();
        const peers = Array.isArray(config.peers) ? config.peers : [];
        const peer = peerHost
          ? peers.find((p) => p.host.toLowerCase() === peerHost.toLowerCase() || (p.name && p.name.toLowerCase() === peerHost.toLowerCase()))
          : peers[0];
        if (!peer) return sendJson(res, 400, { error: '当前没有已配对的远程电脑，请先连接或部署对方电脑' });
        const batContent = buildMountBatScript({ nodeName: peer.name || peer.host, host: peer.host, port: peer.port || 3848, token: peer.token, driveLetter: drive });
        const tmpBat = path.join(os.tmpdir(), `dc-webdav-${crypto.randomBytes(4).toString('hex')}.bat`);
        await fs.writeFile(tmpBat, batContent, 'utf8');
        if (body.runNow !== false) {
          const escFile = tmpBat.replace(/'/g, "''");
          runPowerShell(`Start-Process -FilePath 'cmd.exe' -ArgumentList '/c "${escFile}"' -Wait; Remove-Item '${escFile}' -Force -ErrorAction SilentlyContinue`, 90000).catch(() => {});
        }
        return sendJson(res, 200, { ok: true, peerName: peer.name || peer.host, host: peer.host, drive, message: `正在后台挂载 ${peer.name || peer.host} 为本机 ${drive}:\\（不生成桌面脚本）` });
      }

      if (pathname === '/panel-api/mount-script' && req.method === 'GET') {
        const drive = String(urlObj.searchParams.get('drive') || 'Y').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1) || 'Y';
        const net = getNetworkAddresses();
        const bestHost = net.tailscale[0]?.ip || net.lan[0]?.ip || net.hostname;
        const safeNode = String(config.nodeName || os.hostname()).replace(/[<>:"/\\|?*]/g, '_');
        const batContent = buildMountBatScript({ nodeName: config.nodeName, host: bestHost, port: config.port, token: config.token, driveLetter: drive });
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`挂载_${safeNode}_为${drive}盘.bat`)}`,
        });
        return res.end(batContent);
      }

      if (pathname === '/panel-api/peers' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const host = String(body.host || '').trim();
        const port = Number(body.port || 3848);
        const token = String(body.token || '').trim();
        if (!host || !token) return sendJson(res, 400, { error: '请填写对端主机与密钥' });

        const infoRes = await fetch(`http://${host}:${port}/agent/info`, { headers: { 'X-Agent-Token': token } });
        const infoData = await infoRes.json().catch(() => ({}));
        if (!infoRes.ok) return sendJson(res, 400, { error: infoData.error || '无法连接对端节点' });

        const peerName = String(body.name || infoData.nodeName || host).trim();
        const peers = (config.peers || []).filter((p) => !(p.host === host && Number(p.port) === port));
        peers.push({ name: peerName, host, port, token });
        const nextCfg = await updateConfig({ ...config, peers, clipboardSync: true });

        const net = getNetworkAddresses();
        const myHost = net.tailscale[0]?.ip || net.lan[0]?.ip || net.hostname;
        if (body.mutual !== false && myHost) {
          fetch(`http://${host}:${port}/agent/pair-peer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Agent-Token': token },
            body: JSON.stringify({ name: nextCfg.nodeName, host: myHost, port: nextCfg.port, token: nextCfg.token }),
          }).catch(() => {});
        }
        return sendJson(res, 200, { ok: true, peers: nextCfg.peers, peerInfo: infoData });
      }

      if (pathname === '/panel-api/peers' && req.method === 'DELETE') {
        const host = urlObj.searchParams.get('host') || '';
        const nextCfg = await updateConfig({ ...config, peers: (config.peers || []).filter((p) => p.host !== host) });
        return sendJson(res, 200, { ok: true, peers: nextCfg.peers });
      }

      if (pathname === '/panel-api/regenerate-token' && req.method === 'POST') {
        const nextCfg = await updateConfig({ ...config, token: crypto.randomBytes(18).toString('base64url') });
        return sendJson(res, 200, { ok: true, token: nextCfg.token });
      }

      if (pathname === '/panel-api/autostart' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const autoStart = await setAutoStart(agentDir, Boolean(body.enabled));
        setCachedAutoStart(autoStart);
        return sendJson(res, 200, { ok: true, autoStart });
      }

      if (pathname === '/panel-api/shutdown' && req.method === 'POST') {
        sendJson(res, 200, { ok: true });
        setTimeout(() => process.exit(0), 250);
        return;
      }

      return sendJson(res, 404, { error: 'Not Found' });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  };
}
