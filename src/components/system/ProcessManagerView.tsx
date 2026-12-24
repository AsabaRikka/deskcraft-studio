import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Cpu,
  Memory,
  Pulse,
  MagnifyingGlass,
  ArrowsClockwise,
  Pause,
  Play,
  X,
  CaretDown,
  CaretRight,
  FolderOpen,
  StopCircle,
  ShieldCheck,
  Stack,
  ListBullets,
  AppWindow,
} from '@phosphor-icons/react';
import type { ProcessItem, ProcessScanResult } from '../../types';
import {
  formatBytes,
  formatCpuSeconds,
  formatUptime,
  getInitials,
  PRIORITY_LABELS,
} from '../../utils/format';
import { api } from '../../api/client';

interface Props {
  data: ProcessScanResult | null;
  loading: boolean;
  autoRefresh: boolean;
  onToggleAutoRefresh: () => void;
  onRefresh: () => void;
  cpuHistory: number[];
  memHistory: number[];
  selectedPid: number | null;
  onSelectProcess: (proc: ProcessItem) => void;
  onKillPid: (proc: ProcessItem, includeTree?: boolean) => Promise<void>;
  onKillGroup: (name: string, count: number) => Promise<void>;
  onRevealExe: (exePath: string) => void;
}

type ProcFilter = 'all' | 'apps' | 'heavy' | 'user' | 'system';
type ProcSort = 'memory' | 'cpu' | 'name' | 'pid';

interface ProcessGroup {
  key: string;
  name: string;
  displayName: string;
  title: string;
  exePath: string;
  hasIcon: boolean;
  hasWindow: boolean;
  isProtected: boolean;
  isSystemBg: boolean;
  totalMemory: number;
  totalMemoryPercent: number;
  totalCpu: number;
  totalThreads: number;
  primaryPid: number;
  items: ProcessItem[];
}

export function ProcessManagerView({
  data,
  loading,
  autoRefresh,
  onToggleAutoRefresh,
  onRefresh,
  cpuHistory,
  memHistory,
  selectedPid,
  onSelectProcess,
  onKillPid,
  onKillGroup,
  onRevealExe,
}: Props) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ProcFilter>('user');
  const [sortBy, setSortBy] = useState<ProcSort>('memory');
  const [grouped, setGrouped] = useState(true);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [confirmKillKey, setConfirmKillKey] = useState<string | null>(null);
  const [killingKey, setKillingKey] = useState<string | null>(null);

  const processes = data?.processes || [];
  const sys = data?.system;

  const filterCounts = useMemo(() => {
    return {
      all: processes.length,
      apps: processes.filter((p) => p.hasWindow).length,
      heavy: processes.filter((p) => p.memoryBytes >= 200 * 1024 * 1024).length,
      user: processes.filter((p) => !p.isSystemBg).length,
      system: processes.filter((p) => p.isSystemBg).length,
    };
  }, [processes]);

  const filteredProcs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = processes.filter((p) => {
      if (filter === 'apps' && !p.hasWindow) return false;
      if (filter === 'heavy' && p.memoryBytes < 200 * 1024 * 1024) return false;
      if (filter === 'user' && p.isSystemBg) return false;
      if (filter === 'system' && !p.isSystemBg) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.displayName.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        String(p.pid).includes(q) ||
        p.exePath.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'cpu') return b.cpuSeconds - a.cpuSeconds;
      if (sortBy === 'name') return a.displayName.localeCompare(b.displayName, 'zh-CN');
      if (sortBy === 'pid') return a.pid - b.pid;
      return b.memoryBytes - a.memoryBytes;
    });
  }, [processes, filter, query, sortBy]);

  const groups = useMemo<ProcessGroup[]>(() => {
    const map = new Map<string, ProcessGroup>();
    for (const p of filteredProcs) {
      const key = p.name.toLowerCase();
      let g = map.get(key);
      if (!g) {
        g = {
          key,
          name: p.name,
          displayName: p.displayName,
          title: p.title,
          exePath: p.exePath,
          hasIcon: p.hasIcon,
          hasWindow: p.hasWindow,
          isProtected: p.isProtected,
          isSystemBg: p.isSystemBg,
          totalMemory: 0,
          totalMemoryPercent: 0,
          totalCpu: 0,
          totalThreads: 0,
          primaryPid: p.pid,
          items: [],
        };
        map.set(key, g);
      }
      g.items.push(p);
      g.totalMemory += p.memoryBytes;
      g.totalMemoryPercent += p.memoryPercent;
      g.totalCpu += p.cpuSeconds;
      g.totalThreads += p.threads;
      if (!g.title && p.title) g.title = p.title;
      if (p.hasWindow) g.hasWindow = true;
      if (!g.exePath && p.exePath) {
        g.exePath = p.exePath;
        g.hasIcon = p.hasIcon;
      }
    }

    const arr = Array.from(map.values());
    arr.sort((a, b) => {
      if (sortBy === 'cpu') return b.totalCpu - a.totalCpu;
      if (sortBy === 'name') return a.displayName.localeCompare(b.displayName, 'zh-CN');
      if (sortBy === 'pid') return a.primaryPid - b.primaryPid;
      return b.totalMemory - a.totalMemory;
    });
    return arr;
  }, [filteredProcs, sortBy]);

  const maxRowMem = useMemo(() => {
    if (grouped) return Math.max(1, groups[0]?.totalMemory || 1);
    return Math.max(1, filteredProcs[0]?.memoryBytes || 1);
  }, [grouped, groups, filteredProcs]);

  async function triggerKillPid(proc: ProcessItem) {
    const key = `pid:${proc.pid}`;
    if (confirmKillKey !== key) {
      setConfirmKillKey(key);
      setTimeout(() => {
        setConfirmKillKey((prev) => (prev === key ? null : prev));
      }, 3500);
      return;
    }
    setConfirmKillKey(null);
    setKillingKey(key);
    try {
      await onKillPid(proc, false);
    } finally {
      setKillingKey(null);
    }
  }

  async function triggerKillGroup(group: ProcessGroup) {
    const key = `grp:${group.key}`;
    if (confirmKillKey !== key) {
      setConfirmKillKey(key);
      setTimeout(() => {
        setConfirmKillKey((prev) => (prev === key ? null : prev));
      }, 3500);
      return;
    }
    setConfirmKillKey(null);
    setKillingKey(key);
    try {
      if (group.items.length === 1) {
        await onKillPid(group.items[0], false);
      } else {
        await onKillGroup(group.name, group.items.length);
      }
    } finally {
      setKillingKey(null);
    }
  }

  const filterDefs: { id: ProcFilter; label: string; count: number }[] = [
    { id: 'user', label: '用户应用与进程', count: filterCounts.user },
    { id: 'apps', label: '前台窗口应用', count: filterCounts.apps },
    { id: 'heavy', label: '高内存 (>200MB)', count: filterCounts.heavy },
    { id: 'all', label: '全部进程', count: filterCounts.all },
    { id: 'system', label: '系统后台', count: filterCounts.system },
  ];

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Clean Two-Tier Header */}
      <div className="shrink-0 bg-[var(--bg-surface)]/90 backdrop-blur-md border-b border-[var(--border-subtle)] z-10">
        <header className="h-[62px] px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-2.5 h-7 rounded-full bg-emerald-600 shrink-0" />
            <h1 className="text-[17px] font-bold tracking-tight text-[var(--ink-primary)] whitespace-nowrap">
              运行进程管理
            </h1>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-[var(--border-subtle)] text-[11.5px] font-mono text-[var(--ink-secondary)] whitespace-nowrap">
              <span
                className={`w-2 h-2 rounded-full ${
                  autoRefresh ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                }`}
              />
              <span>{autoRefresh ? '实时监控 · 3s' : '监控已暂停'}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onToggleAutoRefresh}
              className={`px-3 py-1.5 rounded-xl border text-[12.5px] font-semibold flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                autoRefresh
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/16'
                  : 'bg-[var(--bg-surface)] border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {autoRefresh ? <Pause size={14} weight="bold" /> : <Play size={14} weight="fill" />}
              <span>{autoRefresh ? '暂停刷新' : '恢复监控'}</span>
            </button>

            <button
              onClick={onRefresh}
              title="立即采样进程状态"
              className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-semibold shadow-sm shadow-blue-600/25 flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              <ArrowsClockwise size={14} className={loading ? 'animate-spin' : ''} />
              <span>立即刷新</span>
            </button>
          </div>
        </header>

        {/* Tier 2 Utility Strip */}
        <div className="px-6 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex items-center flex-1 min-w-[200px] max-w-[380px]">
            <MagnifyingGlass
              size={14}
              className="absolute left-3 text-[var(--ink-muted)] pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索进程名、窗口标题、PID 或路径..."
              className="w-full pl-8 pr-7 py-1.5 rounded-lg text-[12.5px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-blue-500/50 text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-2.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ProcSort)}
              className="px-3 py-1.5 rounded-lg text-[12px] font-medium bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] outline-none cursor-pointer"
            >
              <option value="memory">按内存占用</option>
              <option value="cpu">按 CPU 耗时</option>
              <option value="name">按进程名称</option>
              <option value="pid">按 PID 编号</option>
            </select>

            <div className="flex items-center p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <button
                onClick={() => setGrouped(true)}
                className={`px-2.5 py-1 rounded-md text-[12px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                  grouped
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <Stack size={13} weight="duotone" />
                <span>应用聚合</span>
              </button>
              <button
                onClick={() => setGrouped(false)}
                className={`px-2.5 py-1 rounded-md text-[12px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                  !grouped
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <ListBullets size={13} />
                <span>PID 明细</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto spatial-canvas-bg">
        <div className="p-6 max-w-[1640px] mx-auto space-y-5">
          {/* 3-Card System Telemetry Bento */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Memory Telemetry Card */}
            <div className="surface-card rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    <Memory size={15} weight="duotone" className="text-blue-600 dark:text-blue-400" />
                    <span>物理内存占用</span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-1">
                    <span className="text-[24px] font-bold font-mono tracking-tight text-[var(--ink-primary)] whitespace-nowrap">
                      {sys ? `${sys.memoryPercent}%` : '--'}
                    </span>
                    <span className="text-[11.5px] font-mono text-[var(--ink-muted)] whitespace-nowrap">
                      {sys
                        ? `${formatBytes(sys.usedMemoryBytes)} / ${formatBytes(sys.totalMemoryBytes)}`
                        : '采集中...'}
                    </span>
                  </div>
                </div>
                <MiniSparkline values={memHistory} color="#2563EB" />
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${sys?.memoryPercent ?? 0}%`,
                    backgroundColor:
                      (sys?.memoryPercent ?? 0) > 85
                        ? '#E11D48'
                        : (sys?.memoryPercent ?? 0) > 70
                          ? '#D97706'
                          : '#2563EB',
                  }}
                />
              </div>
            </div>

            {/* CPU Telemetry Card */}
            <div className="surface-card rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    <Cpu size={15} weight="duotone" className="text-emerald-600 dark:text-emerald-400" />
                    <span>处理器负载</span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-1">
                    <span className="text-[24px] font-bold font-mono tracking-tight text-[var(--ink-primary)] whitespace-nowrap">
                      {sys ? `${sys.cpuPercent}%` : '--'}
                    </span>
                    <span className="text-[11.5px] font-mono text-[var(--ink-muted)] whitespace-nowrap">
                      {sys ? `${sys.cpuCores} 逻辑核心` : ''}
                    </span>
                  </div>
                </div>
                <MiniSparkline values={cpuHistory} color="#059669" />
              </div>
              <div className="text-[11.5px] text-[var(--ink-muted)] truncate">
                {sys?.cpuModel || '正在读取处理器信息...'}
              </div>
            </div>

            {/* Process Overview Card */}
            <div className="surface-card rounded-2xl p-4 flex flex-col justify-between gap-3">
              <div className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                <Pulse size={15} weight="duotone" className="text-teal-600 dark:text-teal-400" />
                <span>运行态势概览</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <div className="text-[20px] font-bold font-mono text-[var(--ink-primary)]">
                    {sys?.windowAppCount ?? '--'}
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">前台应用</div>
                </div>
                <div>
                  <div className="text-[20px] font-bold font-mono text-[var(--ink-primary)]">
                    {sys?.processCount ?? '--'}
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">总进程数</div>
                </div>
                <div>
                  <div className="text-[14px] font-bold font-mono text-[var(--ink-primary)] mt-1.5 truncate">
                    {sys ? formatUptime(sys.uptimeSeconds) : '--'}
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">持续运行</div>
                </div>
              </div>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {filterDefs.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold flex items-center gap-2 border transition-all cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-transparent shadow-xs'
                      : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <span>{f.label}</span>
                  <span className={`font-mono text-[11px] ${active ? 'opacity-75' : 'text-[var(--ink-muted)]'}`}>
                    {f.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Process Table Container */}
          <div className="surface-card rounded-2xl overflow-hidden">
            {/* Table Header */}
            <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/70 grid grid-cols-12 gap-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              <div className="col-span-5 sm:col-span-5">软件 / 进程名称</div>
              <div className="col-span-3 sm:col-span-3">内存占用</div>
              <div className="hidden sm:block sm:col-span-1 text-right">CPU 耗时</div>
              <div className="hidden md:block md:col-span-1 text-center">状态 / PID</div>
              <div className="col-span-4 sm:col-span-2 text-right">控制操作</div>
            </div>

            {loading && processes.length === 0 ? (
              <div className="p-5 space-y-2.5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-12 rounded-xl bg-slate-100 dark:bg-white/[0.05] animate-pulse"
                  />
                ))}
              </div>
            ) : (grouped ? groups.length === 0 : filteredProcs.length === 0) ? (
              <div className="py-16 text-center text-[13px] text-[var(--ink-muted)]">
                没有匹配当前筛选条件的运行中进程
              </div>
            ) : grouped ? (
              <div className="divide-y divide-[var(--border-subtle)]">
                {groups.map((group) => {
                  const isMulti = group.items.length > 1;
                  const expanded = Boolean(expandedGroups[group.key]);
                  const killKey = `grp:${group.key}`;
                  const confirming = confirmKillKey === killKey;
                  const killing = killingKey === killKey;
                  const memRatio = Math.max(3, Math.round((group.totalMemory / maxRowMem) * 100));
                  const primaryProc = group.items[0];
                  const isSelected = selectedPid === primaryProc.pid;

                  return (
                    <div key={group.key}>
                      <div
                        onClick={() => onSelectProcess(primaryProc)}
                        className={`px-4 py-3 grid grid-cols-12 gap-3 items-center transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600/[0.07]'
                            : 'hover:bg-slate-50/90 dark:hover:bg-white/[0.03]'
                        }`}
                      >
                        {/* Name & Icon */}
                        <div className="col-span-5 flex items-center gap-2.5 min-w-0">
                          {isMulti ? (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedGroups((prev) => ({
                                  ...prev,
                                  [group.key]: !prev[group.key],
                                }));
                              }}
                              className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                            >
                              {expanded ? <CaretDown size={13} weight="bold" /> : <CaretRight size={13} weight="bold" />}
                            </button>
                          ) : (
                            <span className="w-6 shrink-0" />
                          )}

                          <ProcessIconTile
                            exePath={group.exePath}
                            hasIcon={group.hasIcon}
                            name={group.displayName}
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                                {group.displayName}
                              </span>
                              {isMulti && (
                                <span className="font-mono text-[10.5px] px-1.5 py-0 rounded-md bg-slate-200/75 dark:bg-white/10 text-[var(--ink-secondary)] shrink-0">
                                  {group.items.length} 进程
                                </span>
                              )}
                              {group.hasWindow && (
                                <span className="hidden lg:inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 shrink-0">
                                  <AppWindow size={10} weight="fill" />
                                  <span>前台</span>
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--ink-muted)] truncate mt-0.5 font-mono">
                              {group.title ? `${group.title} · ${group.name}.exe` : `${group.name}.exe`}
                            </div>
                          </div>
                        </div>

                        {/* Memory Bar */}
                        <div className="col-span-3 space-y-1">
                          <div className="flex items-baseline justify-between gap-2 text-[12px] font-mono">
                            <span className="font-semibold text-[var(--ink-primary)]">
                              {formatBytes(group.totalMemory)}
                            </span>
                            <span className="text-[10.5px] text-[var(--ink-muted)]">
                              {group.totalMemoryPercent.toFixed(1)}%
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${memRatio}%`,
                                backgroundColor:
                                  group.totalMemory >= 1024 * 1024 * 1024
                                    ? '#E11D48'
                                    : group.totalMemory >= 300 * 1024 * 1024
                                      ? '#D97706'
                                      : '#2563EB',
                              }}
                            />
                          </div>
                        </div>

                        {/* CPU Seconds */}
                        <div className="hidden sm:block sm:col-span-1 text-right font-mono text-[12px] text-[var(--ink-secondary)]">
                          {formatCpuSeconds(group.totalCpu)}
                        </div>

                        {/* PID / Threads */}
                        <div className="hidden md:block md:col-span-1 text-center">
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] text-[var(--ink-secondary)]">
                            {isMulti ? `${group.totalThreads} 线程` : `#${primaryProc.pid}`}
                          </span>
                        </div>

                        {/* Controls */}
                        <div className="col-span-4 sm:col-span-2 flex items-center justify-end gap-1.5">
                          {group.exePath && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onRevealExe(group.exePath);
                              }}
                              title="打开可执行文件所在目录"
                              className="w-7 h-7 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center justify-center cursor-pointer"
                            >
                              <FolderOpen size={13} />
                            </button>
                          )}

                          {group.isProtected || group.items.some((i) => i.isSelf) ? (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/[0.05] text-[11px] font-medium text-[var(--ink-muted)]">
                              <ShieldCheck size={13} weight="duotone" className="text-emerald-600" />
                              <span>受保护</span>
                            </span>
                          ) : (
                            <button
                              disabled={killing}
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerKillGroup(group);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                                confirming
                                  ? 'bg-rose-600 text-white shadow-xs'
                                  : 'bg-rose-500/10 hover:bg-rose-500/18 text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              <StopCircle size={13} weight="bold" />
                              <span>
                                {killing
                                  ? '结束中'
                                  : confirming
                                    ? isMulti
                                      ? `确认结束 ${group.items.length} 项?`
                                      : '确认结束?'
                                    : isMulti
                                      ? '结束整组'
                                      : '结束'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Expanded Child PIDs */}
                      <AnimatePresence initial={false}>
                        {isMulti && expanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.18 }}
                            className="overflow-hidden bg-[var(--bg-surface-muted)]/55 border-t border-[var(--border-subtle)]"
                          >
                            {group.items.map((child) => {
                              const childKillKey = `pid:${child.pid}`;
                              const childConfirm = confirmKillKey === childKillKey;
                              const childSelected = selectedPid === child.pid;
                              const prio = PRIORITY_LABELS[child.priority] || PRIORITY_LABELS.Normal;

                              return (
                                <div
                                  key={child.pid}
                                  onClick={() => onSelectProcess(child)}
                                  className={`pl-14 pr-4 py-2 grid grid-cols-12 gap-3 items-center text-[12px] border-t first:border-t-0 border-[var(--border-subtle)]/60 cursor-pointer ${
                                    childSelected
                                      ? 'bg-blue-600/[0.08]'
                                      : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                                  }`}
                                >
                                  <div className="col-span-5 flex items-center gap-2 min-w-0">
                                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                                      PID {child.pid}
                                    </span>
                                    <span className="truncate text-[var(--ink-secondary)]">
                                      {child.title || `${child.name}.exe 子进程`}
                                    </span>
                                  </div>
                                  <div className="col-span-3 font-mono text-[var(--ink-primary)]">
                                    {formatBytes(child.memoryBytes)}
                                  </div>
                                  <div className="hidden sm:block sm:col-span-1 text-right font-mono text-[var(--ink-muted)]">
                                    {formatCpuSeconds(child.cpuSeconds)}
                                  </div>
                                  <div className="hidden md:block md:col-span-1 text-center">
                                    <span className={`text-[10.5px] font-medium px-1.5 py-0.5 rounded-md ${prio.tone}`}>
                                      {prio.label}
                                    </span>
                                  </div>
                                  <div className="col-span-4 sm:col-span-2 flex justify-end">
                                    {child.isProtected || child.isSelf ? (
                                      <span className="text-[11px] text-[var(--ink-muted)]">受保护</span>
                                    ) : (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          triggerKillPid(child);
                                        }}
                                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                                          childConfirm
                                            ? 'bg-rose-600 text-white'
                                            : 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/12'
                                        }`}
                                      >
                                        {childConfirm ? '确认结束?' : '结束 PID'}
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Flat PID View */
              <div className="divide-y divide-[var(--border-subtle)]">
                {filteredProcs.map((proc) => {
                  const killKey = `pid:${proc.pid}`;
                  const confirming = confirmKillKey === killKey;
                  const killing = killingKey === killKey;
                  const memRatio = Math.max(3, Math.round((proc.memoryBytes / maxRowMem) * 100));
                  const isSelected = selectedPid === proc.pid;
                  const prio = PRIORITY_LABELS[proc.priority] || PRIORITY_LABELS.Normal;

                  return (
                    <div
                      key={proc.pid}
                      onClick={() => onSelectProcess(proc)}
                      className={`px-4 py-2.5 grid grid-cols-12 gap-3 items-center transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-600/[0.07]'
                          : 'hover:bg-slate-50/90 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="col-span-5 flex items-center gap-2.5 min-w-0">
                        <ProcessIconTile
                          exePath={proc.exePath}
                          hasIcon={proc.hasIcon}
                          name={proc.displayName}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[13px] font-semibold text-[var(--ink-primary)] truncate">
                              {proc.displayName}
                            </span>
                            <span className={`text-[10px] font-medium px-1.5 py-0 rounded ${prio.tone}`}>
                              {prio.label}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                            {proc.title ? `${proc.title} · ${proc.name}.exe` : `${proc.name}.exe`}
                          </div>
                        </div>
                      </div>

                      <div className="col-span-3 space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-[12px] font-mono">
                          <span className="font-semibold text-[var(--ink-primary)]">
                            {formatBytes(proc.memoryBytes)}
                          </span>
                          <span className="text-[10.5px] text-[var(--ink-muted)]">
                            {proc.memoryPercent.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-blue-600"
                            style={{ width: `${memRatio}%` }}
                          />
                        </div>
                      </div>

                      <div className="hidden sm:block sm:col-span-1 text-right font-mono text-[12px] text-[var(--ink-secondary)]">
                        {formatCpuSeconds(proc.cpuSeconds)}
                      </div>

                      <div className="hidden md:block md:col-span-1 text-center font-mono text-[11px] text-[var(--ink-secondary)]">
                        #{proc.pid}
                      </div>

                      <div className="col-span-4 sm:col-span-2 flex items-center justify-end gap-1.5">
                        {proc.exePath && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onRevealExe(proc.exePath);
                            }}
                            title="打开程序目录"
                            className="w-7 h-7 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] flex items-center justify-center cursor-pointer"
                          >
                            <FolderOpen size={13} />
                          </button>
                        )}
                        {proc.isProtected || proc.isSelf ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-white/[0.05] text-[11px] text-[var(--ink-muted)]">
                            <ShieldCheck size={13} weight="duotone" className="text-emerald-600" />
                            <span>受保护</span>
                          </span>
                        ) : (
                          <button
                            disabled={killing}
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerKillPid(proc);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                              confirming
                                ? 'bg-rose-600 text-white'
                                : 'bg-rose-500/10 hover:bg-rose-500/18 text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            <StopCircle size={13} weight="bold" />
                            <span>{confirming ? '确认结束?' : '结束'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProcessIconTile({
  exePath,
  hasIcon,
  name,
  size = 'sm',
}: {
  exePath: string;
  hasIcon: boolean;
  name: string;
  size?: 'sm' | 'lg';
}) {
  const [failed, setFailed] = useState(false);
  const dim =
    size === 'lg' ? 'w-14 h-14 rounded-2xl text-[18px]' : 'w-8 h-8 rounded-lg text-[11px]';

  if (hasIcon && exePath && !failed) {
    return (
      <div
        className={`${dim} shrink-0 bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] flex items-center justify-center p-1 overflow-hidden`}
      >
        <img
          src={api.getProcessIconUrl(exePath)}
          alt={name}
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dim} shrink-0 font-bold bg-slate-600/90 text-white flex items-center justify-center`}
    >
      {getInitials(name)}
    </div>
  );
}

function MiniSparkline({ values, color }: { values: number[]; color: string }) {
  const pts = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0];
  const w = 96;
  const h = 34;
  const max = Math.max(100, ...pts);
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * w;
    const y = h - (Math.min(max, Math.max(0, v)) / max) * (h - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const areaPoints = `0,${h} ${coords.join(' ')} ${w},${h}`;

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible">
      <polygon points={areaPoints} fill={color} fillOpacity="0.12" />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords.join(' ')}
      />
    </svg>
  );
}
