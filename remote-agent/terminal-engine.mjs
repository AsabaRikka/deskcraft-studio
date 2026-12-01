/**
 * Remote PowerShell Terminal Engine (Zero Dependencies)
 * Provides stateful working directory (cwd), real-time streaming stdout/stderr (NDJSON),
 * and Ctrl+C process tree termination — similar to Remote-SSH terminal!
 */
import { spawn, execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const sessions = new Map();
const CWD_MARKER = '__DESKCRAFT_CWD__:';

function getOrCreateSession(sessionId, initialCwd) {
  let s = sessions.get(sessionId);
  if (!s) {
    const startDir =
      initialCwd && existsSync(initialCwd) ? path.resolve(initialCwd) : os.homedir();
    s = {
      id: sessionId,
      cwd: startDir,
      activeProc: null,
      updatedAt: Date.now(),
    };
    sessions.set(sessionId, s);
  } else if (initialCwd && existsSync(initialCwd) && !s.activeProc) {
    s.cwd = path.resolve(initialCwd);
  }
  s.updatedAt = Date.now();
  return s;
}

export function execRemoteCommand(req, res, { sessionId = 'default', command = '', cwd = '' }) {
  const session = getOrCreateSession(sessionId, cwd);
  const cmdText = String(command || '').trim();
  if (!cmdText) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify({ error: '请输入要执行的命令' }));
  }

  // Kill any previously lingering command in this session
  if (session.activeProc && !session.activeProc.killed) {
    try {
      execFile('taskkill.exe', ['/PID', String(session.activeProc.pid), '/T', '/F'], () => {});
    } catch {}
    session.activeProc = null;
  }

  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
  });

  const emit = (obj) => {
    if (!res.writableEnded) {
      res.write(JSON.stringify(obj) + '\n');
    }
  };

  // Run command in PowerShell with UTF-8 output and emit final working directory so `cd` persists!
  const safeCwd = session.cwd.replace(/'/g, "''");
  const psWrapper = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
Set-Location -LiteralPath '${safeCwd}'
try {
${cmdText}
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
}
Write-Output ("${CWD_MARKER}" + (Get-Location).Path)
`;

  const encoded = Buffer.from(psWrapper, 'utf16le').toString('base64');
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    {
      cwd: session.cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  session.activeProc = child;
  emit({ type: 'start', pid: child.pid, cwd: session.cwd });

  let stdoutCarry = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutCarry += chunk;
    const lines = stdoutCarry.split(/\r?\n/);
    stdoutCarry = lines.pop() || '';
    for (const line of lines) {
      if (line.startsWith(CWD_MARKER)) {
        const nextDir = line.slice(CWD_MARKER.length).trim();
        if (nextDir && existsSync(nextDir)) {
          session.cwd = nextDir;
          emit({ type: 'cwd', cwd: nextDir });
        }
      } else {
        emit({ type: 'stdout', data: line + '\n' });
      }
    }
  });

  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    emit({ type: 'stderr', data: chunk });
  });

  child.on('close', (code) => {
    if (stdoutCarry) {
      if (stdoutCarry.startsWith(CWD_MARKER)) {
        const nextDir = stdoutCarry.slice(CWD_MARKER.length).trim();
        if (nextDir && existsSync(nextDir)) {
          session.cwd = nextDir;
          emit({ type: 'cwd', cwd: nextDir });
        }
      } else {
        emit({ type: 'stdout', data: stdoutCarry });
      }
    }
    if (session.activeProc === child) session.activeProc = null;
    emit({ type: 'exit', code: code ?? 0, cwd: session.cwd });
    res.end();
  });

  child.on('error', (err) => {
    emit({ type: 'stderr', data: err.message + '\n' });
    emit({ type: 'exit', code: 1, cwd: session.cwd });
    res.end();
  });

  req.on('close', () => {
    if (session.activeProc === child && !child.killed) {
      execFile('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], () => {});
      session.activeProc = null;
    }
  });
}

export function killRemoteCommand(sessionId = 'default') {
  const session = sessions.get(sessionId);
  if (session?.activeProc && !session.activeProc.killed) {
    const pid = session.activeProc.pid;
    execFile('taskkill.exe', ['/PID', String(pid), '/T', '/F'], () => {});
    session.activeProc = null;
    return { killed: true, pid };
  }
  return { killed: false };
}
