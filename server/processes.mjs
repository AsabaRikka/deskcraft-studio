import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ICON_CACHE_DIR, ensureDataDirs } from './store.mjs';

const execFileAsync = promisify(execFile);

const PROTECTED_SYSTEM_NAMES = new Set([
  'system',
  'idle',
  'registry',
  'smss',
  'csrss',
  'wininit',
  'services',
  'lsass',
  'winlogon',
  'fontdrvhost',
  'dwm',
  'memory compression',
  'secure system',
]);

const VALID_PRIORITIES = new Set([
  'Idle',
  'BelowNormal',
  'Normal',
  'AboveNormal',
  'High',
]);

let prevCpuTimes = null;

function sampleCpuPercent() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total +=
      cpu.times.user +
      cpu.times.nice +
      cpu.times.sys +
      cpu.times.idle +
      cpu.times.irq;
  }

  let percent = 0;
  if (prevCpuTimes) {
    const idleDelta = idle - prevCpuTimes.idle;
    const totalDelta = total - prevCpuTimes.total;
    if (totalDelta > 0) {
      percent = Math.max(0, Math.min(100, Math.round((1 - idleDelta / totalDelta) * 100)));
    }
  }
  prevCpuTimes = { idle, total };
  return {
    percent,
    cores: cpus.length,
    model: cpus[0]?.model?.trim() || 'Windows CPU',
  };
}

// Seed initial CPU sample at module load
sampleCpuPercent();

function runPowerShell(script, timeout = 20000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { maxBuffer: 1024 * 1024 * 16, timeout }
  );
}

export async function listProcesses() {
  const psScript = `
    $ErrorActionPreference = 'SilentlyContinue'
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8

    $list = Get-Process | ForEach-Object {
      $pPath = ''
      $desc = ''
      $startMs = 0
      $prio = 'Normal'
      try { $pPath = $_.Path } catch {}
      try { $desc = $_.MainModule.FileVersionInfo.FileDescription } catch {}
      try {
        if ($_.StartTime) {
          $startMs = [int64]([DateTimeOffset]$_.StartTime).ToUnixTimeMilliseconds()
        }
      } catch {}
      try { $prio = [string]$_.PriorityClass } catch {}

      [PSCustomObject]@{
        pid = [int]$_.Id
        name = [string]$_.ProcessName
        title = if ($_.MainWindowTitle) { [string]$_.MainWindowTitle } else { '' }
        hasWindow = ([int64]$_.MainWindowHandle -ne 0 -or ($_.MainWindowTitle -and $_.MainWindowTitle.Trim().Length -gt 0))
        memoryBytes = [int64]$_.WorkingSet64
        privateBytes = [int64]$_.PrivateMemorySize64
        cpuSeconds = if ($_.CPU -ne $null) { [math]::Round([double]$_.CPU, 2) } else { 0 }
        threads = if ($_.Threads) { [int]$_.Threads.Count } else { 0 }
        handles = [int]$_.HandleCount
        exePath = if ($pPath) { [string]$pPath } else { '' }
        description = if ($desc) { [string]$desc } else { '' }
        priority = if ($prio) { $prio } else { 'Normal' }
        startTimeMs = $startMs
      }
    }

    @($list) | ConvertTo-Json -Depth 3 -Compress
  `;

  const { stdout } = await runPowerShell(psScript, 25000);
  let raw = [];
  if (stdout && stdout.trim()) {
    const parsed = JSON.parse(stdout.trim());
    raw = Array.isArray(parsed) ? parsed : [parsed];
  }

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const cpu = sampleCpuPercent();

  const processes = raw
    .filter((p) => p && p.pid > 0)
    .map((p) => {
      const lowerName = (p.name || '').toLowerCase();
      const exePath = p.exePath || '';
      const isProtected = PROTECTED_SYSTEM_NAMES.has(lowerName);
      const isSystemBg =
        isProtected ||
        /^(svchost|conhost|runtimebroker|searchhost|shellexperiencehost|startmenuexperiencehost|taskhostw|sihost|ctfmon|dllhost|wmiprvse|audiodg|spoolsv|MsMpEng|NisSrv|SecurityHealthService|backgroundtaskhost|applicationframehost|textinputhost|widgetservice|widgets)$/i.test(
          p.name || ''
        );

      return {
        pid: p.pid,
        name: p.name,
        displayName: (p.description || '').trim() || p.name,
        title: (p.title || '').trim(),
        hasWindow: Boolean(p.hasWindow),
        memoryBytes: Number(p.memoryBytes || 0),
        privateBytes: Number(p.privateBytes || 0),
        memoryPercent: totalMem > 0 ? Number(((Number(p.memoryBytes || 0) / totalMem) * 100).toFixed(2)) : 0,
        cpuSeconds: Number(p.cpuSeconds || 0),
        threads: Number(p.threads || 0),
        handles: Number(p.handles || 0),
        exePath,
        hasIcon: Boolean(exePath && existsSync(exePath)),
        priority: p.priority || 'Normal',
        startTimeMs: Number(p.startTimeMs || 0),
        isProtected,
        isSystemBg,
        isSelf: p.pid === process.pid,
      };
    });

  // Sort by memory descending by default
  processes.sort((a, b) => b.memoryBytes - a.memoryBytes);

  const windowAppCount = new Set(
    processes.filter((p) => p.hasWindow).map((p) => p.name.toLowerCase())
  ).size;

  return {
    scannedAt: Date.now(),
    system: {
      cpuPercent: cpu.percent,
      cpuCores: cpu.cores,
      cpuModel: cpu.model,
      totalMemoryBytes: totalMem,
      usedMemoryBytes: usedMem,
      freeMemoryBytes: freeMem,
      memoryPercent: totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0,
      uptimeSeconds: Math.floor(os.uptime()),
      processCount: processes.length,
      windowAppCount,
    },
    processes,
  };
}

export async function getProcessDetails(pid) {
  const safePid = Number(pid);
  if (!Number.isInteger(safePid) || safePid <= 0) {
    throw new Error('无效的进程 PID');
  }
  const ps = `
    $ErrorActionPreference = 'SilentlyContinue'
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    $cim = Get-CimInstance Win32_Process -Filter "ProcessId = ${safePid}"
    if ($cim) {
      [PSCustomObject]@{
        pid = [int]$cim.ProcessId
        parentPid = [int]$cim.ParentProcessId
        commandLine = if ($cim.CommandLine) { [string]$cim.CommandLine } else { '' }
        executablePath = if ($cim.ExecutablePath) { [string]$cim.ExecutablePath } else { '' }
      } | ConvertTo-Json -Compress
    }
  `;
  const { stdout } = await runPowerShell(ps, 10000);
  if (!stdout || !stdout.trim()) {
    return { pid: safePid, parentPid: 0, commandLine: '', executablePath: '' };
  }
  return JSON.parse(stdout.trim());
}

export async function killProcessByPid(pid, includeTree = false) {
  const safePid = Number(pid);
  if (!Number.isInteger(safePid) || safePid <= 0) {
    throw new Error('无效的进程 PID');
  }
  if (safePid === process.pid) {
    throw new Error('不能结束 DeskCraft 自身服务进程');
  }

  // Verify process is not a critical kernel process
  const check = await runPowerShell(
    `(Get-Process -Id ${safePid} -ErrorAction SilentlyContinue).ProcessName`,
    5000
  );
  const procName = (check.stdout || '').trim().toLowerCase();
  if (!procName) {
    throw new Error('该进程已退出或不存在');
  }
  if (PROTECTED_SYSTEM_NAMES.has(procName)) {
    throw new Error(`「${procName}」是 Windows 核心系统进程，已禁止结束以防系统崩溃`);
  }

  const args = ['/PID', String(safePid), '/F'];
  if (includeTree) args.push('/T');
  await execFileAsync('taskkill.exe', args, { timeout: 10000 });
  return { killedPid: safePid, name: procName };
}

export async function killProcessGroup(name) {
  const cleanName = String(name || '').replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5 ]/g, '').trim();
  if (!cleanName) throw new Error('无效的进程名');
  const lower = cleanName.toLowerCase().replace(/\.exe$/i, '');
  if (PROTECTED_SYSTEM_NAMES.has(lower)) {
    throw new Error(`「${cleanName}」属于 Windows 核心系统进程，已禁止结束`);
  }
  if (lower === 'node') {
    throw new Error('为避免中断本地服务，请按单个 PID 结束 Node 进程');
  }
  const imageName = cleanName.toLowerCase().endsWith('.exe') ? cleanName : `${cleanName}.exe`;
  await execFileAsync('taskkill.exe', ['/IM', imageName, '/F', '/T'], { timeout: 12000 });
  return { killedImage: imageName };
}

export async function setProcessPriority(pid, priority) {
  const safePid = Number(pid);
  if (!Number.isInteger(safePid) || safePid <= 0) {
    throw new Error('无效的进程 PID');
  }
  if (!VALID_PRIORITIES.has(priority)) {
    throw new Error('无效的优先级选项');
  }
  const ps = `
    $p = Get-Process -Id ${safePid} -ErrorAction Stop
    $p.PriorityClass = [System.Diagnostics.ProcessPriorityClass]::${priority}
    Write-Output $p.PriorityClass
  `;
  const { stdout } = await runPowerShell(ps, 8000);
  return { pid: safePid, priority: stdout.trim() || priority };
}

// Cached icon extractor by executable path
const procIconInFlight = new Map();

export async function getProcessIconPng(exePath) {
  if (!exePath || !existsSync(exePath)) return null;
  await ensureDataDirs();
  const hash = crypto.createHash('sha1').update(exePath.toLowerCase()).digest('hex').slice(0, 14);
  const cacheFile = path.join(ICON_CACHE_DIR, `proc_${hash}.png`);
  if (existsSync(cacheFile)) return cacheFile;

  if (procIconInFlight.has(hash)) return procIconInFlight.get(hash);

  const job = (async () => {
    try {
      const srcEsc = exePath.replace(/'/g, "''");
      const dstEsc = cacheFile.replace(/'/g, "''");
      const ps = `
        Add-Type -AssemblyName System.Drawing
        try {
          $icon = [System.Drawing.Icon]::ExtractAssociatedIcon('${srcEsc}')
          if ($icon -ne $null) {
            $bmp = $icon.ToBitmap()
            $bmp.Save('${dstEsc}', [System.Drawing.Imaging.ImageFormat]::Png)
            $bmp.Dispose()
            $icon.Dispose()
          }
        } catch {}
      `;
      await runPowerShell(ps, 15000);
      return existsSync(cacheFile) ? cacheFile : null;
    } catch {
      return null;
    } finally {
      procIconInFlight.delete(hash);
    }
  })();

  procIconInFlight.set(hash, job);
  return job;
}
