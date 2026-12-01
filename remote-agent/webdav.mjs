/**
 * Zero-dependency High-Speed RFC 4918 + RFC 4331 WebDAV Server for Windows File Explorer (WebClient)
 * - Mounts clean drive roots (`/dav/C/`, `/dav/D/`, `/dav/E/`, ...) with NO clutter folders.
 * - Reports real remote disk capacity via RFC 4331 `<D:quota-available-bytes>` & `<D:quota-used-bytes>`.
 * - Keeps HTTP/1.1 Keep-Alive warm (drains PROPFIND/LOCK bodies + TCP_NODELAY + parallel stat batching).
 * - Mount script auto-adds Tailscale `100.*;*.ts.net` to Windows ProxyOverride so Clash/v2ray proxies
 *   never bottleneck Tailscale WebDAV traffic!
 */
import fs from 'node:fs/promises';
import { existsSync, createReadStream, createWriteStream, statSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const IGNORED_DAV_NAMES = new Set([
  '$recycle.bin',
  'system volume information',
  'pagefile.sys',
  'hiberfil.sys',
  'swapfile.sys',
  'dumpstack.log',
  'dumpstack.log.tmp',
  'config.msi',
  'recovery',
  'desktop.ini',
  'thumbs.db',
]);

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function encodeHrefPath(segments, isCollection) {
  const encoded = segments.map((s) => encodeURIComponent(s)).join('/');
  const base = encoded ? `/dav/${encoded}` : '/dav';
  return isCollection ? `${base}/` : base;
}

/**
 * Drain unread request body so Node.js HTTP/1.1 keeps the TCP socket alive across PROPFIND/LOCK calls!
 */
function drainRequestBody(req) {
  return new Promise((resolve) => {
    if (req.complete || req.readableEnded) return resolve();
    req.on('data', () => {});
    req.once('end', resolve);
    req.once('error', resolve);
    req.once('close', resolve);
    req.resume();
  });
}

export function checkWebDavAuth(req, expectedToken) {
  const headerToken = req.headers['x-agent-token'];
  if (headerToken && String(headerToken).trim() === expectedToken) return true;

  const auth = String(req.headers.authorization || '');
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim() === expectedToken;
  }
  if (auth.startsWith('Basic ')) {
    try {
      const decoded = Buffer.from(auth.slice(6).trim(), 'base64').toString('utf8');
      const colonIdx = decoded.indexOf(':');
      if (colonIdx !== -1) {
        const pass = decoded.slice(colonIdx + 1);
        if (pass === expectedToken) return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function buildMountBatScript({ nodeName, host, port, token, driveLetter = 'Y' }) {
  const drive = String(driveLetter || 'Y').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 1) || 'Y';
  const davUrl = `http://${host}:${port}/dav`;
  const uncUrl = `\\\\${host}@${port}\\DavWWWRoot\\dav`;
  const safeLabel = String(nodeName || host).replace(/['"`]/g, '').trim();

  // 1) One-time elevated WebClient setup (BasicAuthLevel=2, 4GB file limit, Automatic service)
  const elevatePs = [
    "$p = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\WebClient\\Parameters'",
    'Set-ItemProperty -Path $p -Name BasicAuthLevel -Value 2 -Type DWord',
    'Set-ItemProperty -Path $p -Name FileSizeLimitInBytes -Value 4294967295 -Type DWord',
    'Set-Service -Name WebClient -StartupType Automatic',
    'Restart-Service -Name WebClient -Force',
  ].join('; ');
  const elevateB64 = Buffer.from(elevatePs, 'utf16le').toString('base64');

  // 2) Speed optimizer (non-admin HKCU):
  //    - Bypass system proxy (Clash/v2ray) for Tailscale 100.* & *.ts.net so WebDAV goes direct P2P!
  //    - Disable WPAD auto-detect lag when no system proxy is enabled.
  //    - Notify WinInet immediately so zero reboot is needed!
  const speedPs = [
    "$k = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'",
    '$cur = Get-ItemProperty -Path $k -ErrorAction SilentlyContinue',
    "$ov = [string]($cur.ProxyOverride)",
    "$parts = @($ov -split ';' | Where-Object { $_.Trim() -ne '' })",
    "foreach ($need in @('100.*','*.ts.net','192.168.*','10.*','<local>')) { if ($parts -notcontains $need) { $parts += $need } }",
    "Set-ItemProperty -Path $k -Name ProxyOverride -Value ($parts -join ';')",
    'if (-not $cur.ProxyEnable -or $cur.ProxyEnable -eq 0) {',
    "  Set-ItemProperty -Path $k -Name AutoDetect -Value 0 -Type DWord -ErrorAction SilentlyContinue",
    "  $ck = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings\\Connections'",
    "  $cs = (Get-ItemProperty -Path $ck -Name DefaultConnectionSettings -ErrorAction SilentlyContinue).DefaultConnectionSettings",
    '  if ($cs -and $cs.Length -gt 8 -and (($cs[8] -band 8) -ne 0)) { $cs[8] = ($cs[8] -band 247); Set-ItemProperty -Path $ck -Name DefaultConnectionSettings -Value $cs }',
    '}',
    'try { Add-Type -TypeDefinition \'using System; using System.Runtime.InteropServices; public static class WinInetRefresh { [DllImport("wininet.dll", SetLastError=true)] public static extern bool InternetSetOption(IntPtr h, int o, IntPtr b, int l); }\' -ErrorAction SilentlyContinue; [WinInetRefresh]::InternetSetOption([IntPtr]::Zero, 39, [IntPtr]::Zero, 0) | Out-Null; [WinInetRefresh]::InternetSetOption([IntPtr]::Zero, 37, [IntPtr]::Zero, 0) | Out-Null } catch {}',
  ].join('\n');
  const speedB64 = Buffer.from(speedPs, 'utf16le').toString('base64');

  // 3) Rename drive label in Explorer to friendly name (e.g. "RIKKA (远程电脑)")
  const labelPs = `try { (New-Object -ComObject Shell.Application).NameSpace('${drive}:\\').Self.Name = '${safeLabel} (远程电脑)' } catch {}`;
  const labelB64 = Buffer.from(labelPs, 'utf16le').toString('base64');

  const lines = [
    '@echo off',
    'chcp 65001 >nul',
    `title Mount ${safeLabel} as ${drive}: Drive`,
    'echo ============================================================',
    'echo   DeskCraft Remote Drive Mount Tool (High-Speed WebDAV)',
    `echo   Target Node : ${safeLabel}`,
    `echo   WebDAV URL  : ${davUrl}`,
    `echo   Local Drive : ${drive}:\\`,
    'echo ============================================================',
    'echo.',
    'echo [1/3] Optimizing Tailscale direct-connect bypass (skipping proxy/WPAD lag)...',
    `powershell -NoProfile -EncodedCommand ${speedB64}`,
    'set "NEED_ELEVATE=0"',
    'set "AUTH_LVL="',
    'for /f "tokens=3" %%a in (\'reg query "HKLM\\SYSTEM\\CurrentControlSet\\Services\\WebClient\\Parameters" /v BasicAuthLevel 2^>nul ^| find "BasicAuthLevel"\') do set "AUTH_LVL=%%a"',
    'if /i not "%AUTH_LVL%"=="0x2" set "NEED_ELEVATE=1"',
    'sc query WebClient | find "RUNNING" >nul 2>nul',
    'if errorlevel 1 set "NEED_ELEVATE=1"',
    'if "%NEED_ELEVATE%"=="1" (',
    '  echo [2/3] Enabling Windows WebClient BasicAuth and starting service...',
    '  echo       Please click YES in the UAC administrator prompt ^(one-time only^).',
    `  powershell -NoProfile -Command "Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile -EncodedCommand ${elevateB64}'"`,
    '  timeout /t 2 /nobreak >nul',
    ')',
    `echo [3/3] Mounting ${safeLabel} to ${drive}:\\ ...`,
    `net use ${drive}: /delete /y >nul 2>nul`,
    `net use ${drive}: "${davUrl}" "${token}" /user:deskcraft /persistent:yes`,
    'if errorlevel 1 (',
    '  echo   Retrying with UNC DavWWWRoot syntax...',
    `  net use ${drive}: "${uncUrl}" "${token}" /user:deskcraft /persistent:yes`,
    ')',
    'if errorlevel 1 (',
    '  echo.',
    '  echo [FAILED] Could not mount drive. Please verify:',
    '  echo   1. WebClient service is RUNNING and BasicAuthLevel=2',
    `  echo   2. Target node ${safeLabel} is online at ${host}:${port}`,
    '  pause',
    '  exit /b 1',
    ')',
    `powershell -NoProfile -EncodedCommand ${labelB64}`,
    'echo.',
    `echo [OK] Mounted ${safeLabel} as ${drive}:\\! Opening Windows Explorer...`,
    `start "" explorer.exe ${drive}:\\`,
    'timeout /t 1 /nobreak >nul',
    'exit /b 0',
    '',
  ];
  return lines.join('\r\n');
}

export function createWebDavHandler({ getConfig, getSystemInfo, onLog }) {
  // 15-second quota cache so Explorer's frequent PROPFIND quota probes cost 0ms!
  const quotaCache = new Map();
  const QUOTA_TTL_MS = 15000;

  async function getDriveQuota(rootPath) {
    const key = path.resolve(rootPath).toLowerCase();
    const hit = quotaCache.get(key);
    if (hit && Date.now() - hit.ts < QUOTA_TTL_MS) return hit.value;
    try {
      const st = await fs.statfs(rootPath);
      const total = Number(st.blocks) * Number(st.bsize);
      const avail = Number(st.bavail) * Number(st.bsize);
      const used = Math.max(0, total - avail);
      const val = { avail, used, total };
      quotaCache.set(key, { ts: Date.now(), value: val });
      return val;
    } catch {
      return null;
    }
  }

  async function getAggregateQuota(mounts) {
    const seenRoots = new Set();
    let totalAvail = 0;
    let totalUsed = 0;
    for (const mountPath of mounts.values()) {
      const driveRoot = path.parse(path.resolve(mountPath)).root.toLowerCase();
      if (!driveRoot || seenRoots.has(driveRoot)) continue;
      seenRoots.add(driveRoot);
      const q = await getDriveQuota(driveRoot);
      if (q) {
        totalAvail += q.avail;
        totalUsed += q.used;
      }
    }
    if (totalAvail === 0 && totalUsed === 0) return null;
    return { avail: totalAvail, used: totalUsed };
  }

  async function getVirtualMounts() {
    const cfg = getConfig();
    const sys = await getSystemInfo();
    const mounts = new Map();

    if (cfg.allowAllDrives) {
      // Clean drive-roots-only view (C, D, E, ...) — no duplicate/extra virtual folders!
      for (const d of sys.drives || ['C:\\']) {
        const letter = d.replace(/[^A-Za-z]/g, '').toUpperCase();
        if (letter) mounts.set(letter, `${letter}:\\`);
      }
    } else {
      for (const root of cfg.allowedRoots || []) {
        const resolved = path.resolve(root);
        if (!existsSync(resolved)) continue;
        let label = path.basename(resolved) || resolved.replace(/[^A-Za-z0-9]/g, '');
        if (mounts.has(label)) label = `${label}_${mounts.size + 1}`;
        mounts.set(label, resolved);
      }
    }
    return mounts;
  }

  async function resolveDavPath(urlPathname) {
    const relRaw = urlPathname.replace(/^\/dav\/?/, '');
    const segments = relRaw
      ? relRaw.split('/').filter(Boolean).map((s) => decodeURIComponent(s))
      : [];

    const mounts = await getVirtualMounts();
    if (segments.length === 0) {
      return { isVirtualRoot: true, segments: [], fsPath: null, mounts };
    }

    const [mountName, ...rest] = segments;
    let mountRoot = mounts.get(mountName);
    let canonicalMount = mountName;
    if (!mountRoot) {
      for (const [k, v] of mounts.entries()) {
        if (k.toLowerCase() === mountName.toLowerCase()) {
          mountRoot = v;
          canonicalMount = k;
          break;
        }
      }
    }
    if (!mountRoot) return null;

    const fullPath = rest.length > 0 ? path.resolve(mountRoot, ...rest) : mountRoot;
    const normRoot = path.resolve(mountRoot).toLowerCase();
    const normFull = path.resolve(fullPath).toLowerCase();
    if (normFull !== normRoot && !normFull.startsWith(normRoot.endsWith(path.sep) ? normRoot : normRoot + path.sep)) {
      return null;
    }

    return {
      isVirtualRoot: false,
      segments: [canonicalMount, ...rest],
      mountRoot,
      fsPath: fullPath,
      mounts,
    };
  }

  function buildPropResponse(
    href,
    displayName,
    isDir,
    size = 0,
    mtime = new Date(),
    birthtime = new Date(),
    quota = null
  ) {
    const resourceType = isDir ? '<D:resourcetype><D:collection/></D:resourcetype>' : '<D:resourcetype/>';
    const contentLength = isDir ? '' : `<D:getcontentlength>${size}</D:getcontentlength>`;
    const etag = `<D:getetag>"${Math.floor(mtime.getTime())}-${isDir ? 'd' : size}"</D:getetag>`;
    const quotaXml =
      isDir && quota
        ? `<D:quota-available-bytes>${Math.floor(quota.avail)}</D:quota-available-bytes><D:quota-used-bytes>${Math.floor(quota.used)}</D:quota-used-bytes>`
        : '';
    return `<D:response><D:href>${escapeXml(href)}</D:href><D:propstat><D:prop><D:displayname>${escapeXml(displayName)}</D:displayname>${resourceType}${contentLength}${etag}${quotaXml}<D:getlastmodified>${mtime.toUTCString()}</D:getlastmodified><D:creationdate>${birthtime.toISOString()}</D:creationdate></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
  }

  async function statEntriesParallel(dirPath, entries, concurrency = 32) {
    const filtered = entries.filter((e) => !IGNORED_DAV_NAMES.has(e.name.toLowerCase()));
    const results = new Array(filtered.length);
    let idx = 0;
    const worker = async () => {
      while (idx < filtered.length) {
        const cur = idx++;
        const entry = filtered[cur];
        const childPath = path.join(dirPath, entry.name);
        try {
          const cst = await fs.stat(childPath);
          results[cur] = { name: entry.name, st: cst };
        } catch {
          results[cur] = null;
        }
      }
    };
    const count = Math.min(concurrency, filtered.length);
    await Promise.all(Array.from({ length: count }, worker));
    return results.filter(Boolean);
  }

  const KEEP_ALIVE_HEADERS = {
    Connection: 'keep-alive',
    'Keep-Alive': 'timeout=60, max=1000',
  };

  return async function handleWebDav(req, res, urlObj) {
    try { req.socket?.setNoDelay(true); } catch {}
    const cfg = getConfig();
    if (!cfg.webdavEnabled) {
      await drainRequestBody(req);
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', ...KEEP_ALIVE_HEADERS });
      return res.end('WebDAV 未开启');
    }

    if (req.method === 'OPTIONS') {
      await drainRequestBody(req);
      res.writeHead(200, {
        DAV: '1, 2',
        'MS-Author-Via': 'DAV',
        Allow: 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, MKCOL, MOVE, COPY, LOCK, UNLOCK',
        'Content-Length': '0',
        ...KEEP_ALIVE_HEADERS,
      });
      return res.end();
    }

    if (!checkWebDavAuth(req, cfg.token)) {
      await drainRequestBody(req);
      res.writeHead(401, {
        'WWW-Authenticate': 'Basic realm="DeskCraft WebDAV"',
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Length': '12',
        ...KEEP_ALIVE_HEADERS,
      });
      return res.end('Unauthorized');
    }

    const method = req.method.toUpperCase();
    const clientIp = String(req.socket?.remoteAddress || '');

    // Drain body on non-PUT methods so HTTP/1.1 Keep-Alive NEVER drops!
    if (method !== 'PUT') {
      await drainRequestBody(req);
    }

    try {
      const resolved = await resolveDavPath(urlObj.pathname);
      if (!resolved) {
        res.writeHead(404, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
        return res.end();
      }

      if (method === 'PROPFIND') {
        const depth = String(req.headers.depth ?? '1');
        const responses = [];
        const now = new Date();

        if (resolved.isVirtualRoot) {
          const rootQuota = await getAggregateQuota(resolved.mounts);
          responses.push(buildPropResponse('/dav/', cfg.nodeName || 'DeskCraft', true, 0, now, now, rootQuota));
          if (depth !== '0') {
            const mountItems = await Promise.all(
              Array.from(resolved.mounts.entries()).map(async ([mountName, mountPath]) => {
                let mtime = now;
                let btime = now;
                try {
                  const st = await fs.stat(mountPath);
                  mtime = st.mtime;
                  btime = st.birthtime;
                } catch {}
                const q = await getDriveQuota(mountPath);
                return buildPropResponse(encodeHrefPath([mountName], true), mountName, true, 0, mtime, btime, q);
              })
            );
            responses.push(...mountItems);
          }
        } else {
          if (!existsSync(resolved.fsPath)) {
            res.writeHead(404, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
            return res.end();
          }
          const st = await fs.stat(resolved.fsPath);
          const isDir = st.isDirectory();
          const disp = resolved.segments[resolved.segments.length - 1] || cfg.nodeName;
          const driveQuota = isDir ? await getDriveQuota(resolved.mountRoot || resolved.fsPath) : null;
          responses.push(
            buildPropResponse(
              encodeHrefPath(resolved.segments, isDir),
              disp,
              isDir,
              isDir ? 0 : st.size,
              st.mtime,
              st.birthtime,
              driveQuota
            )
          );

          if (isDir && depth !== '0') {
            let entries = [];
            try {
              entries = await fs.readdir(resolved.fsPath, { withFileTypes: true });
            } catch {
              entries = [];
            }
            const statList = await statEntriesParallel(resolved.fsPath, entries, 32);
            for (const item of statList) {
              const cDir = item.st.isDirectory();
              responses.push(
                buildPropResponse(
                  encodeHrefPath([...resolved.segments, item.name], cDir),
                  item.name,
                  cDir,
                  cDir ? 0 : item.st.size,
                  item.st.mtime,
                  item.st.birthtime,
                  null
                )
              );
            }
          }
        }

        const xml = `<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:">${responses.join('')}</D:multistatus>`;
        const buf = Buffer.from(xml, 'utf8');
        res.writeHead(207, {
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Length': buf.length,
          DAV: '1, 2',
          ...KEEP_ALIVE_HEADERS,
        });
        onLog?.('DAV', `PROPFIND ${urlObj.pathname}`, 207, clientIp);
        return res.end(buf);
      }

      if (method === 'GET' || method === 'HEAD') {
        if (resolved.isVirtualRoot || !existsSync(resolved.fsPath)) {
          res.writeHead(resolved.isVirtualRoot ? 200 : 404, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
          return res.end();
        }
        const st = statSync(resolved.fsPath);
        if (st.isDirectory()) {
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
          return res.end();
        }
        const fileSize = st.size;
        const etag = `"${Math.floor(st.mtimeMs)}-${fileSize}"`;
        const range = req.headers.range;
        if (range) {
          const parts = range.replace(/bytes=/, '').split('-');
          const start = parseInt(parts[0], 10);
          const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
          const s = Number.isNaN(start) ? 0 : Math.min(start, fileSize - 1);
          const e = Number.isNaN(end) ? fileSize - 1 : Math.min(end, fileSize - 1);
          res.writeHead(206, {
            'Content-Range': `bytes ${s}-${e}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': e - s + 1,
            'Last-Modified': st.mtime.toUTCString(),
            ETag: etag,
            'Content-Type': 'application/octet-stream',
            ...KEEP_ALIVE_HEADERS,
          });
          if (method === 'HEAD') return res.end();
          return createReadStream(resolved.fsPath, { start: s, end: e, highWaterMark: 256 * 1024 }).pipe(res);
        }
        res.writeHead(200, {
          'Content-Length': fileSize,
          'Accept-Ranges': 'bytes',
          'Last-Modified': st.mtime.toUTCString(),
          ETag: etag,
          'Content-Type': 'application/octet-stream',
          ...KEEP_ALIVE_HEADERS,
        });
        if (method === 'HEAD') return res.end();
        onLog?.('DAV', `GET ${path.basename(resolved.fsPath)}`, 200, clientIp);
        return createReadStream(resolved.fsPath, { highWaterMark: 256 * 1024 }).pipe(res);
      }

      if (method === 'LOCK') {
        const token = `opaquelocktoken:${crypto.randomUUID()}`;
        const xml = `<?xml version="1.0" encoding="utf-8"?><D:prop xmlns:D="DAV:"><D:lockdiscovery><D:activelock><D:locktype><D:write/></D:locktype><D:lockscope><D:exclusive/></D:lockscope><D:depth>0</D:depth><D:owner><D:href>deskcraft</D:href></D:owner><D:timeout>Second-3600</D:timeout><D:locktoken><D:href>${token}</D:href></D:locktoken></D:activelock></D:lockdiscovery></D:prop>`;
        const buf = Buffer.from(xml, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Length': buf.length,
          'Lock-Token': `<${token}>`,
          ...KEEP_ALIVE_HEADERS,
        });
        return res.end(buf);
      }

      if (method === 'UNLOCK') {
        res.writeHead(204, KEEP_ALIVE_HEADERS);
        return res.end();
      }

      if (method === 'PROPPATCH') {
        const xml = `<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:"><D:response><D:href>${escapeXml(urlObj.pathname)}</D:href><D:propstat><D:prop/><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response></D:multistatus>`;
        const buf = Buffer.from(xml, 'utf8');
        res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8', 'Content-Length': buf.length, ...KEEP_ALIVE_HEADERS });
        return res.end(buf);
      }

      if (!cfg.allowWrite) {
        res.writeHead(403, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
        return res.end();
      }

      if (method === 'PUT') {
        if (resolved.isVirtualRoot) {
          await drainRequestBody(req);
          res.writeHead(405, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
          return res.end();
        }
        const existed = existsSync(resolved.fsPath);
        await fs.mkdir(path.dirname(resolved.fsPath), { recursive: true });
        await new Promise((resolve, reject) => {
          const ws = createWriteStream(resolved.fsPath, { highWaterMark: 256 * 1024 });
          req.pipe(ws);
          ws.on('finish', resolve);
          ws.on('error', reject);
          req.on('error', reject);
        });
        onLog?.('DAV', `PUT ${path.basename(resolved.fsPath)}`, existed ? 204 : 201, clientIp);
        res.writeHead(existed ? 204 : 201, KEEP_ALIVE_HEADERS);
        return res.end();
      }

      if (method === 'MKCOL') {
        if (resolved.isVirtualRoot || existsSync(resolved.fsPath)) {
          res.writeHead(405, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
          return res.end();
        }
        await fs.mkdir(resolved.fsPath, { recursive: true });
        onLog?.('DAV', `MKCOL ${path.basename(resolved.fsPath)}`, 201, clientIp);
        res.writeHead(201, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
        return res.end();
      }

      if (method === 'DELETE') {
        if (resolved.isVirtualRoot || resolved.segments.length <= 1) {
          res.writeHead(403, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
          return res.end();
        }
        if (!existsSync(resolved.fsPath)) {
          res.writeHead(404, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
          return res.end();
        }
        await fs.rm(resolved.fsPath, { recursive: true, force: true });
        onLog?.('DAV', `DELETE ${path.basename(resolved.fsPath)}`, 204, clientIp);
        res.writeHead(204, KEEP_ALIVE_HEADERS);
        return res.end();
      }

      if (method === 'MOVE' || method === 'COPY') {
        if (resolved.isVirtualRoot || resolved.segments.length <= 1) {
          res.writeHead(403, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
          return res.end();
        }
        const destHeader = String(req.headers.destination || '');
        if (!destHeader) {
          res.writeHead(400, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
          return res.end();
        }
        const destUrl = new URL(destHeader, `http://${req.headers.host || '127.0.0.1'}`);
        const destResolved = await resolveDavPath(destUrl.pathname);
        if (!destResolved || destResolved.isVirtualRoot) {
          res.writeHead(403, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
          return res.end();
        }
        await fs.mkdir(path.dirname(destResolved.fsPath), { recursive: true });
        if (method === 'MOVE') {
          await fs.rename(resolved.fsPath, destResolved.fsPath);
        } else {
          await fs.cp(resolved.fsPath, destResolved.fsPath, { recursive: true });
        }
        onLog?.('DAV', `${method} ${path.basename(resolved.fsPath)}`, 201, clientIp);
        res.writeHead(201, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
        return res.end();
      }

      res.writeHead(405, { 'Content-Length': '0', ...KEEP_ALIVE_HEADERS });
      return res.end();
    } catch (err) {
      onLog?.('DAV-ERR', `${method} ${urlObj.pathname}: ${err.message}`, 500, clientIp);
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', ...KEEP_ALIVE_HEADERS });
      return res.end(err.message);
    }
  };
}
