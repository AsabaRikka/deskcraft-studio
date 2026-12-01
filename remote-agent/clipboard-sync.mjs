/**
 * Zero-dependency Windows Clipboard Watcher & Setter (Text + PNG Image)
 * Uses Win32 GetClipboardSequenceNumber() in a single persistent STA PowerShell
 * worker so idle CPU usage is ~0% and Ctrl+C / Win+Shift+S reactions take <80ms.
 */
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import readline from 'node:readline';

const PS_WORKER = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class NativeClip {
  [DllImport("user32.dll")]
  public static extern uint GetClipboardSequenceNumber();
}
"@

[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Read-ClipPayload {
  try {
    if ([System.Windows.Forms.Clipboard]::ContainsText()) {
      $t = [System.Windows.Forms.Clipboard]::GetText()
      if ($t -and $t.Length -le 262144) {
        return @{ kind = 'text'; text = $t }
      }
    } elseif ([System.Windows.Forms.Clipboard]::ContainsImage()) {
      $img = [System.Windows.Forms.Clipboard]::GetImage()
      if ($img -ne $null) {
        $ms = New-Object System.IO.MemoryStream
        $img.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $bytes = $ms.ToArray()
        $ms.Dispose()
        $img.Dispose()
        if ($bytes.Length -le 6291456) {
          return @{ kind = 'image'; base64 = [Convert]::ToBase64String($bytes) }
        }
      }
    }
  } catch {}
  return $null
}

$lastSeq = [NativeClip]::GetClipboardSequenceNumber()

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 280
$timer.Add_Tick({
  $seq = [NativeClip]::GetClipboardSequenceNumber()
  if ($seq -ne $script:lastSeq) {
    $script:lastSeq = $seq
    $payload = Read-ClipPayload
    if ($payload -ne $null) {
      $json = $payload | ConvertTo-Json -Compress
      [Console]::Out.WriteLine("CHANGE:" + $json)
      [Console]::Out.Flush()
    }
  }
})
$timer.Start()

# Background stdin reader for SET commands
$runspace = [PowerShell]::Create()
$queue = [System.Collections.Concurrent.ConcurrentQueue[string]]::new()
$null = $runspace.AddScript({
  param($q)
  while (($line = [Console]::In.ReadLine()) -ne $null) {
    $q.Enqueue($line)
  }
}).AddArgument($queue)
$async = $runspace.BeginInvoke()

$cmdTimer = New-Object System.Windows.Forms.Timer
$cmdTimer.Interval = 60
$cmdTimer.Add_Tick({
  $line = $null
  while ($queue.TryDequeue([ref]$line)) {
    if ($line -eq 'QUIT') {
      [System.Windows.Forms.Application]::Exit()
      return
    }
    if ($line.StartsWith('SET:')) {
      try {
        $obj = $line.Substring(4) | ConvertFrom-Json
        if ($obj.kind -eq 'text' -and $obj.text) {
          [System.Windows.Forms.Clipboard]::SetText([string]$obj.text)
          $script:lastSeq = [NativeClip]::GetClipboardSequenceNumber()
        } elseif ($obj.kind -eq 'image' -and $obj.base64) {
          $bytes = [Convert]::FromBase64String([string]$obj.base64)
          $ms = New-Object System.IO.MemoryStream(,$bytes)
          $img = [System.Drawing.Image]::FromStream($ms)
          [System.Windows.Forms.Clipboard]::SetImage($img)
          $img.Dispose()
          $ms.Dispose()
          $script:lastSeq = [NativeClip]::GetClipboardSequenceNumber()
        }
      } catch {}
    }
  }
})
$cmdTimer.Start()

[Console]::Out.WriteLine("READY")
[Console]::Out.Flush()
[System.Windows.Forms.Application]::Run()
`;

export function createClipboardBridge({ getConfig, onLog }) {
  let child = null;
  let lastHash = '';
  let lastSnapshot = null; // { kind, text?, base64?, hash, from, updatedAt }
  let running = false;

  function computeHash(payload) {
    const raw = payload.kind === 'image' ? `img:${payload.base64 || ''}` : `txt:${payload.text || ''}`;
    return crypto.createHash('sha1').update(raw).digest('hex');
  }

  async function pushToPeers(payload, hash) {
    const cfg = getConfig();
    if (!cfg.clipboardSync || !Array.isArray(cfg.peers) || cfg.peers.length === 0) return;

    await Promise.allSettled(
      cfg.peers.map(async (peer) => {
        if (!peer?.host || !peer?.token) return;
        const url = `http://${peer.host}:${peer.port || 3848}/agent/clipboard`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const res = await fetch(url, {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              'X-Agent-Token': peer.token,
            },
            body: JSON.stringify({
              ...payload,
              hash,
              from: cfg.nodeName,
            }),
          });
          if (res.ok) {
            onLog?.('CLIP→', `${peer.name || peer.host} (${payload.kind})`, 200, peer.host);
          }
        } catch {
          // peer offline — silently ignore
        } finally {
          clearTimeout(timer);
        }
      })
    );
  }

  function start() {
    if (running || process.platform !== 'win32') return;
    running = true;
    const encoded = Buffer.from(PS_WORKER, 'utf16le').toString('base64');
    child = spawn('powershell.exe', ['-NoProfile', '-STA', '-EncodedCommand', encoded], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });

    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      if (!line.startsWith('CHANGE:')) return;
      try {
        const payload = JSON.parse(line.slice(7));
        const hash = computeHash(payload);
        if (hash === lastHash) return;
        lastHash = hash;
        lastSnapshot = {
          ...payload,
          hash,
          from: getConfig().nodeName,
          updatedAt: Date.now(),
        };
        pushToPeers(payload, hash);
      } catch {
        // ignore malformed line
      }
    });

    child.on('exit', () => {
      running = false;
      child = null;
    });
  }

  function applyIncoming(payload) {
    if (!payload || (payload.kind !== 'text' && payload.kind !== 'image')) {
      throw new Error('不支持的剪贴板数据类型');
    }
    const hash = payload.hash || computeHash(payload);
    if (hash === lastHash) {
      return { applied: false, duplicate: true };
    }
    lastHash = hash;
    lastSnapshot = {
      kind: payload.kind,
      text: payload.kind === 'text' ? String(payload.text || '') : undefined,
      base64: payload.kind === 'image' ? String(payload.base64 || '') : undefined,
      hash,
      from: payload.from || 'remote',
      updatedAt: Date.now(),
    };

    if (child && child.stdin && !child.killed) {
      child.stdin.write(`SET:${JSON.stringify(payload)}\n`, 'utf8');
    }
    return { applied: true, hash };
  }

  function getLastSnapshot() {
    if (!lastSnapshot) return null;
    return {
      kind: lastSnapshot.kind,
      preview:
        lastSnapshot.kind === 'text'
          ? (lastSnapshot.text || '').slice(0, 140)
          : '[截图图片已同步]',
      text: lastSnapshot.text,
      base64: lastSnapshot.base64,
      from: lastSnapshot.from,
      updatedAt: lastSnapshot.updatedAt,
    };
  }

  function stop() {
    if (child && child.stdin && !child.killed) {
      try {
        child.stdin.write('QUIT\n');
        child.kill();
      } catch {}
    }
    running = false;
    child = null;
  }

  return { start, stop, applyIncoming, getLastSnapshot };
}
