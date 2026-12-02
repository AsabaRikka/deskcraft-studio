/**
 * DeskCraft Remote Agent — Bidirectional Passwordless Interactive OpenSSH Engine
 * Zero external dependencies.
 *
 * Automates full Windows 10/11 OpenSSH Server + Mutual Ed25519 Key Authorization:
 *   1. Generates user `~/.ssh/id_ed25519` keypair if missing.
 *   2. Installs (if needed) and starts `sshd` service (Automatic), sets PowerShell default shell,
 *      enables PubkeyAuthentication, and opens Windows Firewall TCP 22 for Tailscale + LocalSubnet.
 *   3. Authorizes peer public key in BOTH `~/.ssh/authorized_keys` AND
 *      `C:\ProgramData\ssh\administrators_authorized_keys` with strict locale-independent SID ACLs
 *      (`*S-1-5-32-544:F`, `*S-1-5-18:F`), solving the #1 Windows Admin SSH password-prompt gotcha.
 *   4. Writes clean `~/.ssh/config` host aliases on BOTH machines (`ssh rikka` / `ssh desktop`)
 *      and launches native Windows Terminal (`wt.exe`) / PowerShell interactive sessions on demand.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const OPENSSH_WIN64_URL = 'https://github.com/PowerShell/Win32-OpenSSH/releases/latest/download/OpenSSH-Win64.zip';

export function getCachedOpenSshZipPath() {
  return path.join(os.tmpdir(), 'deskcraft-openssh-win64.zip');
}

/**
 * Ensure official Microsoft OpenSSH-Win64.zip (~6MB) is cached locally in os.tmpdir().
 * Prefers fast P2P pull from paired peer (0.3s over Tailscale) before direct GitHub curl.exe download,
 * completely avoiding 5-15 minute Windows Update DISM (`Add-WindowsCapability`) hangs!
 */
export async function ensureLocalOpenSshZip({ peerZipUrl = '', peerToken = '' } = {}) {
  const zipPath = getCachedOpenSshZipPath();
  if (existsSync(zipPath)) {
    try {
      const st = await fs.stat(zipPath);
      if (st.size > 2 * 1024 * 1024) return zipPath;
    } catch {}
  }

  // 1. Try ultra-fast P2P pull from paired master PC over Tailscale (no internet needed on peer!)
  if (peerZipUrl) {
    try {
      const res = await fetch(peerZipUrl, {
        headers: peerToken ? { 'X-Agent-Token': peerToken } : {},
        signal: AbortSignal.timeout(25000),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 2 * 1024 * 1024) {
          await fs.writeFile(zipPath, buf);
          return zipPath;
        }
      }
    } catch {
      // fall through to direct download
    }
  }

  // 2. Direct download via curl.exe (natively uses Windows system proxy & TLS)
  try {
    await execFileAsync(
      'curl.exe',
      ['-fsSL', '--connect-timeout', '12', '--max-time', '45', '--retry', '1', '-o', zipPath, OPENSSH_WIN64_URL],
      { timeout: 50000, windowsHide: true }
    );
    if (existsSync(zipPath)) {
      const st = await fs.stat(zipPath);
      if (st.size > 2 * 1024 * 1024) return zipPath;
    }
  } catch {
    // ignore; fallback to Add-WindowsCapability inside elevated script
  }
  return '';
}

function getSshDir() {
  return path.join(os.homedir(), '.ssh');
}

function getKeyPaths() {
  const dir = getSshDir();
  return {
    dir,
    privateKey: path.join(dir, 'id_ed25519'),
    publicKey: path.join(dir, 'id_ed25519.pub'),
    authorizedKeys: path.join(dir, 'authorized_keys'),
    configPath: path.join(dir, 'config'),
  };
}

export function sanitizeAlias(raw, fallback = 'peer') {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || fallback;
}

export function normalizePublicKey(raw) {
  const line = String(raw || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .find((s) => /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-\S+)\s+[A-Za-z0-9+/=]+/.test(s));
  return line || '';
}

async function runPsFile(script, timeout = 30000) {
  const tmpFile = path.join(os.tmpdir(), `dc-ssh-ps-${crypto.randomBytes(6).toString('hex')}.ps1`);
  await fs.writeFile(tmpFile, '\uFEFF' + script, 'utf8');
  try {
    return await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpFile],
      { maxBuffer: 1024 * 1024 * 4, timeout }
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

function probeLocalTcpPort(port = 22, timeoutMs = 800) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      try { socket.destroy(); } catch {}
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, '127.0.0.1');
  });
}

/**
 * Ensure the local user has an Ed25519 SSH keypair (`~/.ssh/id_ed25519(.pub)`).
 */
export async function ensureLocalKeypair() {
  const { dir, privateKey, publicKey } = getKeyPaths();
  await fs.mkdir(dir, { recursive: true });
  if (!existsSync(publicKey) || !existsSync(privateKey)) {
    const comment = `${os.userInfo().username}@${os.hostname()}`;
    await execFileAsync(
      'ssh-keygen.exe',
      ['-t', 'ed25519', '-N', '', '-C', comment, '-f', privateKey],
      { timeout: 15000, windowsHide: true }
    );
  }
  const pubText = normalizePublicKey(await fs.readFile(publicKey, 'utf8'));
  if (!pubText) {
    throw new Error('本机 SSH 公钥生成失败，请确认 Windows OpenSSH 客户端已安装');
  }
  return {
    publicKey: pubText,
    privateKeyPath: privateKey,
    publicKeyPath: publicKey,
  };
}

/**
 * Parse DeskCraft-managed Host aliases from `~/.ssh/config`.
 */
export async function listManagedSshAliases() {
  const { configPath } = getKeyPaths();
  if (!existsSync(configPath)) return [];
  try {
    const text = await fs.readFile(configPath, 'utf8');
    const aliases = [];
    const re = /# >>> DeskCraft SSH:([^\s>]+) >>>[\s\S]*?Host\s+([^\r\n]+)[\s\S]*?HostName\s+([^\r\n]+)[\s\S]*?User\s+([^\r\n]+)/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      aliases.push({
        id: m[1].trim(),
        hosts: m[2].trim().split(/\s+/),
        hostName: m[3].trim(),
        user: m[4].trim(),
      });
    }
    return aliases;
  } catch {
    return [];
  }
}

/**
 * Idempotently upsert a clean Host alias block into `~/.ssh/config`.
 */
export async function upsertLocalSshConfig({ aliases, hostName, user }) {
  const { dir, configPath } = getKeyPaths();
  await fs.mkdir(dir, { recursive: true });

  const cleanAliases = Array.from(
    new Set((Array.isArray(aliases) ? aliases : [aliases]).map((a) => sanitizeAlias(a)).filter(Boolean))
  );
  if (cleanAliases.length === 0) throw new Error('SSH 别名不能为空');
  const primaryId = cleanAliases[0];
  const cleanHost = String(hostName || '').trim();
  const cleanUser = String(user || '').trim();
  if (!cleanHost || !cleanUser) throw new Error('SSH 主机地址与用户名不能为空');

  const startMark = `# >>> DeskCraft SSH:${primaryId} >>>`;
  const endMark = `# <<< DeskCraft SSH:${primaryId} <<<`;
  const block = [
    startMark,
    `Host ${cleanAliases.join(' ')}`,
    `  HostName ${cleanHost}`,
    `  User ${cleanUser}`,
    `  Port 22`,
    `  IdentityFile ~/.ssh/id_ed25519`,
    `  IdentitiesOnly yes`,
    `  StrictHostKeyChecking accept-new`,
    `  ServerAliveInterval 30`,
    `  ServerAliveCountMax 3`,
    endMark,
  ].join('\n');

  let existing = '';
  if (existsSync(configPath)) {
    existing = await fs.readFile(configPath, 'utf8');
  }
  const blockRe = new RegExp(
    `${startMark.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${endMark.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\r?\\n?`,
    'g'
  );
  let next = existing.replace(blockRe, '').trimEnd();
  next = next ? `${next}\n\n${block}\n` : `${block}\n`;
  await fs.writeFile(configPath, next, 'utf8');
  return { primaryAlias: primaryId, aliases: cleanAliases, hostName: cleanHost, user: cleanUser };
}

/**
 * Add peer public key into local user's `~/.ssh/authorized_keys` (non-admin file).
 */
async function appendUserAuthorizedKey(pubKey) {
  const clean = normalizePublicKey(pubKey);
  if (!clean) return;
  const { dir, authorizedKeys } = getKeyPaths();
  await fs.mkdir(dir, { recursive: true });
  let lines = [];
  if (existsSync(authorizedKeys)) {
    lines = (await fs.readFile(authorizedKeys, 'utf8'))
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (!lines.includes(clean)) {
    lines.push(clean);
    await fs.writeFile(authorizedKeys, lines.join('\n') + '\n', 'utf8');
  }
}

/**
 * Inspect local OpenSSH Server status, port 22, keypair, and configured aliases.
 */
export async function getLocalSshStatus({ ensureKey = false } = {}) {
  const { publicKey: pubPath } = getKeyPaths();
  let pubKey = '';
  if (ensureKey) {
    try {
      const k = await ensureLocalKeypair();
      pubKey = k.publicKey;
    } catch {
      pubKey = '';
    }
  } else if (existsSync(pubPath)) {
    pubKey = normalizePublicKey(await fs.readFile(pubPath, 'utf8').catch(() => ''));
  }

  const [port22Open, aliases] = await Promise.all([
    probeLocalTcpPort(22, 600),
    listManagedSshAliases(),
  ]);

  let serviceInstalled = false;
  let serviceRunning = port22Open;
  try {
    const { stdout } = await runPsFile(`
      $svc = Get-Service -Name 'sshd' -ErrorAction SilentlyContinue
      if ($svc) {
        [ordered]@{ installed = $true; running = ($svc.Status -eq 'Running'); startType = [string]$svc.StartType } | ConvertTo-Json -Compress
      } else {
        '{"installed":false,"running":false,"startType":""}'
      }
    `, 8000);
    const parsed = JSON.parse(stdout.trim() || '{}');
    serviceInstalled = Boolean(parsed.installed);
    serviceRunning = Boolean(parsed.running || port22Open);
  } catch {
    serviceInstalled = port22Open;
  }

  return {
    ready: Boolean(serviceRunning && port22Open),
    serviceInstalled,
    serviceRunning,
    port22Open,
    hasKeypair: Boolean(pubKey),
    publicKey: pubKey,
    username: os.userInfo().username,
    hostname: os.hostname(),
    aliases,
  };
}

/**
 * Build elevated PowerShell setup script for Windows OpenSSH Server + strict Admin key ACLs.
 */
function buildElevatedSshSetupPs({ peerPublicKeys = [], openSshZipPath = '', errorLogPath = '' }) {
  const cleanKeys = peerPublicKeys.map(normalizePublicKey).filter(Boolean);
  const keysB64 = Buffer.from(JSON.stringify(cleanKeys), 'utf8').toString('base64');
  const escZip = String(openSshZipPath || '').replace(/'/g, "''");
  const escErrLog = String(errorLogPath || '').replace(/'/g, "''");

  return `
$ErrorActionPreference = 'Stop'
$errLogPath = '${escErrLog}'
$zipPath = '${escZip}'
try {
  # 1. Install OpenSSH Server if sshd service does not exist yet (fast 3s Win32-OpenSSH zip first, DISM fallback only if no zip!)
  $svc = Get-Service -Name 'sshd' -ErrorAction SilentlyContinue
  if (-not $svc) {
    if ($zipPath -and (Test-Path $zipPath)) {
      $targetRoot = 'C:\\Program Files'
      $installDir = Join-Path $targetRoot 'OpenSSH-Win64'
      Expand-Archive -Path $zipPath -DestinationPath $targetRoot -Force
      $installer = Join-Path $installDir 'install-sshd.ps1'
      if (-not (Test-Path $installer)) {
        throw "OpenSSH-Win64 解压后缺少 install-sshd.ps1"
      }
      & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $installer | Out-Null
    } else {
      $cap = Get-WindowsCapability -Online -Name 'OpenSSH.Server*' | Select-Object -First 1
      if ($cap -and $cap.State -ne 'Installed') {
        Add-WindowsCapability -Online -Name $cap.Name | Out-Null
      }
    }
    $svc = Get-Service -Name 'sshd' -ErrorAction SilentlyContinue
    if (-not $svc) {
      throw '未能安装 OpenSSH Server 服务，请重试或检查网络代理'
    }
  }

  # 2. Ensure sshd_config enables PubkeyAuthentication & keep clean UTF-8 config
  $sshProgDir = 'C:\\ProgramData\\ssh'
  if (-not (Test-Path $sshProgDir)) { New-Item -Path $sshProgDir -ItemType Directory -Force | Out-Null }
  $sshdCfg = Join-Path $sshProgDir 'sshd_config'
  if (-not (Test-Path $sshdCfg)) {
    # Starting sshd once generates default sshd_config & host keys
    Start-Service -Name 'sshd' -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 800
  }
  if (Test-Path $sshdCfg) {
    $cfgText = [System.IO.File]::ReadAllText($sshdCfg)
    $updated = $cfgText
    if ($updated -match '(?m)^\\s*#\\s*PubkeyAuthentication\\s+yes') {
      $updated = $updated -replace '(?m)^\\s*#\\s*PubkeyAuthentication\\s+yes', 'PubkeyAuthentication yes'
    } elseif ($updated -notmatch '(?m)^\\s*PubkeyAuthentication\\s+yes') {
      $updated = $updated.TrimEnd() + "\`r\`nPubkeyAuthentication yes\`r\`n"
    }
    if ($updated -ne $cfgText) {
      [System.IO.File]::WriteAllText($sshdCfg, $updated, (New-Object System.Text.UTF8Encoding($false)))
    }
  }

  # 3. Set default OpenSSH interactive shell to PowerShell
  $regPath = 'HKLM:\\SOFTWARE\\OpenSSH'
  if (-not (Test-Path $regPath)) { New-Item -Path $regPath -Force | Out-Null }
  $pwsh = (Get-Command pwsh.exe -ErrorAction SilentlyContinue).Source
  $shellExe = if ($pwsh -and (Test-Path $pwsh)) { $pwsh } else { 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe' }
  New-ItemProperty -Path $regPath -Name 'DefaultShell' -Value $shellExe -PropertyType String -Force | Out-Null

  # 4. Write peer public keys into administrators_authorized_keys with STRICT SID-based ACLs
  $keysJson = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${keysB64}'))
  $newKeys = @()
  if ($keysJson -and $keysJson -ne '[]') {
    $parsed = ConvertFrom-Json $keysJson
    if ($parsed -is [System.Array]) { $newKeys = $parsed } elseif ($parsed) { $newKeys = @([string]$parsed) }
  }
  if ($newKeys.Count -gt 0) {
    $adminAuth = Join-Path $sshProgDir 'administrators_authorized_keys'
    $existingLines = @()
    if (Test-Path $adminAuth) {
      $existingLines = @([System.IO.File]::ReadAllLines($adminAuth) | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    }
    foreach ($k in $newKeys) {
      $kt = ([string]$k).Trim()
      if ($kt -and ($existingLines -notcontains $kt)) {
        $existingLines += $kt
      }
    }
    [System.IO.File]::WriteAllText($adminAuth, (($existingLines -join "\`n") + "\`n"), (New-Object System.Text.UTF8Encoding($false)))
    # Strict Windows OpenSSH ACL requirement: ONLY Administrators (S-1-5-32-544) & SYSTEM (S-1-5-18), no inheritance!
    & icacls.exe "$adminAuth" /inheritance:r /grant "*S-1-5-32-544:F" /grant "*S-1-5-18:F" | Out-Null
    if ($LASTEXITCODE -ne 0) {
      throw "设置 administrators_authorized_keys 权限失败 (icacls ExitCode=$LASTEXITCODE)"
    }
  }

  # 5. Open Windows Firewall TCP 22 strictly for Tailscale (100.64.0.0/10) + LocalSubnet
  $fwName = 'DeskCraft OpenSSH Server (Tailscale)'
  Get-NetFirewallRule -DisplayName $fwName -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
  New-NetFirewallRule -DisplayName $fwName -Direction Inbound -Protocol TCP -LocalPort 22 -RemoteAddress @('100.64.0.0/10','LocalSubnet') -Action Allow -Profile Any | Out-Null

  # 6. Set sshd Automatic & restart so new config/keys take effect immediately
  Set-Service -Name 'sshd' -StartupType Automatic
  Restart-Service -Name 'sshd' -Force
  Set-Service -Name 'ssh-agent' -StartupType Automatic -ErrorAction SilentlyContinue
  Start-Service -Name 'ssh-agent' -ErrorAction SilentlyContinue

  exit 0
} catch {
  $detail = $_.Exception.Message
  if (-not $detail) { $detail = [string]$_ }
  if ($errLogPath) {
    [System.IO.File]::WriteAllText($errLogPath, $detail, [System.Text.Encoding]::UTF8)
  }
  exit 1
}
`.trim();
}

/**
 * Enable local OpenSSH Server (prompts UAC once if not already admin), authorize optional peer key,
 * and write optional peer SSH alias into local `~/.ssh/config`.
 */
export async function enableLocalSshServer({
  peerPublicKey = '',
  peerAliases = [],
  peerHost = '',
  peerUser = '',
  openSshZipUrl = '',
  openSshZipToken = '',
} = {}) {
  const localKey = await ensureLocalKeypair();

  // Always update user-level authorized_keys & ~/.ssh/config (no admin needed)
  if (peerPublicKey) {
    await appendUserAuthorizedKey(peerPublicKey);
  }
  let aliasResult = null;
  if (peerHost && peerUser && peerAliases.length > 0) {
    aliasResult = await upsertLocalSshConfig({
      aliases: peerAliases,
      hostName: peerHost,
      user: peerUser,
    });
  }

  // Pre-fetch official Microsoft OpenSSH-Win64.zip (~6MB) BEFORE popping UAC so elevated install finishes in ~3s!
  const preStatus = await getLocalSshStatus({ ensureKey: false });
  let zipPath = '';
  if (!preStatus.serviceInstalled) {
    zipPath = await ensureLocalOpenSshZip({ peerZipUrl: openSshZipUrl, peerToken: openSshZipToken });
  }

  // Run elevated PowerShell to install/start sshd + strict administrators_authorized_keys ACLs + firewall
  const randHex = crypto.randomBytes(6).toString('hex');
  const elevatedTmp = path.join(os.tmpdir(), `dc-ssh-elev-${randHex}.ps1`);
  const errLogTmp = path.join(os.tmpdir(), `dc-ssh-err-${randHex}.txt`);
  const psElevated = buildElevatedSshSetupPs({
    peerPublicKeys: peerPublicKey ? [peerPublicKey] : [],
    openSshZipPath: zipPath,
    errorLogPath: errLogTmp,
  });
  await fs.writeFile(elevatedTmp, '\uFEFF' + psElevated, 'utf8');
  const escTmp = elevatedTmp.replace(/'/g, "''");

  let elevExit = 0;
  let uacCancelled = false;
  let innerErr = '';
  try {
    const { stdout } = await runPsFile(`
      $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
      if ($isAdmin) {
        & powershell.exe -NoProfile -ExecutionPolicy Bypass -File '${escTmp}'
        Write-Output "ELEV_EXIT=$LASTEXITCODE"
      } else {
        try {
          $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -Wait -PassThru -ArgumentList '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${escTmp}"'
          Write-Output "ELEV_EXIT=$($p.ExitCode)"
        } catch {
          Write-Output "ELEV_CANCELLED=1"
        }
      }
    `, 180000);
    const outText = String(stdout || '');
    if (outText.includes('ELEV_CANCELLED=1')) {
      uacCancelled = true;
    } else {
      const m = outText.match(/ELEV_EXIT=(-?\d+)/);
      if (m) elevExit = Number(m[1]);
    }
    innerErr = await fs.readFile(errLogTmp, 'utf8').then((s) => s.trim()).catch(() => '');
  } finally {
    await fs.unlink(elevatedTmp).catch(() => {});
    await fs.unlink(errLogTmp).catch(() => {});
  }

  if (uacCancelled) {
    throw new Error('已取消管理员授权，请在弹出的 UAC 窗口点「是」以开启 OpenSSH 免密服务');
  }
  if (elevExit !== 0) {
    throw new Error(innerErr ? `配置 OpenSSH 服务失败：${innerErr}` : `配置 OpenSSH 服务失败 (ExitCode=${elevExit})`);
  }

  const status = await getLocalSshStatus({ ensureKey: false });
  if (!status.ready) {
    throw new Error('OpenSSH 服务未成功监听 22 端口，请重试并允许管理员授权');
  }

  return {
    ok: true,
    status,
    localPublicKey: localKey.publicKey,
    alias: aliasResult,
    message: aliasResult
      ? `本机 OpenSSH 服务已开启，并已写入免密别名「ssh ${aliasResult.primaryAlias}」`
      : '本机 OpenSSH 服务已开启（TCP 22 已对 Tailscale 放行）',
  };
}

/**
 * Verify passwordless SSH connectivity to a target alias/host in BatchMode (fails immediately if password prompted).
 */
export async function testPasswordlessSsh(target) {
  const cleanTarget = String(target || '').trim();
  if (!cleanTarget) return { ok: false, error: '目标为空' };
  try {
    const { stdout } = await execFileAsync(
      'ssh.exe',
      [
        '-o', 'BatchMode=yes',
        '-o', 'StrictHostKeyChecking=accept-new',
        '-o', 'ConnectTimeout=6',
        cleanTarget,
        'hostname',
      ],
      { timeout: 10000, windowsHide: true }
    );
    return { ok: true, remoteHostname: String(stdout || '').trim() };
  } catch (err) {
    return { ok: false, error: String(err?.stderr || err?.message || 'SSH 免密校验失败').trim() };
  }
}

/**
 * Launch a real native interactive SSH terminal window (prefers Windows Terminal `wt.exe`, falls back to `powershell.exe`).
 */
export async function launchInteractiveSshTerminal({ alias, host, user, title }) {
  const target = alias
    ? sanitizeAlias(alias)
    : user && host
      ? `${user}@${host}`
      : String(host || '').trim();
  if (!target) throw new Error('缺少 SSH 目标地址或别名');

  const tabTitle = String(title || `SSH · ${target}`).replace(/["`]/g, '');
  const wtCandidate = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'wt.exe');
  const hasWt = existsSync(wtCandidate);

  if (hasWt) {
    const child = spawn(
      wtCandidate,
      ['-w', '0', 'nt', '--title', tabTitle, 'ssh.exe', target],
      { detached: true, stdio: 'ignore', windowsHide: false }
    );
    child.unref();
    return { ok: true, launcher: 'wt.exe', target, command: `ssh ${target}` };
  }

  const child = spawn(
    'cmd.exe',
    ['/c', 'start', tabTitle, 'ssh.exe', target],
    { detached: true, stdio: 'ignore', windowsHide: false }
  );
  child.unref();
  return { ok: true, launcher: 'cmd/ssh.exe', target, command: `ssh ${target}` };
}
