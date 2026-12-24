import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  MagnifyingGlass,
  ArrowsClockwise,
  Plus,
  Play,
  PushPin,
  FolderOpen,
  SquaresFour,
  ListBullets,
  RocketLaunch,
  X,
  FileArrowUp,
  AppWindow,
} from '@phosphor-icons/react';
import type { SoftwareCategory, SoftwareItem } from '../../types';
import { SOFTWARE_CATEGORY_META, formatBytes, getInitials } from '../../utils/format';
import { api } from '../../api/client';

interface Props {
  apps: SoftwareItem[];
  loading: boolean;
  runningExeSet: Set<string>;
  selectedAppId: string | null;
  onSelectApp: (app: SoftwareItem) => void;
  onLaunchApp: (app: SoftwareItem) => void;
  onTogglePin: (app: SoftwareItem) => void;
  onOpenInstallDir: (app: SoftwareItem) => void;
  onManageProcesses: () => void;
  onRefresh: () => void;
  onAddedCustomApp: () => void;
  onNotify: (title: string, description?: string, tone?: 'info' | 'success' | 'error') => void;
}

const CATEGORIES: SoftwareCategory[] = [
  'all',
  'pinned',
  'dev',
  'design',
  'productivity',
  'network',
  'media',
  'system',
  'other',
];

export function SoftwareHubView({
  apps,
  loading,
  runningExeSet,
  selectedAppId,
  onSelectApp,
  onLaunchApp,
  onTogglePin,
  onOpenInstallDir,
  onManageProcesses,
  onRefresh,
  onAddedCustomApp,
  onNotify,
}: Props) {
  function isAppRunning(app: SoftwareItem): boolean {
    if (!app.exePath) return false;
    const base = app.exePath.split(/[\\/]/).pop()?.replace(/\.exe$/i, '').toLowerCase();
    return Boolean(base && runningExeSet.has(base));
  }
  const [category, setCategory] = useState<SoftwareCategory>('all');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'smart' | 'name' | 'size'>('smart');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [showAddModal, setShowAddModal] = useState(false);

  const pinnedApps = useMemo(
    () =>
      apps
        .filter((a) => a.pinned)
        .sort((a, b) => (b.launchCount || 0) - (a.launchCount || 0)),
    [apps]
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: apps.length, pinned: 0 };
    for (const a of apps) {
      if (a.pinned) map.pinned += 1;
      map[a.category] = (map[a.category] || 0) + 1;
    }
    return map;
  }, [apps]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = apps.filter((a) => {
      if (category === 'pinned' && !a.pinned) return false;
      if (category !== 'all' && category !== 'pinned' && a.category !== category) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.publisher.toLowerCase().includes(q) ||
        a.note.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes;
      if (sortBy === 'name') return a.name.localeCompare(b.name, 'zh-CN');
      // smart: pinned -> launchCount -> canLaunch -> name
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (a.launchCount !== b.launchCount) return b.launchCount - a.launchCount;
      if (a.canLaunch !== b.canLaunch) return a.canLaunch ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
  }, [apps, category, query, sortBy]);

  const totalSize = useMemo(() => apps.reduce((acc, a) => acc + a.sizeBytes, 0), [apps]);
  const launchableCount = useMemo(() => apps.filter((a) => a.canLaunch).length, [apps]);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Top Bar — Clean Two-Tier Architecture */}
      <div className="shrink-0 bg-[var(--bg-surface)]/90 backdrop-blur-md border-b border-[var(--border-subtle)] z-10">
        <header className="h-[62px] px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-2.5 h-7 rounded-full bg-teal-600 shrink-0" />
            <h1 className="text-[17px] font-bold tracking-tight text-[var(--ink-primary)] whitespace-nowrap">
              本地软件管理中枢
            </h1>
            <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-[var(--border-subtle)] text-[11.5px] font-mono text-[var(--ink-secondary)] whitespace-nowrap">
              {apps.length} 款 · 可直启 {launchableCount} · {formatBytes(totalSize)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onRefresh}
              title="重新扫描本机注册表与开始菜单"
              className="w-8 h-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--border-strong)] flex items-center justify-center cursor-pointer active:scale-95"
            >
              <ArrowsClockwise size={15} className={loading ? 'animate-spin' : ''} />
            </button>

            <button
              onClick={() => setShowAddModal(true)}
              className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12.5px] font-semibold shadow-sm shadow-blue-600/25 flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              <Plus size={14} weight="bold" />
              <span>添加便携软件</span>
            </button>
          </div>
        </header>

        {/* Secondary Search & View Toolbar */}
        <div className="px-6 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex items-center flex-1 min-w-[200px] max-w-[360px]">
            <MagnifyingGlass
              size={14}
              className="absolute left-3 text-[var(--ink-muted)] pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索本地软件名、发布者或备注..."
              className="w-full pl-8 pr-7 py-1.5 rounded-lg text-[12.5px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] focus:border-blue-500/50 text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none transition-all"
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
              onChange={(e) => setSortBy(e.target.value as 'smart' | 'name' | 'size')}
              className="px-3 py-1.5 rounded-lg text-[12px] font-medium bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--ink-secondary)] outline-none cursor-pointer hover:border-[var(--border-strong)]"
            >
              <option value="smart">智能常用</option>
              <option value="name">名称排序</option>
              <option value="size">占用体积</option>
            </select>

            <div className="flex items-center p-0.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <button
                onClick={() => setLayout('grid')}
                title="启动台卡片视图"
                className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                  layout === 'grid'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <SquaresFour size={14} weight={layout === 'grid' ? 'duotone' : 'regular'} />
              </button>
              <button
                onClick={() => setLayout('list')}
                title="紧凑清单视图"
                className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                  layout === 'list'
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <ListBullets size={14} weight={layout === 'list' ? 'bold' : 'regular'} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Scroll Area */}
      <div className="flex-1 overflow-y-auto spatial-canvas-bg">
        <div className="p-6 max-w-[1640px] mx-auto space-y-6">
          {/* Pinned Quick-Launch Dock */}
          {pinnedApps.length > 0 && (
            <section className="surface-card rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--ink-primary)]">
                  <RocketLaunch size={16} weight="duotone" className="text-amber-600 dark:text-amber-400" />
                  <span>常用快速启动坞</span>
                  <span className="font-mono text-[11px] font-normal text-[var(--ink-muted)]">
                    {pinnedApps.length}
                  </span>
                </div>
                <span className="text-[11.5px] text-[var(--ink-muted)]">点击图标立即启动</span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {pinnedApps.map((app) => (
                  <button
                    key={app.id}
                    onClick={() => onLaunchApp(app)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onSelectApp(app);
                    }}
                    className="group flex items-center gap-2.5 pl-2 pr-3.5 py-2 rounded-xl bg-[var(--bg-surface-muted)] hover:bg-blue-600/[0.08] border border-[var(--border-subtle)] hover:border-blue-500/35 transition-all active:scale-[0.98] cursor-pointer"
                  >
                    <SoftwareIconTile app={app} size="sm" />
                    <div className="text-left">
                      <div className="text-[12.5px] font-semibold text-[var(--ink-primary)] group-hover:text-blue-600 dark:group-hover:text-blue-400 max-w-[130px] truncate">
                        {app.name}
                      </div>
                      <div className="text-[10.5px] text-[var(--ink-muted)]">
                        {app.launchCount > 0 ? `已启 ${app.launchCount} 次` : '点击启动'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-2">
            {CATEGORIES.map((cat) => {
              const count = counts[cat] || 0;
              if (cat !== 'all' && cat !== 'pinned' && count === 0) return null;
              const active = category === cat;
              const meta = SOFTWARE_CATEGORY_META[cat];
              return (
                <button
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold flex items-center gap-2 border transition-all cursor-pointer ${
                    active
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-transparent shadow-xs'
                      : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {cat !== 'all' && (
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: meta.color }}
                    />
                  )}
                  <span>{meta.label}</span>
                  <span className={`font-mono text-[11px] ${active ? 'opacity-75' : 'text-[var(--ink-muted)]'}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Loading Skeletons */}
          {loading && apps.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className="surface-card rounded-2xl p-4 h-[126px] animate-pulse flex flex-col justify-between"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-slate-200 dark:bg-white/10" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-white/10" />
                      <div className="h-2.5 w-1/2 rounded bg-slate-100 dark:bg-white/6" />
                    </div>
                  </div>
                  <div className="h-7 w-full rounded-lg bg-slate-100 dark:bg-white/6" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="surface-card rounded-2xl p-14 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center mx-auto">
                <AppWindow size={28} weight="duotone" />
              </div>
              <div className="text-[15.5px] font-bold text-[var(--ink-primary)]">
                未找到匹配的本地软件
              </div>
              <p className="text-[12.5px] text-[var(--ink-muted)]">
                试试切换分类、清空搜索词，或点击右上角「添加便携软件」手动收录绿色版工具。
              </p>
            </div>
          ) : layout === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filtered.map((app) => {
                const selected = selectedAppId === app.id;
                const catMeta = SOFTWARE_CATEGORY_META[app.category];
                const running = isAppRunning(app);
                return (
                  <motion.div
                    key={app.id}
                    layout
                    onClick={() => onSelectApp(app)}
                    className={`group surface-card rounded-2xl p-4 flex flex-col justify-between gap-3.5 cursor-pointer transition-all hover:-translate-y-0.5 ${
                      selected
                        ? 'ring-2 ring-blue-600 border-blue-600/40'
                        : 'hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <SoftwareIconTile app={app} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <h3
                            className="text-[14px] font-bold text-[var(--ink-primary)] truncate"
                            title={app.name}
                          >
                            {app.name}
                          </h3>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onTogglePin(app);
                            }}
                            title={app.pinned ? '取消置顶' : '置顶到启动坞'}
                            className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                              app.pinned
                                ? 'text-amber-500 bg-amber-500/12'
                                : 'text-[var(--ink-muted)] opacity-0 group-hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10'
                            }`}
                          >
                            <PushPin size={13} weight={app.pinned ? 'fill' : 'regular'} />
                          </button>
                        </div>
                        <div className="text-[11.5px] text-[var(--ink-muted)] truncate mt-0.5">
                          {app.publisher}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                          {running && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onManageProcesses();
                              }}
                              title="点击前往进程管理查看或结束"
                              className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-emerald-500/14 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/22 cursor-pointer"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              <span>运行中</span>
                            </button>
                          )}
                          <span
                            className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md"
                            style={{
                              backgroundColor: `${catMeta.color}16`,
                              color: catMeta.color,
                            }}
                          >
                            {catMeta.label}
                          </span>
                          {app.version && (
                            <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] text-[var(--ink-muted)] max-w-[92px] truncate">
                              v{app.version.replace(/^v/i, '')}
                            </span>
                          )}
                          {app.sizeBytes > 0 && (
                            <span className="font-mono text-[10.5px] text-[var(--ink-muted)]">
                              {formatBytes(app.sizeBytes)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Footer Action Row */}
                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--border-subtle)]">
                      {app.canLaunch ? (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onLaunchApp(app);
                          }}
                          className="flex-1 py-1.5 px-3 rounded-xl bg-blue-600/10 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer"
                        >
                          <Play size={12} weight="fill" />
                          <span>启动应用</span>
                        </button>
                      ) : (
                        <span className="flex-1 py-1.5 px-3 rounded-xl bg-slate-100 dark:bg-white/[0.04] text-[var(--ink-muted)] text-[11.5px] text-center">
                          仅记录详情
                        </span>
                      )}

                      {app.installLocation && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenInstallDir(app);
                          }}
                          title="打开安装目录"
                          className="w-8 h-8 rounded-xl border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <FolderOpen size={14} />
                        </button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          ) : (
            /* Compact List View */
            <div className="surface-card rounded-2xl overflow-hidden divide-y divide-[var(--border-subtle)]">
              {filtered.map((app) => {
                const selected = selectedAppId === app.id;
                const catMeta = SOFTWARE_CATEGORY_META[app.category];
                const running = isAppRunning(app);
                return (
                  <div
                    key={app.id}
                    onClick={() => onSelectApp(app)}
                    className={`px-4 py-3 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-blue-600/[0.07]'
                        : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <SoftwareIconTile app={app} size="sm" />
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                          {app.name}
                        </div>
                        <div className="text-[11.5px] text-[var(--ink-muted)] truncate">
                          {app.publisher}
                          {app.note ? ` · ${app.note}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="hidden md:flex items-center gap-3 shrink-0">
                      <span
                        className="text-[11px] font-semibold px-2 py-0.5 rounded-md"
                        style={{ backgroundColor: `${catMeta.color}16`, color: catMeta.color }}
                      >
                        {catMeta.label}
                      </span>
                      <span className="font-mono text-[11.5px] text-[var(--ink-muted)] w-20 text-right">
                        {app.sizeBytes > 0 ? formatBytes(app.sizeBytes) : '-'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onTogglePin(app);
                        }}
                        className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                          app.pinned
                            ? 'text-amber-500 bg-amber-500/12'
                            : 'text-[var(--ink-muted)] hover:bg-black/5 dark:hover:bg-white/10'
                        }`}
                      >
                        <PushPin size={13} weight={app.pinned ? 'fill' : 'regular'} />
                      </button>
                      {app.canLaunch && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onLaunchApp(app);
                          }}
                          className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Play size={11} weight="fill" />
                          <span>启动</span>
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

      {/* Add Portable Software Modal */}
      <AnimatePresence>
        {showAddModal && (
          <AddCustomSoftwareModal
            onClose={() => setShowAddModal(false)}
            onAdded={() => {
              setShowAddModal(false);
              onAddedCustomApp();
            }}
            onNotify={onNotify}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export function SoftwareIconTile({
  app,
  size = 'md',
}: {
  app: SoftwareItem;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const catColor = SOFTWARE_CATEGORY_META[app.category]?.color || '#2563EB';
  const dim =
    size === 'lg' ? 'w-14 h-14 rounded-2xl text-[18px]' : size === 'sm' ? 'w-8 h-8 rounded-lg text-[11px]' : 'w-11 h-11 rounded-xl text-[14px]';

  if (app.hasIcon && !imgFailed) {
    return (
      <div
        className={`${dim} shrink-0 bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] flex items-center justify-center p-1.5 overflow-hidden`}
      >
        <img
          src={api.getSoftwareIconUrl(app.id)}
          alt={app.name}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${dim} shrink-0 font-bold tracking-tight flex items-center justify-center text-white shadow-xs`}
      style={{
        background: `linear-gradient(135deg, ${catColor}, ${catColor}cc)`,
      }}
    >
      {getInitials(app.name)}
    </div>
  );
}

function AddCustomSoftwareModal({
  onClose,
  onAdded,
  onNotify,
}: {
  onClose: () => void;
  onAdded: () => void;
  onNotify: (title: string, description?: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [exePath, setExePath] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('dev');
  const [note, setNote] = useState('');
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);

  async function handleBrowse() {
    setPicking(true);
    try {
      const res = await api.pickExecutable();
      if (res.path) {
        setExePath(res.path);
        if (!name) {
          const base = res.path.split(/[\\/]/).pop() || '';
          setName(base.replace(/\.(exe|lnk|bat|cmd)$/i, ''));
        }
      }
    } catch (err) {
      onNotify('打开文件选择器失败', (err as Error).message, 'error');
    } finally {
      setPicking(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!exePath.trim()) return;
    setSaving(true);
    try {
      await api.addCustomSoftware({ exePath: exePath.trim(), name: name.trim(), category, note: note.trim() });
      onNotify('已收录本地便携软件', name || exePath, 'success');
      onAdded();
    } catch (err) {
      onNotify('添加失败', (err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        onClick={(e) => e.stopPropagation()}
        className="surface-float rounded-2xl w-full max-w-[480px] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <h3 className="text-[15.5px] font-bold text-[var(--ink-primary)]">添加便携软件 / 自定义脚本</h3>
          <button onClick={onClose} className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[12.5px] font-semibold text-[var(--ink-primary)]">
              程序路径 (.exe / .lnk / .bat)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={exePath}
                onChange={(e) => setExePath(e.target.value)}
                placeholder="例如 D:\Tools\Everything\Everything.exe"
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[12.5px] font-mono text-[var(--ink-primary)] outline-none focus:border-blue-500"
              />
              <button
                type="button"
                disabled={picking}
                onClick={handleBrowse}
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-[12.5px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
              >
                <FileArrowUp size={15} />
                <span>{picking ? '选择中...' : '浏览'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-[12.5px] font-semibold text-[var(--ink-primary)]">显示名称</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="留空自动提取文件名"
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[13px] text-[var(--ink-primary)] outline-none focus:border-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[12.5px] font-semibold text-[var(--ink-primary)]">所属分类</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[13px] text-[var(--ink-primary)] outline-none"
              >
                <option value="dev">开发工具</option>
                <option value="design">设计创意</option>
                <option value="productivity">效率办公</option>
                <option value="network">浏览与网络</option>
                <option value="media">影音娱乐</option>
                <option value="system">系统实用</option>
                <option value="other">其他应用</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12.5px] font-semibold text-[var(--ink-primary)]">备注（可选）</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="例如：局域网快速检索工具"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[13px] text-[var(--ink-primary)] outline-none focus:border-blue-500"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[var(--border-strong)] text-[13px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!exePath.trim() || saving}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[13px] font-semibold cursor-pointer"
            >
              {saving ? '添加中...' : '确认收录'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
