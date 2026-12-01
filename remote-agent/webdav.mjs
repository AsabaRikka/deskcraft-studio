/**
 * Zero-dependency RFC 4918 WebDAV Server for Windows File Explorer (WebClient)
 * Mounts virtual root `/dav/` exposing Desktop + all local drives (or whitelist roots)
 * so another Tailscale/LAN Windows PC can mount this PC directly as a native `Y:\` drive!
 */
import fs from 'node:fs/promises';
import { existsSync, createReadStream, createWriteStream, statSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const IGNORED_DAV_NAMES = new Set(['$recycle.bin', 'system volume information', 'pagefile.sys', 'hiberfil.sys', 'swapfile.sys']);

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

  // Pre-encode elevated WebClient setup script in UTF-16LE Base64 -> ZERO cmd.exe quote-escaping bugs!
  const elevatePs = [
    "$p = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\WebClient\\Parameters'",
    "Set-ItemProperty -Path $p -Name BasicAuthLevel -Value 2 -Type DWord",
    "Set-ItemProperty -Path $p -Name FileSizeLimitInBytes -Value 4294967295 -Type DWord",
    "Set-Service -Name WebClient -StartupType Automatic",
    "Restart-Service -Name WebClient -Force",
  ].join('; ');
  const elevateB64 = Buffer.from(elevatePs, 'utf16le').toString('base64');

  const lines = [
    '@echo off',
    'chcp 65001 >nul',
    `title Mount ${nodeName} as ${drive}: Drive`,
    'echo ============================================================',
    'echo   DeskCraft Remote Drive Mount Tool (WebDAV)',
    `echo   Target Node : ${nodeName}`,
    `echo   WebDAV URL  : ${davUrl}`,
    `echo   Local Drive : ${drive}:\\`,
    'echo ============================================================',
    'echo.',
    'set "NEED_ELEVATE=0"',
    'set "AUTH_LVL="',
    'for /f "tokens=3" %%a in (\'reg query "HKLM\\SYSTEM\\CurrentControlSet\\Services\\WebClient\\Parameters" /v BasicAuthLevel 2^>nul ^| find "BasicAuthLevel"\') do set "AUTH_LVL=%%a"',
    'if /i not "%AUTH_LVL%"=="0x2" set "NEED_ELEVATE=1"',
    'sc query WebClient | find "RUNNING" >nul 2>nul',
    'if errorlevel 1 set "NEED_ELEVATE=1"',
    'if "%NEED_ELEVATE%"=="1" (',
    '  echo [1/2] Enabling Windows WebClient BasicAuth and starting service...',
    '  echo       Please click YES in the UAC administrator prompt ^(one-time only^).',
    `  powershell -NoProfile -Command "Start-Process powershell.exe -Verb RunAs -Wait -ArgumentList '-NoProfile -EncodedCommand ${elevateB64}'"`,
    '  timeout /t 2 /nobreak >nul',
    ')',
    `echo [2/2] Mounting ${nodeName} to ${drive}:\\ ...`,
    `net use ${drive}: /delete /y >nul 2>nul`,
    `net use ${drive}: "${davUrl}" "${token}" /user:deskcraft /persistent:yes`,
    'if errorlevel 1 (',
    '  echo   Retrying with UNC DavWWWRoot syntax...',
    `  net use ${drive}: "${uncUrl}" "${token}" /user:deskcraft /persistent:yes`,
    ')',
    'if errorlevel 1 (',
    '  echo.',
    '  echo [FAILED] Could not mount drive. Please verify:',
    `  echo   1. WebClient service is RUNNING and BasicAuthLevel=2`,
    `  echo   2. Target node ${nodeName} is online at ${host}:${port}`,
    '  pause',
    '  exit /b 1',
    ')',
    'echo.',
    `echo [OK] Mounted ${nodeName} as ${drive}:\\! Opening Windows Explorer...`,
    `start "" explorer.exe ${drive}:\\`,
    'timeout /t 2 /nobreak >nul',
    'exit /b 0',
    '',
  ];
  return lines.join('\r\n');
}

export function createWebDavHandler({ getConfig, getSystemInfo, onLog }) {
  async function getVirtualMounts() {
    const cfg = getConfig();
    const sys = await getSystemInfo();
    const mounts = new Map();

    if (sys.desktop && existsSync(sys.desktop)) {
      mounts.set('Desktop', path.resolve(sys.desktop));
    }

    if (cfg.allowAllDrives) {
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
    // Strip leading /dav or /dav/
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
    if (!mountRoot) {
      // Case-insensitive mount match for Windows
      for (const [k, v] of mounts.entries()) {
        if (k.toLowerCase() === mountName.toLowerCase()) {
          mountRoot = v;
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

    return { isVirtualRoot: false, segments, fsPath: fullPath, mounts };
  }

  function buildPropResponse(href, displayName, isDir, size = 0, mtime = new Date(), birthtime = new Date()) {
    const resourceType = isDir ? '<D:resourcetype><D:collection/></D:resourcetype>' : '<D:resourcetype/>';
    const contentLength = isDir ? '' : `<D:getcontentlength>${size}</D:getcontentlength>`;
    return `<D:response>
  <D:href>${escapeXml(href)}</D:href>
  <D:propstat>
    <D:prop>
      <D:displayname>${escapeXml(displayName)}</D:displayname>
      ${resourceType}
      ${contentLength}
      <D:getlastmodified>${mtime.toUTCString()}</D:getlastmodified>
      <D:creationdate>${birthtime.toISOString()}</D:creationdate>
      <D:supportedlock>
        <D:lockentry>
          <D:lockscope><D:exclusive/></D:lockscope>
          <D:locktype><D:write/></D:locktype>
        </D:lockentry>
      </D:supportedlock>
    </D:prop>
    <D:status>HTTP/1.1 200 OK</D:status>
  </D:propstat>
</D:response>`;
  }

  return async function handleWebDav(req, res, urlObj) {
    const cfg = getConfig();
    if (!cfg.webdavEnabled) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('WebDAV 未开启，请在托盘面板勾选「开启 WebDAV 网络磁盘服务」');
    }

    // OPTIONS can be probed by Windows WebClient before sending Basic Auth
    if (req.method === 'OPTIONS') {
      res.writeHead(200, {
        DAV: '1, 2',
        'MS-Author-Via': 'DAV',
        Allow: 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, MKCOL, MOVE, COPY, LOCK, UNLOCK',
        'Content-Length': '0',
      });
      return res.end();
    }

    if (!checkWebDavAuth(req, cfg.token)) {
      res.writeHead(401, {
        'WWW-Authenticate': 'Basic realm="DeskCraft WebDAV"',
        'Content-Type': 'text/plain; charset=utf-8',
      });
      return res.end('Unauthorized');
    }

    const method = req.method.toUpperCase();
    const clientIp = String(req.socket?.remoteAddress || '');

    try {
      const resolved = await resolveDavPath(urlObj.pathname);
      if (!resolved) {
        res.writeHead(404);
        return res.end('Not Found');
      }

      if (method === 'PROPFIND') {
        const depth = String(req.headers.depth ?? '1');
        const responses = [];
        const now = new Date();

        if (resolved.isVirtualRoot) {
          responses.push(buildPropResponse('/dav/', cfg.nodeName || 'DeskCraft', true, 0, now, now));
          if (depth !== '0') {
            for (const [mountName, mountPath] of resolved.mounts.entries()) {
              let mtime = now;
              let btime = now;
              try {
                const st = await fs.stat(mountPath);
                mtime = st.mtime;
                btime = st.birthtime;
              } catch {}
              responses.push(buildPropResponse(encodeHrefPath([mountName], true), mountName, true, 0, mtime, btime));
            }
          }
        } else {
          if (!existsSync(resolved.fsPath)) {
            res.writeHead(404);
            return res.end('Not Found');
          }
          const st = await fs.stat(resolved.fsPath);
          const isDir = st.isDirectory();
          const disp = resolved.segments[resolved.segments.length - 1] || cfg.nodeName;
          responses.push(
            buildPropResponse(encodeHrefPath(resolved.segments, isDir), disp, isDir, isDir ? 0 : st.size, st.mtime, st.birthtime)
          );

          if (isDir && depth !== '0') {
            let entries = [];
            try {
              entries = await fs.readdir(resolved.fsPath, { withFileTypes: true });
            } catch {
              entries = [];
            }
            for (const entry of entries) {
              if (IGNORED_DAV_NAMES.has(entry.name.toLowerCase())) continue;
              const childPath = path.join(resolved.fsPath, entry.name);
              try {
                const cst = await fs.stat(childPath);
                const cDir = cst.isDirectory();
                responses.push(
                  buildPropResponse(
                    encodeHrefPath([...resolved.segments, entry.name], cDir),
                    entry.name,
                    cDir,
                    cDir ? 0 : cst.size,
                    cst.mtime,
                    cst.birthtime
                  )
                );
              } catch {
                // Skip EPERM/locked system entries silently
              }
            }
          }
        }

        const xml = `<?xml version="1.0" encoding="utf-8"?>\n<D:multistatus xmlns:D="DAV:">\n${responses.join('\n')}\n</D:multistatus>`;
        const buf = Buffer.from(xml, 'utf8');
        res.writeHead(207, {
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Length': buf.length,
          DAV: '1, 2',
        });
        onLog?.('DAV', `PROPFIND ${urlObj.pathname}`, 207, clientIp);
        return res.end(buf);
      }

      if (method === 'GET' || method === 'HEAD') {
        if (resolved.isVirtualRoot || !existsSync(resolved.fsPath)) {
          res.writeHead(resolved.isVirtualRoot ? 200 : 404);
          return res.end();
        }
        const st = statSync(resolved.fsPath);
        if (st.isDirectory()) {
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end(method === 'HEAD' ? undefined : 'WebDAV Directory');
        }
        const fileSize = st.size;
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
            'Content-Type': 'application/octet-stream',
          });
          if (method === 'HEAD') return res.end();
          return createReadStream(resolved.fsPath, { start: s, end: e }).pipe(res);
        }
        res.writeHead(200, {
          'Content-Length': fileSize,
          'Accept-Ranges': 'bytes',
          'Last-Modified': st.mtime.toUTCString(),
          'Content-Type': 'application/octet-stream',
        });
        if (method === 'HEAD') return res.end();
        onLog?.('DAV', `GET ${path.basename(resolved.fsPath)}`, 200, clientIp);
        return createReadStream(resolved.fsPath).pipe(res);
      }

      if (method === 'LOCK') {
        const token = `opaquelocktoken:${crypto.randomUUID()}`;
        const xml = `<?xml version="1.0" encoding="utf-8"?>
<D:prop xmlns:D="DAV:">
  <D:lockdiscovery>
    <D:activelock>
      <D:locktype><D:write/></D:locktype>
      <D:lockscope><D:exclusive/></D:lockscope>
      <D:depth>0</D:depth>
      <D:owner><D:href>deskcraft</D:href></D:owner>
      <D:timeout>Second-3600</D:timeout>
      <D:locktoken><D:href>${token}</D:href></D:locktoken>
    </D:activelock>
  </D:lockdiscovery>
</D:prop>`;
        const buf = Buffer.from(xml, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Length': buf.length,
          'Lock-Token': `<${token}>`,
        });
        return res.end(buf);
      }

      if (method === 'UNLOCK') {
        res.writeHead(204);
        return res.end();
      }

      if (method === 'PROPPATCH') {
        const xml = `<?xml version="1.0" encoding="utf-8"?>
<D:multistatus xmlns:D="DAV:">
  <D:response>
    <D:href>${escapeXml(urlObj.pathname)}</D:href>
    <D:propstat><D:prop/><D:status>HTTP/1.1 200 OK</D:status></D:propstat>
  </D:response>
</D:multistatus>`;
        const buf = Buffer.from(xml, 'utf8');
        res.writeHead(207, { 'Content-Type': 'application/xml; charset=utf-8', 'Content-Length': buf.length });
        return res.end(buf);
      }

      // Mutating methods require allowWrite
      if (!cfg.allowWrite) {
        res.writeHead(403);
        return res.end('Read-only mode');
      }

      if (method === 'PUT') {
        if (resolved.isVirtualRoot) { res.writeHead(405); return res.end(); }
        const existed = existsSync(resolved.fsPath);
        await fs.mkdir(path.dirname(resolved.fsPath), { recursive: true });
        await new Promise((resolve, reject) => {
          const ws = createWriteStream(resolved.fsPath);
          req.pipe(ws);
          ws.on('finish', resolve);
          ws.on('error', reject);
          req.on('error', reject);
        });
        onLog?.('DAV', `PUT ${path.basename(resolved.fsPath)}`, existed ? 204 : 201, clientIp);
        res.writeHead(existed ? 204 : 201);
        return res.end();
      }

      if (method === 'MKCOL') {
        if (resolved.isVirtualRoot) { res.writeHead(405); return res.end(); }
        if (existsSync(resolved.fsPath)) { res.writeHead(405); return res.end(); }
        await fs.mkdir(resolved.fsPath, { recursive: true });
        onLog?.('DAV', `MKCOL ${path.basename(resolved.fsPath)}`, 201, clientIp);
        res.writeHead(201);
        return res.end();
      }

      if (method === 'DELETE') {
        if (resolved.isVirtualRoot || resolved.segments.length <= 1) { res.writeHead(403); return res.end(); }
        if (!existsSync(resolved.fsPath)) { res.writeHead(404); return res.end(); }
        await fs.rm(resolved.fsPath, { recursive: true, force: true });
        onLog?.('DAV', `DELETE ${path.basename(resolved.fsPath)}`, 204, clientIp);
        res.writeHead(204);
        return res.end();
      }

      if (method === 'MOVE' || method === 'COPY') {
        if (resolved.isVirtualRoot || resolved.segments.length <= 1) { res.writeHead(403); return res.end(); }
        const destHeader = String(req.headers.destination || '');
        if (!destHeader) { res.writeHead(400); return res.end(); }
        const destUrl = new URL(destHeader, `http://${req.headers.host || '127.0.0.1'}`);
        const destResolved = await resolveDavPath(destUrl.pathname);
        if (!destResolved || destResolved.isVirtualRoot) { res.writeHead(403); return res.end(); }
        await fs.mkdir(path.dirname(destResolved.fsPath), { recursive: true });
        if (method === 'MOVE') {
          await fs.rename(resolved.fsPath, destResolved.fsPath);
        } else {
          await fs.cp(resolved.fsPath, destResolved.fsPath, { recursive: true });
        }
        onLog?.('DAV', `${method} ${path.basename(resolved.fsPath)}`, 201, clientIp);
        res.writeHead(201);
        return res.end();
      }

      res.writeHead(405);
      res.end();
    } catch (err) {
      onLog?.('DAV', `${method} ERR`, 500, clientIp);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(err.message);
      }
    }
  };
}
