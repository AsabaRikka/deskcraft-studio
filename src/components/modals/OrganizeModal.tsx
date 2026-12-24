import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  MagicWand,
  FolderSimple,
  ArrowRight,
  ClockCounterClockwise,
  ShieldCheck,
  CheckCircle,
  Sparkle,
} from '@phosphor-icons/react';
import type {
  OrganizeHistoryBatch,
  OrganizePreviewPlan,
  WorkspaceEntry,
} from '../../types';
import { formatBytes, formatRelativeTime } from '../../utils/format';
import { api } from '../../api/client';
import { FileTypeIcon } from '../files/FileTypeIcon';

interface Props {
  workspace: WorkspaceEntry;
  subPath?: string;
  history: OrganizeHistoryBatch[];
  onClose: () => void;
  onApplyVirtual: () => Promise<void>;
  onApplied: (batchId: string | null, movedCount: number, label: string) => void;
  onUndo: (batchId: string) => Promise<void>;
}

const STRATEGIES = [
  {
    id: 'virtual-only',
    title: '虚拟整理（不改变现有桌面布局）',
    desc: '零改动模式！只在软件视图中按主题自动创建虚拟收纳盒，绝不移动磁盘上的真实文件，Windows 桌面图标与路径 100% 保持原样',
    badge: '零改动 · 推荐',
    virtual: true,
  },
  {
    id: 'by-semantic',
    title: '物理归类：按智能主题移入文件夹',
    desc: '会真实移动磁盘上的文件夹与散落文件到分类目录中（操作可随时一键撤回）',
    badge: '物理移动',
    virtual: false,
  },
  {
    id: 'sync-shelves',
    title: '物理归类：按当前虚拟分组落盘',
    desc: '把你在虚拟视图中分好的主题盒同步成磁盘上的真实文件夹',
    badge: '落盘同步',
    virtual: false,
  },
  {
    id: 'by-type',
    title: '物理归类：仅归类散落文件（不动文件夹）',
    desc: '只整理散落在根目录的文件，保留现有文件夹和快捷方式在原地不动',
    virtual: false,
  },
  {
    id: 'by-month',
    title: '物理归类：按修改年月归档散落文件',
    desc: '生成如「按月归档_2026-12」的时间轴文件夹，适合下载与素材目录',
    virtual: false,
  },
  {
    id: 'clean-clutter',
    title: '物理归类：仅清理沉淀与安装包',
    desc: '只收拢散落的压缩包、安装包以及超过 30 天未改动的文件',
    virtual: false,
  },
];

export function OrganizeModal({
  workspace,
  subPath = '',
  history,
  onClose,
  onApplyVirtual,
  onApplied,
  onUndo,
}: Props) {
  const [tab, setTab] = useState<'plan' | 'history'>('plan');
  const [strategy, setStrategy] = useState('virtual-only');
  const [plan, setPlan] = useState<OrganizePreviewPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [undoingId, setUndoingId] = useState<string | null>(null);
  const isVirtualStrategy = strategy === 'virtual-only';

  useEffect(() => {
    let active = true;
    setLoading(true);
    const previewStrategy = strategy === 'virtual-only' ? 'by-semantic' : strategy;
    api
      .previewOrganize(workspace.id, previewStrategy, subPath)
      .then((res) => {
        if (active) setPlan(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [workspace.id, strategy, subPath]);

  async function handleApply() {
    if (isVirtualStrategy) {
      setApplying(true);
      try {
        await onApplyVirtual();
      } finally {
        setApplying(false);
      }
      return;
    }
    if (!plan || plan.totalMoves === 0) return;
    setApplying(true);
    try {
      const moves = plan.groups.flatMap((g) =>
        g.files.map((f) => ({ from: f.from, to: f.to }))
      );
      const strategyLabel =
        STRATEGIES.find((s) => s.id === strategy)?.title || '智能整理';
      const res = await api.applyOrganize(workspace.id, moves, strategyLabel, subPath);
      onApplied(res.batch?.id || null, res.movedCount, strategyLabel);
    } finally {
      setApplying(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 12 }}
        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
        onClick={(e) => e.stopPropagation()}
        className="surface-float rounded-2xl w-full max-w-[900px] max-h-[84vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <MagicWand size={19} weight="duotone" />
            </div>
            <div>
              <h2 className="text-[16px] font-bold text-[var(--ink-primary)]">
                可视化智能整理 · {workspace.name}
              </h2>
              <div className="text-[11.5px] font-mono text-[var(--ink-muted)] truncate max-w-[460px]">
                {workspace.path}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex p-0.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-[var(--border-subtle)]">
              <button
                onClick={() => setTab('plan')}
                className={`px-3 py-1 rounded-lg text-[12px] font-semibold cursor-pointer ${
                  tab === 'plan'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xs'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                方案预览
              </button>
              <button
                onClick={() => setTab('history')}
                className={`px-3 py-1 rounded-lg text-[12px] font-semibold flex items-center gap-1 cursor-pointer ${
                  tab === 'history'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xs'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                <ClockCounterClockwise size={13} />
                <span>撤回记录 ({history.length})</span>
              </button>
            </div>

            <button
              onClick={onClose}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        {tab === 'plan' ? (
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
            {/* Left Strategy Column */}
            <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-[var(--border-subtle)] p-4 overflow-y-auto space-y-2 bg-[var(--bg-surface-muted)]/45">
              <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] px-1 pb-1">
                选择整理策略
              </div>
              {STRATEGIES.map((s) => {
                const active = strategy === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => setStrategy(s.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-surface)] border-blue-600 ring-1 ring-blue-600/30 shadow-xs'
                        : 'bg-transparent border-transparent hover:bg-[var(--bg-surface)]/70 hover:border-[var(--border-subtle)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-bold text-[var(--ink-primary)]">
                        {s.title}
                      </span>
                      {s.badge && (
                        <span
                          className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded-md shrink-0 ${
                            s.virtual
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-blue-600/12 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          {s.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[12px] text-[var(--ink-muted)] mt-1 leading-relaxed">
                      {s.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Right Preview Column */}
            <div className="md:col-span-7 p-5 overflow-y-auto space-y-4">
              {loading ? (
                <div className="py-16 text-center text-[13px] text-[var(--ink-muted)]">
                  正在分析目录并推演整理方案...
                </div>
              ) : !plan || plan.totalMoves === 0 ? (
                <div className="py-14 text-center space-y-2.5">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                    <CheckCircle size={26} weight="duotone" />
                  </div>
                  <div className="text-[14.5px] font-bold text-[var(--ink-primary)]">
                    当前策略下无需移动任何文件
                  </div>
                  <p className="text-[12.5px] text-[var(--ink-muted)]">
                    该目录已十分整洁，或可以尝试切换左侧其他整理策略。
                  </p>
                </div>
              ) : (
                <>
                  <div
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border ${
                      isVirtualStrategy
                        ? 'bg-emerald-500/[0.08] border-emerald-500/25'
                        : 'bg-blue-600/[0.07] border-blue-600/20'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-2 text-[13px] font-semibold ${
                        isVirtualStrategy
                          ? 'text-emerald-800 dark:text-emerald-200'
                          : 'text-blue-800 dark:text-blue-200'
                      }`}
                    >
                      <Sparkle size={16} weight="duotone" />
                      <span>
                        {isVirtualStrategy ? (
                          <>
                            虚拟视图将聚合 <strong>{plan.totalMoves}</strong> 项至{' '}
                            <strong>{plan.groups.length}</strong> 个虚拟盒（磁盘文件 0 移动）
                          </>
                        ) : (
                          <>
                            预计物理移动 <strong>{plan.totalMoves}</strong> 个项目至{' '}
                            <strong>{plan.groups.length}</strong> 个文件夹
                          </>
                        )}
                      </span>
                    </div>
                    <span className="font-mono text-[12px] text-[var(--ink-secondary)]">
                      {formatBytes(plan.totalBytes)}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {plan.groups.map((g) => (
                      <div
                        key={g.targetFolder}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 overflow-hidden"
                      >
                        <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <FolderSimple size={17} weight="duotone" className="text-amber-600" />
                            <span className="text-[13px] font-bold text-[var(--ink-primary)]">
                              {g.targetFolder}
                            </span>
                            <span className="text-[11px] text-[var(--ink-muted)]">
                              ({g.reason})
                            </span>
                          </div>
                          <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--ink-secondary)]">
                            {g.files.length} 项
                          </span>
                        </div>

                        <div className="p-2.5 max-h-[150px] overflow-y-auto space-y-1">
                          {g.files.map((f) => (
                            <div
                              key={f.from}
                              className="flex items-center justify-between gap-2 text-[12px] px-2 py-1 rounded-lg hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <FileTypeIcon category={f.category} ext={f.ext} size={15} />
                                <span className="truncate text-[var(--ink-primary)]">{f.name}</span>
                              </span>
                              <span className="font-mono text-[11px] text-[var(--ink-muted)] shrink-0">
                                {formatBytes(f.size)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        ) : (
          /* History / Undo Tab */
          <div className="flex-1 overflow-y-auto p-5 space-y-3">
            {history.length === 0 ? (
              <div className="py-16 text-center text-[13px] text-[var(--ink-muted)]">
                暂无整理操作记录。执行整理后，每次批处理都会记录在这里供随时一键撤回。
              </div>
            ) : (
              history.map((h) => (
                <div
                  key={h.id}
                  className="surface-card rounded-xl p-4 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-[13.5px] font-bold text-[var(--ink-primary)]">
                      {h.label}
                    </div>
                    <div className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                      移动了 <strong className="font-mono">{h.count}</strong> 个文件 ·{' '}
                      {formatRelativeTime(h.createdAt)}
                    </div>
                  </div>
                  <button
                    disabled={undoingId === h.id}
                    onClick={async () => {
                      setUndoingId(h.id);
                      try {
                        await onUndo(h.id);
                      } finally {
                        setUndoingId(null);
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-500/12 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ClockCounterClockwise size={14} weight="bold" />
                    <span>{undoingId === h.id ? '恢复中...' : '一键还原'}</span>
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/50 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-[12px] text-[var(--ink-muted)]">
            <ShieldCheck size={16} weight="duotone" className="text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              {isVirtualStrategy
                ? '零改动承诺：绝不移动或重命名你的任何桌面真实文件，原桌面布局保持 100% 不变'
                : '安全模式：绝不删除任何文件，物理移动后支持随时一键撤回还原'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[var(--border-strong)] text-[13px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              取消
            </button>
            {tab === 'plan' && (
              <button
                disabled={(!isVirtualStrategy && (!plan || plan.totalMoves === 0)) || applying}
                onClick={handleApply}
                className={`px-5 py-2 rounded-xl disabled:opacity-45 text-white text-[13px] font-semibold shadow-sm flex items-center gap-2 cursor-pointer active:scale-[0.98] ${
                  isVirtualStrategy
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                <span>
                  {applying
                    ? '正在整理...'
                    : isVirtualStrategy
                      ? '启用虚拟整理（不动桌面）'
                      : `执行物理移动 (${plan?.totalMoves ?? 0} 项)`}
                </span>
                <ArrowRight size={14} weight="bold" />
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
