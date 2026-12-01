/**
 * DeskCraft Remote Agent — One-Click Tailscale Deploy, Auto-Bootstrap & Live Self-Update Engine
 * Zero external dependencies. Installs cleanly into target PC's `Documents\DeskCraft-Remote-Agent`.
 *
 * Supports 3 seamless paths when you enter a target Tailscale address:
 *   1. Direct Push Update (2s, zero SSH): If target already runs DeskCraft Agent, pushes all latest
 *      files directly via POST /agent/self-update and hot-restarts target's tray + engine silently.
 *   2. Zero-Touch SSH / Tailscale SSH Install: If target has SSH (port 22) open, pushes the live
 *      bootstrapper directly via SSH into `Documents\DeskCraft-Remote-Agent`, sets auto-start,
 *      pairs bidirectional clipboard & calls back master PC automatically.
 *   3. First-Time Universal Bootstrap: If target is a fresh Windows PC without SSH yet, generates a
 *      1-line PowerShell command (plus a clickable .bat on Desktop) served live from this PC. Running
 *      it ONCE installs into `Documents\DeskCraft-Remote-Agent` and pairs automatically — every future
 *      update after that is 1-click remote push OR automatic pull-on-startup!
 */
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ALLOWED_SYNC_EXTS = new Set(['.mjs', '.ps1', '.bat', '.vbs', '.md']);
const EXCLUDED_FILES = new Set(['agent-config.json', 'package-lock.json']);

export function isAllowedSyncFile(fileName) {
  if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
    return false;
  }
  const lower = fileName.toLowerCase();
  if (EXCLUDED_FILES.has(lower) || lower.endsWith('.tmp') || lower.endsWith('.log')) return false;
  // Never sync generated per-host mount / bootstrap scripts back and forth!
  if (fileName.startsWith('挂载') || fileName.startsWith('首次一键安装')) return false;
  const ext = path.extname(lower);
  return ALLOWED_SYNC_EXTS.has(ext);
}

/**
 * Scan current agent directory and compute manifest + combined bundle version hash.
 */
export async function buildBundleManifest(agentDir) {
  const entries = await fs.readdir(agentDir, { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    if (!isAllowedSyncFile(e.name)) continue;
    const full = path.join(agentDir, e.name);
    const buf = await fs.readFile(full);
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    files.push({
      name: e.name,
      size: buf.length,
      sha256,
    });
  }
  files.sort((a, b) => a.name.localeCompare(b.name));
  const versionHash = crypto
    .createHash('sha256')
    .update(files.map((f) => `${f.name}:${f.sha256}`).join('\n'))
    .digest('hex')
    .slice(0, 10);

  return {
    version: versionHash,
    fileCount: files.length,
    files,
  };
}

/**
 * Pack all managed agent files into base64 array for direct push over HTTP.
 */
export async function packBundleFiles(agentDir) {
  const manifest = await buildBundleManifest(agentDir);
  const packed = [];
  for (const f of manifest.files) {
    const buf = await fs.readFile(path.join(agentDir, f.name));
    packed.push({
      name: f.name,
      sha256: f.sha256,
      contentBase64: buf.toString('base64'),
    });
  }
  return { version: manifest.version, files: packed };
}

/**
 * Quick TCP port reachability probe.
 */
export function probeTcpPort(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch {}
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    try {
      socket.connect(Number(port), String(host));
    } catch {
      finish(false);
    }
  });
}

/**
 * Parse target input like "harness", "100.88.1.2", "100.88.1.2:3848", "tanyu@harness", "tanyu@100.88.1.2:3848"
 */
export function parseTargetAddress(rawInput, defaultPort = 3848) {
  const clean = String(rawInput || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (!clean) return { sshUser: '', host: '', port: defaultPort };
  let sshUser = '';
  let hostPort = clean;
  if (clean.includes('@')) {
    const idx = clean.indexOf('@');
    sshUser = clean.slice(0, idx).trim();
    hostPort = clean.slice(idx + 1).trim();
  }
  let host = hostPort;
  let port = Number(defaultPort || 3848);
  const colonIdx = hostPort.lastIndexOf(':');
  if (colonIdx !== -1 && !hostPort.includes(']')) {
    const maybePort = Number(hostPort.slice(colonIdx + 1));
    if (maybePort >= 1 && maybePort <= 65535) {
      host = hostPort.slice(0, colonIdx).trim();
      port = maybePort;
    }
  }
  return { sshUser, host, port };
}

/**
 * Generate the live PowerShell installer/updater script served at /bootstrap/install.ps1.
 * Installs cleanly into: [Environment]::GetFolderPath('MyDocuments')\DeskCraft-Remote-Agent
 */
export function renderBootstrapPs1({
  masterHost,
  masterPort,
  masterToken,
  masterName,
  targetPort = 3848,
  targetToken = '',
  mountDrive = '',
}) {
  const baseUrl = `http://${masterHost}:${masterPort}`;
  const esc = (s) => String(s || '').replace(/'/g, "''");
  const cleanDrive = String(mountDrive || '').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1);

  return `# DeskCraft Remote Agent — One-Click Auto Installer & Updater
# Installs into Documents\\DeskCraft-Remote-Agent, enables auto-start, pairs clipboard & files automatically.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$masterBase = '${esc(baseUrl)}'
$masterHost = '${esc(masterHost)}'
$masterPort = ${Number(masterPort || 3848)}
$masterToken = '${esc(masterToken)}'
$masterName = '${esc(masterName)}'
$targetPort = ${Number(targetPort || 3848)}
$presetToken = '${esc(targetToken)}'
$mountDrive = '${esc(cleanDrive)}'

Write-Host ''
Write-Host '============================================================' -ForegroundColor Cyan
Write-Host '  拾境 DeskCraft · 远程协同节点一键部署与自动配对' -ForegroundColor Cyan
Write-Host "  主控电脑: $masterName ($masterBase)" -ForegroundColor Gray
Write-Host '============================================================' -ForegroundColor Cyan

# 1. Resolve Documents\DeskCraft-Remote-Agent
$docsDir = [Environment]::GetFolderPath('MyDocuments')
if (-not $docsDir) { $docsDir = Join-Path $env:USERPROFILE 'Documents' }
$installDir = Join-Path $docsDir 'DeskCraft-Remote-Agent'
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
Write-Host "[1/6] 安装目录: $installDir" -ForegroundColor Yellow

# 2. Ensure Node.js is available
$nodeExe = (Get-Command node -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1)
if (-not $nodeExe) {
  foreach ($cand in @('C:\\Program Files\\nodejs\\node.exe', 'C:\\Program Files (x86)\\nodejs\\node.exe', "$env:LOCALAPPDATA\\Programs\\nodejs\\node.exe")) {
    if (Test-Path $cand) {
      $nodeExe = $cand
      $env:Path = "$(Split-Path $cand -Parent);$env:Path"
      break
    }
  }
}
if (-not $nodeExe) {
  Write-Host '[2/6] 未检测到 Node.js，正在尝试通过 winget 自动安装 Node.js LTS...' -ForegroundColor Yellow
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent | Out-Null
    $env:Path = "C:\\Program Files\\nodejs;$env:Path"
    $nodeExe = (Get-Command node -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1)
  }
  if (-not $nodeExe -and (Test-Path 'C:\\Program Files\\nodejs\\node.exe')) {
    $nodeExe = 'C:\\Program Files\\nodejs\\node.exe'
  }
  if (-not $nodeExe) {
    throw '本机未安装 Node.js，请先安装 Node.js LTS (https://nodejs.org) 后重试。'
  }
}
Write-Host "[2/6] Node.js 已就绪: $nodeExe" -ForegroundColor Green

# 3. Stop any previous running DeskCraft Remote Agent tray / node process cleanly
Write-Host '[3/6] 正在停止旧版节点进程（如有）...' -ForegroundColor Yellow
try {
  Get-CimInstance Win32_Process | Where-Object {
    ($_.CommandLine -like '*deskcraft-agent.mjs*') -or ($_.CommandLine -like '*tray-host.ps1*')
  } | ForEach-Object {
    if ($_.ProcessId -ne $PID) {
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
  }
  Start-Sleep -Milliseconds 500
} catch {}

# 4. Download latest bundle files from Master PC (explicit UTF-8 WebClient avoids PS 5.1 JSON mojibake!)
Write-Host '[4/6] 正在从主电脑拉取最新节点程序...' -ForegroundColor Yellow
$headers = @{ 'X-Agent-Token' = $masterToken }
$wc = New-Object System.Net.WebClient
$wc.Encoding = [System.Text.Encoding]::UTF8
$wc.Headers.Add('X-Agent-Token', $masterToken)
$manifestRaw = $wc.DownloadString("$masterBase/bootstrap/manifest.json")
$manifest = $manifestRaw | ConvertFrom-Json
foreach ($f in $manifest.files) {
  $fileName = [string]$f.name
  $destPath = Join-Path $installDir $fileName
  $encName = [Uri]::EscapeDataString($fileName)
  $fileWc = New-Object System.Net.WebClient
  $fileWc.Headers.Add('X-Agent-Token', $masterToken)
  $fileWc.DownloadFile("$masterBase/bootstrap/file?name=$encName", $destPath)
  $fileWc.Dispose()
}
$wc.Dispose()
Write-Host "      已同步 $($manifest.fileCount) 个文件 (版本 $($manifest.version))" -ForegroundColor Green

# 5. Write / merge agent-config.json (preserves existing token/name, adds master peer & updateSource)
$cfgPath = Join-Path $installDir 'agent-config.json'
$cfg = $null
if (Test-Path $cfgPath) {
  try { $cfg = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $cfg = $null }
}

$genToken = {
  $bytes = New-Object byte[] 18
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return ([Convert]::ToBase64String($bytes) -replace '\\+','-' -replace '/','_' -replace '=','')
}

$finalName = if ($cfg -and $cfg.nodeName) { [string]$cfg.nodeName } else { $env:COMPUTERNAME }
$finalPort = if ($cfg -and $cfg.port) { [int]$cfg.port } else { $targetPort }
$finalToken = if ($cfg -and $cfg.token) { [string]$cfg.token } elseif ($presetToken) { $presetToken } else { & $genToken }

$existingPeers = @()
if ($cfg -and $cfg.peers) {
  foreach ($p in $cfg.peers) {
    if ($p.host -ne $masterHost -or [int]$p.port -ne $masterPort) {
      $existingPeers += [ordered]@{ name = [string]$p.name; host = [string]$p.host; port = [int]$p.port; token = [string]$p.token }
    }
  }
}
$existingPeers += [ordered]@{
  name = $masterName
  host = $masterHost
  port = $masterPort
  token = $masterToken
}

$newCfg = [ordered]@{
  nodeName = $finalName
  port = $finalPort
  bindHost = '0.0.0.0'
  token = $finalToken
  allowWrite = $true
  allowTerminal = $true
  allowAllDrives = $true
  webdavEnabled = $true
  allowedRoots = @()
  clipboardSync = $true
  autoSyncFromMaster = $true
  updateSource = [ordered]@{
    name = $masterName
    host = $masterHost
    port = $masterPort
    token = $masterToken
  }
  peers = $existingPeers
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($cfgPath, ($newCfg | ConvertTo-Json -Depth 6), $utf8NoBom)

# Register Windows HKCU Auto-Start
$vbsPath = Join-Path $installDir '静默启动（无黑框）.vbs'
Set-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -Name 'DeskCraftRemoteAgent' -Value "wscript.exe \`"$vbsPath\`""

Write-Host '[5/6] 已写入配置并开启开机后台静默自启，正在启动托盘节点...' -ForegroundColor Yellow
Start-Process -FilePath 'wscript.exe' -ArgumentList "\`"$vbsPath\`"" -WorkingDirectory $installDir
Start-Sleep -Milliseconds 2200

# 5.5 Optional one-time SMB High-Speed Full-Disk Sharing setup (real capacity + bypasses Clash proxy!)
$smbReady = $false
$smbUser = 'DeskCraftSMB'
$smbPassword = ''
$smbShares = @()
if ($mountDrive) {
  Write-Host '[5.5/6] 正在开启本机 SMB 极速整盘共享（如需授权请在弹出窗口点「是」）...' -ForegroundColor Cyan
  try {
    $smbEn = Invoke-RestMethod -Uri "http://127.0.0.1:$finalPort/panel-api/smb-enable" -Method POST -ContentType 'application/json' -Body '{}' -TimeoutSec 90
    if ($smbEn -and $smbEn.ok) {
      $smbInfoLocal = Invoke-RestMethod -Uri "http://127.0.0.1:$finalPort/agent/smb-info" -Headers @{ 'X-Agent-Token' = $finalToken } -TimeoutSec 10
      if ($smbInfoLocal -and $smbInfoLocal.ready) {
        $smbReady = $true
        $smbUser = [string]$smbInfoLocal.smbUser
        $smbPassword = [string]$smbInfoLocal.smbPassword
        $smbShares = @($smbInfoLocal.shares)
        Write-Host "      ✓ 本机 SMB 整盘共享已就绪：$((($smbShares | ForEach-Object { $_.letter + ':' }) -join ' / '))" -ForegroundColor Green
      }
    }
  } catch {
    Write-Host "      SMB 共享暂未开启（稍后可在托盘面板一键开启）：$($_.Exception.Message)" -ForegroundColor DarkYellow
  }
}

# 6. Detect own Tailscale / LAN IP and callback Master PC to complete mutual connection!
$myIp = ''
try {
  $tsIp = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
    $_.IPAddress -match '^100\\.(6[4-9]|[7-9]\\d|1[01]\\d|12[0-7])\\.'
  } | Select-Object -ExpandProperty IPAddress -First 1
  if ($tsIp) { $myIp = $tsIp }
} catch {}
if (-not $myIp) {
  try {
    $lanIp = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
      $_.IPAddress -notmatch '^(127\\.|169\\.254\\.)'
    } | Select-Object -ExpandProperty IPAddress -First 1
    if ($lanIp) { $myIp = $lanIp }
  } catch {}
}
if (-not $myIp) { $myIp = $env:COMPUTERNAME }

$callbackBody = @{
  nodeName = $finalName
  host = $myIp
  port = $finalPort
  token = $finalToken
  installDir = $installDir
  bundleVersion = $manifest.version
  smbReady = $smbReady
  smbUser = $smbUser
  smbPassword = $smbPassword
  smbShares = $smbShares
} | ConvertTo-Json -Depth 5 -Compress

try {
  Invoke-RestMethod -Uri "$masterBase/agent/pair-callback" -Method POST -Headers $headers -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($callbackBody)) -TimeoutSec 10 | Out-Null
  Write-Host "[6/6] ✓ 已自动回连主电脑 $masterName，双向文件/剪贴板/终端/盘符已全部打通！" -ForegroundColor Green
} catch {
  Write-Host "[6/6] 节点已启动，回连通知失败（可手动粘贴连接串）：$($_.Exception.Message)" -ForegroundColor DarkYellow
}

if ($mountDrive) {
  Write-Host "[附加] 正在优先通过 SMB 3.1.1 极速挂载主电脑 $masterName 的全部硬盘..." -ForegroundColor Cyan
  $smbMounted = $false
  try {
    $mBody = @{ host = $masterHost; autoEnablePeer = $false; mutual = $false } | ConvertTo-Json -Compress
    $mRes = Invoke-RestMethod -Uri "http://127.0.0.1:$finalPort/panel-api/mount-peer-smb" -Method POST -ContentType 'application/json' -Body $mBody -TimeoutSec 35
    if ($mRes -and $mRes.ok) {
      $smbMounted = $true
      Write-Host "      ✓ $($mRes.message)" -ForegroundColor Green
    }
  } catch {}
  if (-not $smbMounted) {
    Write-Host "      主电脑尚未开启 SMB 共享，自动回退为 WebDAV 挂载 $($mountDrive): 盘..." -ForegroundColor DarkYellow
    try {
      $desktopDir = [Environment]::GetFolderPath('Desktop')
      if (-not $desktopDir) { $desktopDir = $installDir }
      $batPath = Join-Path $desktopDir "挂载主电脑_为$($mountDrive)盘.bat"
      $mwc = New-Object System.Net.WebClient
      $mwc.Headers.Add('X-Agent-Token', $masterToken)
      $mwc.DownloadFile("$masterBase/bootstrap/mount-master.bat?drive=$mountDrive", $batPath)
      $mwc.Dispose()
      Start-Process -FilePath 'cmd.exe' -ArgumentList "/c \`"$batPath\`"" -Wait
    } catch {
      Write-Host "      自动挂载提示：$($_.Exception.Message)" -ForegroundColor DarkYellow
    }
  }
}

Write-Host ''
Write-Host "✓ 部署完成！安装目录: $installDir" -ForegroundColor Green
Write-Host "✓ 以后主电脑更新后可一键远程推送更新，也可自动静默同步，无需再手动操作。" -ForegroundColor Green
`;
}

/**
 * Generate a 1-click clickable .bat wrapper for first-time setup on a fresh Windows PC without SSH.
 */
export function renderBootstrapBat({ masterName, bootstrapUrl }) {
  return `@echo off
chcp 65001 >nul
title 拾境 DeskCraft · 一键部署并连接到 ${masterName}
echo ============================================================
echo   正在从主电脑 (${masterName}) 自动下载并安装拾境远程节点
echo   安装位置: 文档\\DeskCraft-Remote-Agent
echo   安装完成后会自动配对并常驻右下角托盘，后续更新自动同步！
echo ============================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm '${bootstrapUrl}' | iex"
if errorlevel 1 (
  echo.
  echo [部署遇到问题] 请检查本机 Tailscale 是否已连通主电脑。
  pause
  exit /b 1
)
timeout /t 3 >nul
exit /b 0
`;
}

/**
 * Apply incoming self-update files cleanly to agentDir & trigger detached silent hot-restart.
 */
export async function applySelfUpdate({ agentDir, files, masterPeer, getConfig, saveConfig }) {
  if (existsSync(path.join(agentDir, '..', '.git'))) {
    throw new Error('当前电脑为主控开发源仓库，已开启保护禁止被从节点反向覆盖');
  }
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error('更新文件列表为空');
  }

  let updatedCount = 0;
  for (const f of files) {
    const fileName = String(f?.name || '').trim();
    if (!isAllowedSyncFile(fileName)) continue;
    const buf = Buffer.from(String(f.contentBase64 || ''), 'base64');
    const dest = path.join(agentDir, fileName);
    const tmp = `${dest}.upd.tmp`;
    await fs.writeFile(tmp, buf);
    await fs.rename(tmp, dest);
    updatedCount += 1;
  }

  const cfg = getConfig();
  let nextPeers = Array.isArray(cfg.peers) ? [...cfg.peers] : [];
  let nextUpdateSource = cfg.updateSource || null;

  if (masterPeer?.host && masterPeer?.token) {
    const mHost = String(masterPeer.host).trim();
    const mPort = Number(masterPeer.port || 3848);
    const mName = String(masterPeer.name || mHost).trim();
    const mToken = String(masterPeer.token).trim();
    nextPeers = nextPeers.filter((p) => !(p.host === mHost && Number(p.port) === mPort));
    nextPeers.push({ name: mName, host: mHost, port: mPort, token: mToken });
    nextUpdateSource = { name: mName, host: mHost, port: mPort, token: mToken };
  }

  const saved = await saveConfig({
    ...cfg,
    peers: nextPeers,
    updateSource: nextUpdateSource,
    autoSyncFromMaster: cfg.autoSyncFromMaster !== false,
    clipboardSync: true,
    webdavEnabled: cfg.webdavEnabled !== false,
  });

  const manifest = await buildBundleManifest(agentDir);
  return {
    ok: true,
    updatedCount,
    version: manifest.version,
    installDir: agentDir,
    nodeName: saved.nodeName,
    port: saved.port,
    token: saved.token,
  };
}

/**
 * Spawn a detached PowerShell restarter so both tray-host.ps1 AND deskcraft-agent.mjs
 * reload the freshly updated code silently with zero popup windows!
 */
export function scheduleSilentHotRestart(agentDir, delayMs = 700) {
  const trayScript = path.join(agentDir, 'tray-host.ps1');
  const nodePid = process.pid;
  const trayPid = Number(process.env.DESKCRAFT_TRAY_PID || 0);
  const waitSec = Math.max(1, Math.ceil(Number(delayMs || 700) / 1000));

  const killParts = [`taskkill /F /PID ${nodePid} >nul 2>&1`];
  if (trayPid > 0) killParts.push(`taskkill /F /PID ${trayPid} >nul 2>&1`);

  const cmdLine = [
    `ping 127.0.0.1 -n ${waitSec + 1} >nul`,
    ...killParts,
    'ping 127.0.0.1 -n 2 >nul',
    `start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${trayScript}" --silent --replace`,
  ].join(' & ');

  const child = spawn('cmd.exe', ['/c', cmdLine], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
}

/**
 * Best-effort notification to local DeskCraft Main Backend (http://127.0.0.1:3001)
 * so any paired / deployed target PC automatically appears in DeskCraft's Remote PC list!
 */
export async function syncRemoteToMainDeskCraft({ name, host, port = 3848, token }) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch('http://127.0.0.1:3001/api/remotes/auto-pair', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, host, port, token }),
      });
      return res.ok;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}

/**
 * Pull latest updates from config.updateSource if master has a newer bundle hash.
 */
export async function checkAndPullFromMaster({ agentDir, getConfig, saveConfig, onLog, autoRestart = true }) {
  const cfg = getConfig();
  const src = cfg.updateSource;
  if (!src?.host || !src?.token) {
    return { checked: false, updated: false, reason: '未配置主电脑更新源' };
  }
  const baseUrl = `http://${src.host}:${src.port || 3848}`;
  const headers = { 'X-Agent-Token': src.token };

  const localManifest = await buildBundleManifest(agentDir);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  let remoteManifest;
  try {
    const res = await fetch(`${baseUrl}/bootstrap/manifest.json`, { headers, signal: controller.signal });
    if (!res.ok) return { checked: false, updated: false, reason: `主电脑返回 ${res.status}` };
    remoteManifest = await res.json();
  } catch (err) {
    return { checked: false, updated: false, reason: err.message };
  } finally {
    clearTimeout(timer);
  }

  if (!remoteManifest?.version || remoteManifest.version === localManifest.version) {
    return { checked: true, updated: false, version: localManifest.version, message: '当前已是最新版本' };
  }

  const downloaded = [];
  for (const f of remoteManifest.files || []) {
    if (!isAllowedSyncFile(f.name)) continue;
    const fRes = await fetch(`${baseUrl}/bootstrap/file?name=${encodeURIComponent(f.name)}`, { headers });
    if (!fRes.ok) throw new Error(`拉取文件 ${f.name} 失败 (${fRes.status})`);
    const ab = await fRes.arrayBuffer();
    downloaded.push({ name: f.name, contentBase64: Buffer.from(ab).toString('base64') });
  }

  const applied = await applySelfUpdate({
    agentDir,
    files: downloaded,
    masterPeer: src,
    getConfig,
    saveConfig,
  });

  onLog?.('AUTO-UPD', `${src.name || src.host} -> v${applied.version} (${applied.updatedCount} files)`, 200, src.host);
  if (autoRestart) {
    scheduleSilentHotRestart(agentDir, 900);
  }
  return {
    checked: true,
    updated: true,
    previousVersion: localManifest.version,
    version: applied.version,
    updatedCount: applied.updatedCount,
    message: `已从主电脑同步最新版 (${applied.version})，正在静默重启...`,
  };
}

/**
 * Master PC One-Click Deploy / Update Orchestrator!
 */
export async function deployOrUpdateTarget({
  agentDir,
  rawTarget,
  sshUserOverride = '',
  targetPortOverride = 3848,
  targetTokenOverride = '',
  mountAsDrive = '',
  getConfig,
  saveConfig,
  getNetworkAddresses,
  getSystemPathsAndDrives,
  onLog,
}) {
  const parsed = parseTargetAddress(rawTarget, targetPortOverride);
  if (!parsed.host) {
    throw new Error('请输入目标电脑的 Tailscale IP 或主机名（例如 harness 或 100.x.y.z）');
  }

  const cfg = getConfig();
  const netInfo = getNetworkAddresses();
  const masterHost = netInfo.tailscale[0]?.ip || netInfo.lan[0]?.ip || netInfo.hostname;
  const masterPort = cfg.port;
  const masterName = cfg.nodeName || os.hostname();
  const masterPeer = {
    name: masterName,
    host: masterHost,
    port: masterPort,
    token: cfg.token,
  };

  // Look up existing saved peer credentials for this target host (if already paired previously!)
  const existingPeer = (cfg.peers || []).find(
    (p) => p.host.toLowerCase() === parsed.host.toLowerCase() || (p.name && p.name.toLowerCase() === parsed.host.toLowerCase())
  );
  const candidateToken = String(targetTokenOverride || existingPeer?.token || '').trim();
  const candidatePort = Number(existingPeer?.port || parsed.port || 3848);

  // =========================================================================
  // TIER 1: Direct Push Update to already-running DeskCraft Agent (2 seconds!)
  // =========================================================================
  if (candidateToken) {
    const portOpen = await probeTcpPort(parsed.host, candidatePort, 1600);
    if (portOpen) {
      try {
        const bundle = await packBundleFiles(agentDir);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);
        let pushRes;
        try {
          pushRes = await fetch(`http://${parsed.host}:${candidatePort}/agent/self-update`, {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              'X-Agent-Token': candidateToken,
            },
            body: JSON.stringify({
              files: bundle.files,
              masterPeer,
              restart: true,
            }),
          });
        } finally {
          clearTimeout(timer);
        }

        if (pushRes.ok) {
          const data = await pushRes.json().catch(() => ({}));
          const peerName = String(data.nodeName || existingPeer?.name || parsed.host).trim();
          const nextPeers = (cfg.peers || []).filter((p) => !(p.host.toLowerCase() === parsed.host.toLowerCase() && Number(p.port) === candidatePort));
          nextPeers.push({
            name: peerName,
            host: parsed.host,
            port: candidatePort,
            token: candidateToken,
            installDir: data.installDir || '',
            bundleVersion: data.version || bundle.version,
          });
          await saveConfig({ ...cfg, peers: nextPeers, clipboardSync: true });
          await syncRemoteToMainDeskCraft({ name: peerName, host: parsed.host, port: candidatePort, token: candidateToken });
          onLog?.('PUSH-UPD', `${peerName} (${parsed.host}) v${bundle.version}`, 200, parsed.host);
          return {
            ok: true,
            mode: 'push-update',
            nodeName: peerName,
            host: parsed.host,
            port: candidatePort,
            version: bundle.version,
            installDir: data.installDir || 'Documents\\DeskCraft-Remote-Agent',
            message: `已秒级推送最新节点代码 (v${bundle.version}) 到 ${peerName} 并静默重启，双向连接已就绪！`,
          };
        }
      } catch {
        // Fall through to Tier 2 / Tier 3
      }
    }
  }

  // Prepare live bootstrap URL for Tier 2 (SSH) & Tier 3 (One-time first install)
  const presetTargetToken = candidateToken || crypto.randomBytes(18).toString('base64url');
  const qs = new URLSearchParams({
    t: cfg.token,
    master: `${masterHost}:${masterPort}`,
    masterName,
    targetPort: String(parsed.port || 3848),
    targetToken: presetTargetToken,
  });
  if (mountAsDrive) qs.set('mountDrive', String(mountAsDrive).slice(0, 1).toUpperCase());
  const bootstrapUrl = `http://${masterHost}:${masterPort}/bootstrap/install.ps1?${qs.toString()}`;
  const oneLineCmd = `irm "${bootstrapUrl}" | iex`;

  // =========================================================================
  // TIER 2: Zero-Touch SSH / Tailscale SSH First-Time Install into Documents
  // =========================================================================
  const sshOpen = await probeTcpPort(parsed.host, 22, 1600);
  if (sshOpen) {
    const sshUser = String(sshUserOverride || parsed.sshUser || os.userInfo().username || '').trim();
    const sshTarget = sshUser ? `${sshUser}@${parsed.host}` : parsed.host;
    const remoteCmd = `powershell -NoProfile -ExecutionPolicy Bypass -Command "irm '${bootstrapUrl}' | iex"`;
    try {
      const { stdout } = await execFileAsync(
        'ssh',
        [
          '-o', 'BatchMode=yes',
          '-o', 'StrictHostKeyChecking=accept-new',
          '-o', 'ConnectTimeout=6',
          sshTarget,
          remoteCmd,
        ],
        { timeout: 60000, maxBuffer: 1024 * 1024 * 2 }
      );
      onLog?.('SSH-DEPLOY', `${sshTarget} -> Documents\\DeskCraft-Remote-Agent`, 200, parsed.host);

      // Register immediately (even if callback already arrived, this upserts cleanly)
      const latestCfg = getConfig();
      const alreadyRegistered = (latestCfg.peers || []).find((p) => p.host.toLowerCase() === parsed.host.toLowerCase());
      if (!alreadyRegistered) {
        const nextPeers = [...(latestCfg.peers || []), {
          name: parsed.host,
          host: parsed.host,
          port: parsed.port || 3848,
          token: presetTargetToken,
          installDir: 'Documents\\DeskCraft-Remote-Agent',
        }];
        await saveConfig({ ...latestCfg, peers: nextPeers, clipboardSync: true });
      }
      await syncRemoteToMainDeskCraft({
        name: alreadyRegistered?.name || parsed.host,
        host: parsed.host,
        port: parsed.port || 3848,
        token: alreadyRegistered?.token || presetTargetToken,
      });

      return {
        ok: true,
        mode: 'ssh-install',
        host: parsed.host,
        port: parsed.port || 3848,
        installDir: 'Documents\\DeskCraft-Remote-Agent',
        output: stdout.slice(-400),
        message: `已通过 Tailscale SSH 自动安装到 ${parsed.host} 的 Documents\\DeskCraft-Remote-Agent 并建立双向连接！`,
      };
    } catch (sshErr) {
      // SSH needed password/key or failed -> fall through cleanly to Tier 3 with exact hint
      const sys = await getSystemPathsAndDrives();
      const safeTarget = parsed.host.replace(/[<>:"/\\|?*]/g, '_');
      const outDir = sys.desktop && existsSync(sys.desktop) ? sys.desktop : agentDir;
      const batPath = path.join(outDir, `首次一键安装并连接_${safeTarget}.bat`);
      await fs.writeFile(batPath, renderBootstrapBat({ masterName, bootstrapUrl }), 'utf8');
      return {
        ok: true,
        mode: 'bootstrap-needed',
        sshAttempted: true,
        sshHint: String(sshErr.stderr || sshErr.message || '').trim().slice(0, 140),
        host: parsed.host,
        bootstrapUrl,
        oneLineCmd,
        batPath,
        message: `目标 ${parsed.host} 的 SSH 未配置免密登录；已复制首次安装命令并在桌面生成脚本，在对方运行一次即可安装到 Documents 并自动回连（以后更新全自动一键推送）！`,
      };
    }
  }

  // =========================================================================
  // TIER 3: Fresh Windows PC (no agent & no SSH 22 yet) -> 1-time bootstrap
  // =========================================================================
  const sys = await getSystemPathsAndDrives();
  const safeTarget = parsed.host.replace(/[<>:"/\\|?*]/g, '_');
  const outDir = sys.desktop && existsSync(sys.desktop) ? sys.desktop : agentDir;
  const batPath = path.join(outDir, `首次一键安装并连接_${safeTarget}.bat`);
  await fs.writeFile(batPath, renderBootstrapBat({ masterName, bootstrapUrl }), 'utf8');

  return {
    ok: true,
    mode: 'bootstrap-needed',
    sshAttempted: false,
    host: parsed.host,
    bootstrapUrl,
    oneLineCmd,
    batPath,
    message: `首次部署 ${parsed.host}（尚未安装节点且未开 SSH）：已复制一行 PowerShell 命令并在桌面生成脚本，在对方运行一次即自动装入 Documents 并完成双向配对；以后更新直接一键推送！`,
  };
}
