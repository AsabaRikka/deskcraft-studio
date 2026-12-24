import { motion } from 'motion/react';
import {
  Desktop,
  FolderSimple,
  AppWindow,
  Plus,
  MagnifyingGlass,
  Sun,
  Moon,
  Trash,
  SquaresFour,
  Sparkle,
  Pulse,
  PlugsConnected,
  TerminalWindow,
} from '@phosphor-icons/react';
import type { WorkspaceEntry } from '../../types';
import { formatBytes } from '../../utils/format';
import { SuiteSwitcher, type SuiteId } from './SuiteSwitcher';

interface SidebarProps {
  workspaces: WorkspaceEntry[];
  activeTab: string; // workspace id or 'software' or 'processes'
  onSelectTab: (tab: string) => void;
  onOpenAddFolder: () => void;
  onRemoveWorkspace: (id: string) => void;
  onOpenCommandPalette: () => void;
  softwareCount: number;
  processCount: number;
  remoteHostCount?: number;
  onOpenRemoteTerminal?: () => void;
  activeStats?: {
    totalItems: number;
    totalSize: number;
    cleanlinessScore: number;
    staleCount: number;
  };
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSwitchSuite?: (target: SuiteId) => void;
}

export function Sidebar({
  workspaces,
  activeTab,
  onSelectTab,
  onOpenAddFolder,
  onRemoveWorkspace,
  onOpenCommandPalette,
  softwareCount,
  processCount,
  remoteHostCount = 0,
  onOpenRemoteTerminal,
  activeStats,
  theme,
  onToggleTheme,
  onSwitchSuite,
}: SidebarProps) {
  const desktopWs = workspaces.find((w) => w.id === 'desktop');
  const customFolders = workspaces.filter((w) => w.id !== 'desktop');

  const score = activeStats?.cleanlinessScore ?? 88;
  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - score / 100);
  const scoreColor = score >= 80 ? '#059669' : score >= 55 ? '#D97706' : '#E11D48';

  return (
    <aside className="surface-rail w-[264px] shrink-0 h-full border-r flex flex-col select-none z-20">
      {/* Brand Header */}
      <div className="px-4 pt-5 pb-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shadow-blue-600/25">
            <SquaresFour size={20} weight="duotone" />
          </div>
          <div>
            <div className="text-[15px] font-bold tracking-tight leading-tight text-[var(--ink-primary)]">
              拾境 DeskCraft
            </div>
            <div className="text-[11px] font-medium text-[var(--ink-muted)] mt-0.5">
              空间整理 · 本地软件中枢
            </div>
          </div>
        </div>

        <button
          onClick={onToggleTheme}
          title={theme === 'light' ? '切换到曜石深色' : '切换到白瓷浅色'}
          className="w-8 h-8 rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-black/5 dark:hover:bg-white/8 transition-colors active:scale-95 cursor-pointer"
        >
          {theme === 'light' ? <Moon size={17} weight="duotone" /> : <Sun size={17} weight="duotone" />}
        </button>
      </div>

      {/* Top 3-Pillar Switcher */}
      <SuiteSwitcher activeSuite="deskcraft" onSwitchSuite={onSwitchSuite} variant="deskcraft" />

      {/* Quick Command Palette Trigger */}
      <div className="px-3.5 pb-4">
        <button
          onClick={onOpenCommandPalette}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-secondary)] transition-all shadow-2xs active:scale-[0.99] cursor-pointer"
        >
          <span className="flex items-center gap-2 text-[12.5px]">
            <MagnifyingGlass size={15} />
            <span>全局速搜与启动...</span>
          </span>
          <kbd className="font-mono text-[10.5px] px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/8 text-[var(--ink-secondary)] border border-[var(--border-subtle)]">
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* Scrollable Nav */}
      <div className="flex-1 overflow-y-auto px-3 space-y-5">
        {/* Unified Directories Section: Desktop + All Added Folders Together! */}
        <div>
          <div className="px-2.5 mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider uppercase text-[var(--ink-muted)]">
              目录与文件夹
            </span>
            <button
              onClick={onOpenAddFolder}
              className="flex items-center gap-1 text-[11.5px] font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors cursor-pointer"
            >
              <Plus size={13} weight="bold" />
              <span>添加</span>
            </button>
          </div>

          <div className="space-y-1">
            {desktopWs && (
              <SidebarNavButton
                active={activeTab === 'desktop'}
                onClick={() => onSelectTab('desktop')}
                icon={<Desktop size={18} weight={activeTab === 'desktop' ? 'fill' : 'duotone'} />}
                accent="#2563EB"
                label="我的桌面"
                sublabel={desktopWs.path}
                badge={
                  activeTab === 'desktop' && activeStats
                    ? String(activeStats.totalItems)
                    : undefined
                }
              />
            )}

            {customFolders.map((folder) => {
              const isActive = activeTab === folder.id;
              return (
                <div key={folder.id} className="group relative">
                  <SidebarNavButton
                    active={isActive}
                    onClick={() => onSelectTab(folder.id)}
                    icon={
                      folder.isRemote ? (
                        <PlugsConnected
                          size={18}
                          weight={isActive ? 'fill' : 'duotone'}
                          color={isActive ? undefined : folder.accent || '#0284C7'}
                        />
                      ) : (
                        <FolderSimple
                          size={18}
                          weight={isActive ? 'fill' : 'duotone'}
                          color={isActive ? undefined : folder.accent}
                        />
                      )
                    }
                    accent={folder.accent}
                    label={folder.name}
                    sublabel={
                      folder.isRemote
                        ? `[远程 ${folder.remoteHostName || ''}] ${folder.path}`
                        : folder.path
                    }
                    badge={
                      isActive && activeStats
                        ? String(activeStats.totalItems)
                        : folder.isRemote && folder.remoteHostName
                          ? folder.remoteHostName
                          : undefined
                    }
                  />
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveWorkspace(folder.id);
                    }}
                    title="从侧栏移除该文件夹（不删除本地文件）"
                    className="opacity-0 group-hover:opacity-100 absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-rose-600 hover:bg-rose-500/10 transition-all cursor-pointer z-20"
                  >
                    <Trash size={13} />
                  </button>
                </div>
              );
            })}

            <button
              onClick={onOpenAddFolder}
              className="w-full mt-1 px-3 py-2 rounded-xl flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-black/4 dark:hover:bg-white/6 transition-colors cursor-pointer"
            >
              <Plus size={15} />
              <span>添加文件夹</span>
            </button>
          </div>
        </div>

        {/* System, Local Software & Process Manager */}
        <div>
          <div className="px-2.5 mb-1.5 text-[11px] font-semibold tracking-wider uppercase text-[var(--ink-muted)]">
            软件与进程
          </div>
          <div className="space-y-1">
            <SidebarNavButton
              active={activeTab === 'software'}
              onClick={() => onSelectTab('software')}
              icon={<AppWindow size={18} weight={activeTab === 'software' ? 'fill' : 'duotone'} />}
              accent="#0D9488"
              label="本地软件管理"
              badge={softwareCount > 0 ? String(softwareCount) : undefined}
            />
            <SidebarNavButton
              active={activeTab === 'processes'}
              onClick={() => onSelectTab('processes')}
              icon={<Pulse size={18} weight={activeTab === 'processes' ? 'bold' : 'duotone'} />}
              accent="#059669"
              label="运行进程管理"
              badge={processCount > 0 ? String(processCount) : undefined}
            />
            {remoteHostCount > 0 && onOpenRemoteTerminal && (
              <SidebarNavButton
                active={false}
                onClick={onOpenRemoteTerminal}
                icon={<TerminalWindow size={18} weight="duotone" />}
                accent="#0284C7"
                label="跨机远程终端"
                badge={String(remoteHostCount)}
              />
            )}
          </div>
        </div>
      </div>

      {/* Bottom Cleanliness Health Card */}
      <div className="p-3.5 border-t border-[var(--border-subtle)]">
        <div className="surface-card rounded-2xl p-3.5 flex items-center gap-3">
          <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
            <svg className="w-12 h-12 -rotate-90" viewBox="0 0 46 46">
              <circle
                cx="23"
                cy="23"
                r={radius}
                fill="none"
                stroke="currentColor"
                className="text-slate-200 dark:text-white/10"
                strokeWidth="4"
              />
              <circle
                cx="23"
                cy="23"
                r={radius}
                fill="none"
                stroke={scoreColor}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-700 ease-out"
              />
            </svg>
            <span className="absolute text-[12px] font-bold font-mono text-[var(--ink-primary)]">
              {score}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[12px] font-semibold text-[var(--ink-primary)]">
              <Sparkle size={13} weight="duotone" className="text-blue-600 dark:text-blue-400" />
              <span>{score >= 80 ? '空间清爽有序' : score >= 55 ? '建议归类整理' : '文件较为散乱'}</span>
            </div>
            <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 truncate">
              {activeStats
                ? `${activeStats.totalItems} 项 · ${formatBytes(activeStats.totalSize)}`
                : '本机实时同步已就绪'}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}

function SidebarNavButton({
  active,
  onClick,
  icon,
  accent,
  label,
  sublabel,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  accent: string;
  label: string;
  sublabel?: string;
  badge?: string;
}) {
  return (
    <button
      onClick={onClick}
      title={sublabel || label}
      className={`relative w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
        active
          ? 'text-[var(--ink-primary)] font-semibold'
          : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-black/[0.035] dark:hover:bg-white/[0.045] font-medium'
      }`}
    >
      {active && (
        <motion.div
          layoutId="sidebar-active-pill"
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          className="absolute inset-0 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-xs"
        />
      )}
      <span className="relative z-10 flex items-center gap-2.5 min-w-0">
        <span
          className="shrink-0 flex items-center justify-center"
          style={{ color: active ? accent : undefined }}
        >
          {icon}
        </span>
        <span className="truncate text-[13.5px]">{label}</span>
      </span>
      {badge && (
        <span className="relative z-10 font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-slate-200/75 dark:bg-white/10 text-[var(--ink-secondary)]">
          {badge}
        </span>
      )}
    </button>
  );
}
