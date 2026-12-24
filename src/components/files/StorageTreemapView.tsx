import { motion } from 'motion/react';
import { HardDrives, Broom, Clock, ArrowSquareOut } from '@phosphor-icons/react';
import type { FileCategory, FileItem, WorkspaceScanResult } from '../../types';
import { FILE_CATEGORY_META, formatBytes, formatRelativeTime } from '../../utils/format';
import { FileTypeIcon } from './FileTypeIcon';

interface Props {
  scan: WorkspaceScanResult;
  items: FileItem[];
  onSelectItem: (item: FileItem) => void;
  onOpenItem: (item: FileItem) => void;
  onOpenOrganize: () => void;
}

export function StorageTreemapView({
  scan,
  items,
  onSelectItem,
  onOpenItem,
  onOpenOrganize,
}: Props) {
  const sortedBySize = [...items]
    .filter((i) => i.size > 0)
    .sort((a, b) => b.size - a.size);

  const topBlocks = sortedBySize.slice(0, 14);
  const topTotal = Math.max(1, topBlocks.reduce((acc, i) => acc + i.size, 0));

  const categoryRows = (Object.keys(FILE_CATEGORY_META) as FileCategory[])
    .map((cat) => ({
      cat,
      meta: FILE_CATEGORY_META[cat],
      count: scan.stats.categoryBreakdown[cat]?.count || 0,
      size: scan.stats.categoryBreakdown[cat]?.size || 0,
    }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.size - a.size);

  const maxCatSize = Math.max(1, categoryRows[0]?.size || 1);

  return (
    <div className="p-6 max-w-[1640px] mx-auto space-y-6">
      {/* Proportional Visual Space Map */}
      <div className="surface-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold text-[var(--ink-primary)] flex items-center gap-2">
              <HardDrives size={18} weight="duotone" className="text-blue-600 dark:text-blue-400" />
              <span>空间体积分布热图</span>
            </h2>
            <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
              面积与当前目录下单文件 / 文件夹占用体积成正比，点击色块即可预览或定位
            </p>
          </div>
          <div className="font-mono text-[13px] font-bold px-3 py-1 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-[var(--ink-primary)]">
            合计 {formatBytes(scan.stats.totalSize)}
          </div>
        </div>

        {topBlocks.length === 0 ? (
          <div className="py-16 text-center text-[13px] text-[var(--ink-muted)]">
            当前目录下暂无可统计体积的文件
          </div>
        ) : (
          <div className="grid grid-cols-12 auto-rows-[94px] gap-2.5">
            {topBlocks.map((item, idx) => {
              const share = item.size / topTotal;
              const colSpan =
                idx === 0
                  ? 'col-span-12 md:col-span-6 row-span-2'
                  : idx === 1
                    ? 'col-span-12 sm:col-span-6 md:col-span-6'
                    : idx < 5
                      ? 'col-span-6 md:col-span-3'
                      : 'col-span-6 sm:col-span-4 md:col-span-3';
              const meta = FILE_CATEGORY_META[item.category];

              return (
                <motion.button
                  key={item.id}
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: idx * 0.025 }}
                  onClick={() => onSelectItem(item)}
                  onDoubleClick={() => onOpenItem(item)}
                  style={{
                    backgroundColor: meta.bgSoft,
                    borderColor: `${meta.color}38`,
                  }}
                  className={`${colSpan} rounded-xl border p-3.5 text-left flex flex-col justify-between overflow-hidden group hover:brightness-98 dark:hover:brightness-110 transition-all cursor-pointer`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md text-white shrink-0"
                      style={{ backgroundColor: meta.color }}
                    >
                      {meta.short}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[var(--ink-secondary)]">
                      {Math.max(1, Math.round(share * 100))}%
                    </span>
                  </div>

                  <div className="min-w-0">
                    <div className="text-[13px] font-bold text-[var(--ink-primary)] truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {item.name}
                    </div>
                    <div className="text-[11.5px] font-mono text-[var(--ink-secondary)] mt-0.5">
                      {formatBytes(item.size)} · {formatRelativeTime(item.mtimeMs)}
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Two Columns: Category Breakdown & Cleanup Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Category Storage Bars */}
        <div className="lg:col-span-7 surface-card rounded-2xl p-5 space-y-4">
          <h3 className="text-[14.5px] font-bold text-[var(--ink-primary)]">分类占用明细</h3>
          <div className="space-y-3.5">
            {categoryRows.map((row) => {
              const pct = Math.max(3, Math.round((row.size / maxCatSize) * 100));
              return (
                <div key={row.cat} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: row.meta.color }}
                      />
                      <span>{row.meta.label}</span>
                      <span className="font-mono text-[11px] font-normal text-[var(--ink-muted)]">
                        {row.count} 项
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-[var(--ink-secondary)]">
                      {formatBytes(row.size)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${pct}%`, backgroundColor: row.meta.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Largest Files + Smart Clean Recommendations */}
        <div className="lg:col-span-5 surface-card rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[14.5px] font-bold text-[var(--ink-primary)]">最大文件 Top 6</h3>
              <button
                onClick={onOpenOrganize}
                className="text-[12px] font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Broom size={14} weight="duotone" />
                <span>一键归档清理</span>
              </button>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {sortedBySize.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  onClick={() => onSelectItem(item)}
                  className="py-2.5 flex items-center justify-between gap-3 group cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileTypeIcon category={item.category} ext={item.ext} size={18} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[var(--ink-primary)] truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)] flex items-center gap-1.5">
                        {item.isStale && <Clock size={11} className="text-amber-500" />}
                        <span>{formatRelativeTime(item.mtimeMs)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[12px] font-semibold text-[var(--ink-secondary)]">
                      {formatBytes(item.size)}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenItem(item);
                      }}
                      className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded-md hover:bg-blue-500/10 text-blue-600 flex items-center justify-center cursor-pointer"
                    >
                      <ArrowSquareOut size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-600/[0.06] border border-blue-600/15 flex items-center justify-between gap-3">
            <div className="text-[12px] text-[var(--ink-secondary)]">
              检测到 <strong className="text-[var(--ink-primary)]">{scan.stats.installerCount}</strong> 个压缩/安装包，
              <strong className="text-[var(--ink-primary)]">{scan.stats.staleCount}</strong> 个超 30 天未改动文件
            </div>
            <button
              onClick={onOpenOrganize}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-semibold shrink-0 cursor-pointer"
            >
              预览整理
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
