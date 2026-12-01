import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { ICON_CACHE_DIR, ensureDataDirs, loadState, saveState, makeId } from './store.mjs';

const execFileAsync = promisify(execFile);

let softwareCache = null;
let lastScannedAt = 0;

function runPowerShell(script, timeout = 30000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { maxBuffer: 1024 * 1024 * 16, timeout }
  );
}

function guessCategory(name = '', publisher = '', exePath = '') {
  const s = `${name} ${publisher} ${exePath}`.toLowerCase();
  if (/(code|visual studio|git|python|node|docker|postman|jetbrains|idea|pycharm|webstorm|cursor|windsurf|antigravity|terminal|powershell|wsl|dbeaver|navicat|android studio|unity|unreal|godot|blender|cmake|llvm|jdk|mysql|redis|vscode|sublime|notepad\+\+|claude|codex|trae|kiro)/.test(s)) {
    return 'dev';
  }
  if (/(adobe|photoshop|illustrator|after effects|premiere|figma|sketch|canva|davinci|capcut|jianying|剪映|cinema 4d|maya|zbrush|obs|krita|gimp|inkscape|lightroom|corel|clip studio|toonflow|comfy)/.test(s)) {
    return 'design';
  }
  if (/(chrome|edge|firefox|brave|arc|opera|clash|v2ray|mihomo|flclash|proxifier|wireshark|fiddler|charles|tailscale|zerotier|cloudflare|warp|filezilla|localsend|qbittorrent|idm|motrix|迅雷|百度网盘|夸克|阿里云盘)/.test(s)) {
    return 'network';
  }
  if (/(office|word|excel|powerpoint|wps|notion|obsidian|feishu|飞书|lark|wechat|微信|qq|dingtalk|钉钉|slack|discord|telegram|zoom|tencent meeting|腾讯会议|typora|xmind|onenote|evernote|yuque|语雀|outlook|thunderbird)/.test(s)) {
    return 'productivity';
  }
  if (/(steam|epic|riot|battlenet|wegame|spotify|music|网易云|qq音乐|potplayer|vlc|mpv|kodi|foobar|bilibili|哔哩哔哩|爱奇艺|腾讯视频|douyin|抖音|game|nvidia|geforce|xbox|playnite)/.test(s)) {
    return 'media';
  }
  if (/(7-zip|winrar|bandizip|everything|powertoys|listary|utools|geek|ccleaner|hwinfo|cpu-z|gpu-z|msi afterburner|dism|rufus|vmware|virtualbox|driver|intel|amd|realtek|logitech|razer|corsair|sysinternals|clash|snipaste|pixpin|sharex|screen)/.test(s)) {
    return 'system';
  }
  return 'other';
}

function normalizePath(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let cleaned = raw.trim();
  // Remove trailing ,0 or ,-101 icon index
  cleaned = cleaned.replace(/,\s*-?\d+$/, '').trim();
  // Remove surrounding quotes
  cleaned = cleaned.replace(/^"(.*)"$/, '$1').trim();
  // If arguments exist after .exe, extract up to .exe
  const exeMatch = cleaned.match(/([a-zA-Z]:\\[^"*?<>|\r\n]+?\.(?:exe|ico|lnk|bat|cmd))/i);
  if (exeMatch) return exeMatch[1];
  return cleaned;
}

function makeAppId(name, publisher) {
  const hash = crypto.createHash('sha1').update(`${name.toLowerCase()}::${(publisher || '').toLowerCase()}`).digest('hex').slice(0, 12);
  return `app_${hash}`;
}

export async function scanInstalledSoftware(force = false) {
  const state = await loadState();
  if (!force && softwareCache && Date.now() - lastScannedAt < 5 * 60 * 1000) {
    return mergeSoftwareWithMeta(softwareCache, state);
  }

  const psScript = `
    $ErrorActionPreference = 'SilentlyContinue'
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8

    $regPaths = @(
      'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
      'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
      'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
    )

    $regItems = foreach ($p in $regPaths) {
      Get-ItemProperty $p | Where-Object {
        $_.DisplayName -and
        $_.DisplayName.Trim().Length -gt 0 -and
        $_.SystemComponent -ne 1 -and
        -not $_.ParentKeyName
      } | ForEach-Object {
        [PSCustomObject]@{
          name = $_.DisplayName.Trim()
          version = if ($_.DisplayVersion) { [string]$_.DisplayVersion } else { '' }
          publisher = if ($_.Publisher) { [string]$_.Publisher } else { '' }
          installLocation = if ($_.InstallLocation) { [string]$_.InstallLocation } else { '' }
          displayIcon = if ($_.DisplayIcon) { [string]$_.DisplayIcon } else { '' }
          uninstallString = if ($_.UninstallString) { [string]$_.UninstallString } else { '' }
          estimatedSizeKB = if ($_.EstimatedSize) { [int64]$_.EstimatedSize } else { 0 }
          installDate = if ($_.InstallDate) { [string]$_.InstallDate } else { '' }
          source = 'registry'
        }
      }
    }

    $shell = New-Object -ComObject WScript.Shell
    $startDirs = @(
      "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs",
      "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs"
    )
    $shortcuts = foreach ($d in $startDirs) {
      if (Test-Path $d) {
        Get-ChildItem -Path $d -Filter '*.lnk' -Recurse | Select-Object -First 260 | ForEach-Object {
          $sc = $shell.CreateShortcut($_.FullName)
          $target = $sc.TargetPath
          if ($target -and $target -match '\\.exe$' -and $target -notmatch 'unins|uninstall|setup|update|helper') {
            [PSCustomObject]@{
              name = $_.BaseName.Trim()
              shortcutPath = $_.FullName
              targetPath = $target
              iconLocation = $sc.IconLocation
              source = 'startmenu'
            }
          }
        }
      }
    }

    @{
      registry = @($regItems)
      shortcuts = @($shortcuts)
    } | ConvertTo-Json -Depth 4 -Compress
  `;

  let raw = { registry: [], shortcuts: [] };
  try {
    const { stdout } = await runPowerShell(psScript, 45000);
    if (stdout && stdout.trim()) {
      raw = JSON.parse(stdout.trim());
    }
  } catch (err) {
    console.error('[software-scan] PowerShell error:', err.message);
  }

  const byKey = new Map();
  const shortcutsByNorm = new Map();

  for (const sc of raw.shortcuts || []) {
    if (!sc?.name || !sc?.targetPath) continue;
    const norm = sc.name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
    if (norm && !shortcutsByNorm.has(norm)) {
      shortcutsByNorm.set(norm, sc);
    }
  }

  for (const item of raw.registry || []) {
    if (!item?.name) continue;
    // Skip Microsoft Visual C++ redistributables & tiny runtime noise
    if (/^(microsoft visual c\+\+|windows sdk|vs_|kb\d+|update for|security update)/i.test(item.name)) {
      continue;
    }

    const norm = item.name.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
    if (!norm) continue;

    const iconFile = normalizePath(item.displayIcon);
    const isUninstallerExe = (p) => /\\[^\\]*(unins|uninstall|setup|remover)[^\\]*\.exe$/i.test(p);
    let exePath =
      iconFile.toLowerCase().endsWith('.exe') && !isUninstallerExe(iconFile) && existsSync(iconFile)
        ? iconFile
        : '';

    // Try matching with a Start Menu shortcut for better launchable exe
    let shortcutPath = '';
    const matchedSc = shortcutsByNorm.get(norm);
    if (matchedSc) {
      shortcutPath = matchedSc.shortcutPath;
      if (!exePath && existsSync(matchedSc.targetPath) && !isUninstallerExe(matchedSc.targetPath)) {
        exePath = matchedSc.targetPath;
      }
      shortcutsByNorm.delete(norm);
    }

    const installLocation = item.installLocation && existsSync(item.installLocation)
      ? item.installLocation
      : exePath
        ? path.dirname(exePath)
        : '';

    const app = {
      id: makeAppId(item.name, item.publisher),
      name: item.name,
      version: item.version || '',
      publisher: item.publisher || '未知发布者',
      installLocation,
      exePath,
      shortcutPath,
      iconSource: existsSync(iconFile) ? iconFile : exePath || shortcutPath || '',
      uninstallString: item.uninstallString || '',
      sizeBytes: (item.estimatedSizeKB || 0) * 1024,
      installDate: item.installDate || '',
      defaultCategory: guessCategory(item.name, item.publisher, exePath || installLocation),
      isCustom: false,
      canLaunch: Boolean(exePath || shortcutPath),
    };

    const existing = byKey.get(norm);
    if (!existing || (!existing.canLaunch && app.canLaunch) || (!existing.sizeBytes && app.sizeBytes)) {
      byKey.set(norm, app);
    }
  }

  // Add remaining Start Menu apps that weren't in Registry (e.g. portable/scoop/store apps)
  for (const [norm, sc] of shortcutsByNorm.entries()) {
    if (byKey.has(norm)) continue;
    if (/^(readme|help|license|manual|website|documentation|uninstall)/i.test(sc.name)) continue;
    const exePath = sc.targetPath || '';
    const app = {
      id: makeAppId(sc.name, 'startmenu'),
      name: sc.name,
      version: '',
      publisher: '开始菜单应用',
      installLocation: exePath ? path.dirname(exePath) : '',
      exePath,
      shortcutPath: sc.shortcutPath || '',
      iconSource: existsSync(exePath) ? exePath : sc.shortcutPath || '',
      uninstallString: '',
      sizeBytes: 0,
      installDate: '',
      defaultCategory: guessCategory(sc.name, '', exePath),
      isCustom: false,
      canLaunch: Boolean(exePath || sc.shortcutPath),
    };
    byKey.set(norm, app);
  }

  softwareCache = Array.from(byKey.values()).sort((a, b) => {
    if (a.canLaunch !== b.canLaunch) return a.canLaunch ? -1 : 1;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
  lastScannedAt = Date.now();

  return mergeSoftwareWithMeta(softwareCache, state);
}

function mergeSoftwareWithMeta(apps, state) {
  const customApps = (state.customApps || []).map((c) => ({
    ...c,
    defaultCategory: c.category || guessCategory(c.name, c.publisher, c.exePath),
    isCustom: true,
    canLaunch: Boolean(c.exePath && existsSync(c.exePath)),
  }));

  const combined = [...customApps, ...apps];
  return combined.map((app) => {
    const meta = state.softwareMeta?.[app.id] || {};
    return {
      ...app,
      category: meta.category || app.defaultCategory,
      pinned: Boolean(meta.pinned),
      note: meta.note || '',
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      launchCount: meta.launchCount || 0,
      lastLaunchedAt: meta.lastLaunchedAt || null,
      hasIcon: Boolean(app.iconSource && existsSync(app.iconSource)),
    };
  });
}

// Concurrency limiter for PowerShell icon extraction
const iconInFlight = new Map();
let activeExtractions = 0;
const waitQueue = [];

function acquireSlot() {
  if (activeExtractions < 4) {
    activeExtractions += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => waitQueue.push(resolve));
}

function releaseSlot() {
  activeExtractions -= 1;
  const next = waitQueue.shift();
  if (next) {
    activeExtractions += 1;
    next();
  }
}

export async function getSoftwareIconPng(appId) {
  await ensureDataDirs();
  const cacheFile = path.join(ICON_CACHE_DIR, `${appId}.png`);
  if (existsSync(cacheFile)) return cacheFile;

  const state = await loadState();
  const apps = await scanInstalledSoftware(false);
  const app = apps.find((a) => a.id === appId);
  if (!app || !app.iconSource || !existsSync(app.iconSource)) {
    return null;
  }

  if (iconInFlight.has(appId)) {
    return iconInFlight.get(appId);
  }

  const job = (async () => {
    await acquireSlot();
    try {
      const srcEsc = app.iconSource.replace(/'/g, "''");
      const dstEsc = cacheFile.replace(/'/g, "''");
      const ps = `
        Add-Type -AssemblyName System.Drawing
        try {
          $src = '${srcEsc}'
          $icon = $null
          if ($src -match '\\.ico$') {
            $icon = New-Object System.Drawing.Icon($src, 48, 48)
          }
          if ($icon -eq $null) {
            $icon = [System.Drawing.Icon]::ExtractAssociatedIcon($src)
          }
          if ($icon -ne $null) {
            $bmp = $icon.ToBitmap()
            $bmp.Save('${dstEsc}', [System.Drawing.Imaging.ImageFormat]::Png)
            $bmp.Dispose()
            $icon.Dispose()
            Write-Output 'OK'
          }
        } catch {}
      `;
      await runPowerShell(ps, 30000);
      return existsSync(cacheFile) ? cacheFile : null;
    } catch {
      return null;
    } finally {
      releaseSlot();
      iconInFlight.delete(appId);
    }
  })();

  iconInFlight.set(appId, job);
  return job;
}

export async function launchSoftware(appId) {
  const state = await loadState();
  const apps = await scanInstalledSoftware(false);
  const app = apps.find((a) => a.id === appId);
  if (!app) throw new Error('未找到该软件');

  const target = app.shortcutPath && existsSync(app.shortcutPath)
    ? app.shortcutPath
    : app.exePath && existsSync(app.exePath)
      ? app.exePath
      : null;

  if (!target) {
    throw new Error('该软件未检测到可直接启动的执行文件');
  }

  const child = spawn('cmd.exe', ['/c', 'start', '""', target], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();

  const prev = state.softwareMeta[appId] || {};
  state.softwareMeta[appId] = {
    ...prev,
    launchCount: (prev.launchCount || 0) + 1,
    lastLaunchedAt: Date.now(),
  };
  await saveState(state);
  return state.softwareMeta[appId];
}

export async function uninstallSoftware(appId) {
  const apps = await scanInstalledSoftware(false);
  const app = apps.find((a) => a.id === appId);
  if (!app || !app.uninstallString) {
    throw new Error('该软件未提供系统卸载程序');
  }
  const child = spawn('cmd.exe', ['/c', app.uninstallString], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
  return { launched: true };
}

export async function addCustomSoftware({ name, exePath, category, note }) {
  if (!exePath || !existsSync(exePath)) {
    throw new Error('请选择有效的本地可执行文件');
  }
  const state = await loadState();
  const cleanName = (name || path.basename(exePath, path.extname(exePath))).trim();
  const item = {
    id: makeId('custom_app'),
    name: cleanName,
    version: '便携版 / 自定义',
    publisher: '手动添加',
    installLocation: path.dirname(exePath),
    exePath,
    shortcutPath: exePath.toLowerCase().endsWith('.lnk') ? exePath : '',
    iconSource: exePath,
    uninstallString: '',
    sizeBytes: 0,
    installDate: new Date().toISOString().slice(0, 10).replace(/-/g, ''),
    category: category || guessCategory(cleanName, '', exePath),
    isCustom: true,
  };
  state.customApps.unshift(item);
  if (note) {
    state.softwareMeta[item.id] = { note, pinned: true };
  } else {
    state.softwareMeta[item.id] = { pinned: true };
  }
  await saveState(state);
  return item;
}

export async function removeCustomSoftware(appId) {
  const state = await loadState();
  state.customApps = state.customApps.filter((a) => a.id !== appId);
  delete state.softwareMeta[appId];
  await saveState(state);
}

export async function updateSoftwareMeta(appId, patch) {
  const state = await loadState();
  state.softwareMeta[appId] = {
    ...(state.softwareMeta[appId] || {}),
    ...patch,
  };
  await saveState(state);
  return state.softwareMeta[appId];
}
