import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  TerminalWindow,
  StopCircle,
  Trash,
  PaperPlaneRight,
  ClipboardText,
  ArrowDown,
} from '@phosphor-icons/react';
import type { RemoteHostEntry } from '../types';
import { api } from '../api/client';

interface Props {
  remoteHosts: RemoteHostEntry[];
  initialHostId: string;
  initialCwd?: string;
  onClose: () => void;
  onNotify: (title: string, description?: string, tone?: 'info' | 'success' | 'error') => void;
}

interface TermLine {
  id: string;
  kind: 'cmd' | 'stdout' | 'stderr' | 'sys';
  text: string;
  cwd?: string;
}

const QUICK_CMDS = [
  { label: '目录列表 (ls)', cmd: 'Get-ChildItem | Select-Object Mode, Length, Name | Format-Table -AutoSize' },
  { label: '系统资源', cmd: 'Get-CimInstance Win32_OperatingSystem | Select-Object CSName, FreePhysicalMemory, TotalVisibleMemorySize' },
  { label: '高内存进程', cmd: 'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 10 ProcessName, Id, @{N="MB";E={[math]::Round($_.WorkingSet64/1MB,1)}} | Format-Table -AutoSize' },
  { label: 'Git 状态', cmd: 'git status' },
  { label: '网络 IP', cmd: 'Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.*" } | Select-Object InterfaceAlias, IPAddress | Format-Table -AutoSize' },
];

export function RemoteTerminalModal({
  remoteHosts,
  initialHostId,
  initialCwd = '',
  onClose,
  onNotify,
}: Props) {
  const [hostId, setHostId] = useState(initialHostId || remoteHosts[0]?.id || '');
  const [cwd, setCwd] = useState(initialCwd);
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [running, setRunning] = useState(false);
  const [lines, setLines] = useState<TermLine[]>([
    {
      id: 'welcome',
      kind: 'sys',
      text: '已连接到远程 PowerShell 交互终端（支持持久化 cd 目录切换、实时流式输出与 Ctrl+C 中断）。',
    },
  ]);

  const sessionIdRef = useRef(`term_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeHost = remoteHosts.find((h) => h.id === hostId) || remoteHosts[0] || null;

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [lines]);

  useEffect(() => {
    inputRef.current?.focus();
  }, [hostId]);

  function appendLine(kind: TermLine['kind'], text: string, lineCwd?: string) {
    setLines((prev) => [
      ...prev.slice(-400),
      { id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, kind, text, cwd: lineCwd },
    ]);
  }

  async function runCommand(cmdText: string) {
    const clean = cmdText.trim();
    if (!clean || !activeHost || running) return;

    if (clean === 'clear' || clean === 'cls') {
      setLines([]);
      setCommand('');
      return;
    }

    setCommand('');
    setHistory((prev) => [clean, ...prev.slice(0, 49)]);
    setHistoryIdx(-1);
    appendLine('cmd', clean, cwd || activeHost.name);
    setRunning(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(`/api/remotes/${encodeURIComponent(activeHost.id)}/terminal/exec`, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: sessionIdRef.current,
          command: clean,
          cwd: cwd || '',
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        appendLine('stderr', errData.error || `执行失败 (${res.status})`);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n');
        buffer = parts.pop() || '';
        for (const raw of parts) {
          if (!raw.trim()) continue;
          try {
            const evt = JSON.parse(raw);
            if (evt.type === 'cwd' && evt.cwd) setCwd(evt.cwd);
            else if (evt.type === 'start' && evt.cwd && !cwd) setCwd(evt.cwd);
            else if (evt.type === 'stdout' && evt.data) appendLine('stdout', evt.data);
            else if (evt.type === 'stderr' && evt.data) appendLine('stderr', evt.data);
            else if (evt.type === 'exit' && evt.cwd) setCwd(evt.cwd);
          } catch {
            appendLine('stdout', raw);
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        appendLine('stderr', (err as Error).message);
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }

  async function handleStop() {
    if (!activeHost) return;
    abortRef.current?.abort();
    await api.killRemoteTerminal(activeHost.id, sessionIdRef.current).catch(() => {});
    appendLine('sys', '^C 已中断当前远程命令');
    setRunning(false);
  }

  async function handlePairMutualSsh() {
    if (!activeHost) return;
    appendLine('sys', `正在为本机与 ${activeHost.name} 配置双向 OpenSSH 免密直连（如弹出管理员授权请点「是」）...`);
    try {
      const res = await api.pairRemoteSshMutual(activeHost.id);
      appendLine('sys', `✓ ${res.message}`);
      onNotify('双向 SSH 免密已打通', res.message, 'success');
    } catch (err) {
      const msg = (err as Error).message;
      appendLine('stderr', `双向 SSH 配置失败：${msg}`);
      onNotify('双向 SSH 配置失败', msg, 'error');
    }
  }

  async function handleOpenNativeSsh() {
    if (!activeHost) return;
    try {
      const res = await api.openRemoteSshTerminal(activeHost.id);
      appendLine('sys', `✓ ${res.message}`);
      onNotify('已打开本地交互式终端', res.command, 'success');
    } catch (err) {
      onNotify('打开交互终端失败', (err as Error).message, 'error');
    }
  }

  async function handlePushLocalClip() {
    if (!activeHost) return;
    try {
      const text = await navigator.clipboard.readText();
      if (!text) return onNotify('本机剪贴板为空', undefined, 'info');
      await api.pushRemoteClipboard(activeHost.id, text);
      onNotify(`已推送到 ${activeHost.name} 剪贴板`, text.slice(0, 48), 'success');
    } catch (err) {
      onNotify('推送剪贴板失败', (err as Error).message, 'error');
    }
  }

  async function handlePullRemoteClip() {
    if (!activeHost) return;
    try {
      const res = await api.getRemoteClipboard(activeHost.id);
      if (!res.snapshot?.text) {
        return onNotify(`${activeHost.name} 暂无可拉取的文本剪贴板`, undefined, 'info');
      }
      await navigator.clipboard.writeText(res.snapshot.text);
      onNotify(`已拉取 ${activeHost.name} 剪贴板到本机`, res.snapshot.preview, 'success');
    } catch (err) {
      onNotify('拉取失败', (err as Error).message, 'error');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="远程交互终端"
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[1000px] h-[82vh] rounded-2xl bg-[#0B0E14] text-slate-100 border border-white/12 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Terminal Header */}
        <div className="px-4 py-3 border-b border-white/10 bg-[#111520] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
              <TerminalWindow size={18} weight="duotone" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-bold text-white">远程交互终端</span>
                {remoteHosts.length > 1 ? (
                  <select
                    value={hostId}
                    onChange={(e) => {
                      setHostId(e.target.value);
                      setCwd('');
                    }}
                    className="px-2 py-0.5 rounded-lg bg-white/8 border border-white/12 text-[12px] font-mono text-emerald-300 outline-none cursor-pointer"
                  >
                    {remoteHosts.map((h) => (
                      <option key={h.id} value={h.id} className="bg-[#111520] text-white">
                        {h.name} ({h.host})
                      </option>
                    ))}
                  </select>
                ) : activeHost ? (
                  <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 font-mono text-[11.5px]">
                    {activeHost.name} · {activeHost.host}:{activeHost.port}
                  </span>
                ) : null}
              </div>
              <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                {cwd || '等待首个命令初始化工作目录...'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={handlePairMutualSsh}
              title="一键开启双向 OpenSSH 免密直连（双方均可直接 ssh 别名免密登录）"
              className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/25 text-[11.5px] font-medium text-sky-200 flex items-center gap-1 cursor-pointer"
            >
              <span>双向免密 SSH</span>
            </button>
            <button
              onClick={handleOpenNativeSsh}
              title="直接弹出 Windows Terminal / PowerShell 完整交互式 SSH 窗口"
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/25 text-[11.5px] font-medium text-emerald-200 flex items-center gap-1 cursor-pointer"
            >
              <TerminalWindow size={13} className="text-emerald-400" />
              <span>开原生终端</span>
            </button>
            <button
              onClick={handlePushLocalClip}
              title="将本机当前剪贴板文字发送到对方电脑"
              className="px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 border border-white/10 text-[11.5px] font-medium text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              <ClipboardText size={13} className="text-sky-400" />
              <span>推剪贴板</span>
            </button>
            <button
              onClick={handlePullRemoteClip}
              title="把对方电脑最新剪贴板文字拉取到本机"
              className="px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 border border-white/10 text-[11.5px] font-medium text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              <ArrowDown size={13} className="text-emerald-400" />
              <span>拉剪贴板</span>
            </button>
            <button
              onClick={() => setLines([])}
              title="清屏"
              className="w-8 h-8 rounded-lg bg-white/6 hover:bg-white/12 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <Trash size={14} />
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {/* Quick Command Pills */}
        <div className="px-4 py-2 border-b border-white/8 bg-[#0E121B] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          <span className="text-[11px] text-slate-500 shrink-0 mr-1">快捷命令:</span>
          {QUICK_CMDS.map((q) => (
            <button
              key={q.label}
              disabled={running}
              onClick={() => runCommand(q.cmd)}
              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-blue-500/20 hover:text-blue-200 border border-white/8 text-[11.5px] text-slate-300 transition-colors shrink-0 cursor-pointer disabled:opacity-40"
            >
              {q.label}
            </button>
          ))}
        </div>

        {/* Output Stream */}
        <div
          ref={scrollRef}
          onClick={() => inputRef.current?.focus()}
          className="flex-1 overflow-y-auto p-4 font-mono text-[12.5px] leading-relaxed space-y-1.5"
        >
          {lines.map((l) => {
            if (l.kind === 'cmd') {
              return (
                <div key={l.id} className="pt-1.5 flex items-baseline gap-2">
                  <span className="text-emerald-400 font-semibold shrink-0">
                    PS {activeHost?.name}:{l.cwd}&gt;
                  </span>
                  <span className="text-white font-semibold break-all">{l.text}</span>
                </div>
              );
            }
            if (l.kind === 'stderr') {
              return (
                <pre key={l.id} className="m-0 text-rose-400 whitespace-pre-wrap break-words font-mono">
                  {l.text}
                </pre>
              );
            }
            if (l.kind === 'sys') {
              return (
                <div key={l.id} className="text-sky-400/90 text-[12px]">
                  {l.text}
                </div>
              );
            }
            return (
              <pre key={l.id} className="m-0 text-slate-200 whitespace-pre-wrap break-words font-mono">
                {l.text}
              </pre>
            );
          })}
          {running && (
            <div className="text-amber-300 text-[12px] animate-pulse">正在远端执行中...</div>
          )}
        </div>

        {/* Command Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runCommand(command);
          }}
          className="px-4 py-3 border-t border-white/10 bg-[#111520] flex items-center gap-2.5 shrink-0"
        >
          <span className="font-mono text-[12.5px] font-bold text-emerald-400 shrink-0">
            PS&gt;
          </span>
          <input
            ref={inputRef}
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp' && history.length > 0) {
                e.preventDefault();
                const next = Math.min(history.length - 1, historyIdx + 1);
                setHistoryIdx(next);
                setCommand(history[next]);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (historyIdx <= 0) {
                  setHistoryIdx(-1);
                  setCommand('');
                } else {
                  const next = historyIdx - 1;
                  setHistoryIdx(next);
                  setCommand(history[next]);
                }
              } else if (e.ctrlKey && e.key.toLowerCase() === 'c' && running) {
                e.preventDefault();
                handleStop();
              }
            }}
            placeholder="输入 PowerShell 命令（如 dir / cd D:\Projects / python --version / cls），回车执行..."
            className="flex-1 bg-transparent font-mono text-[13px] text-white placeholder:text-slate-500 outline-none"
          />

          {running ? (
            <button
              type="button"
              onClick={handleStop}
              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <StopCircle size={14} weight="bold" />
              <span>中断</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!command.trim() || !activeHost}
              className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-[12px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <PaperPlaneRight size={13} weight="fill" />
              <span>运行</span>
            </button>
          )}
        </form>
      </motion.div>
    </div>
  );
}
