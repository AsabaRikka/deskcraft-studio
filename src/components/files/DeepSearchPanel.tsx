import { motion } from 'motion/react';
import {
  MagnifyingGlass,
  FolderOpen,
  Eye,
  PencilSimple,
  ArrowBendUpRight,
  FileMagnifyingGlass,
  X,
} from '@phosphor-icons/react';
import type { DeepSearchHit, FileCategory } from '../../types';
import { FILE_CATEGORY_META, formatBytes, formatRelativeTime } from '../../utils/format';
import { FileTypeIcon } from './FileTypeIcon';

interface Props {
  query: string;
  scope: string; // workspaceId or 'all'
  activeWorkspaceName: string;
  searchContent: boolean;
  category: 'all' | FileCategory;
  loading: boolean;
  results: DeepSearchHit[];
  onChangeScope: (scope: string) => void;
  onToggleSearchContent: () => void;
  onChangeCategory: (cat: 'all' | FileCategory) => void;
  onClearSearch: () => void;
  onOpenWorkbench: (hit: DeepSearchHit) => void;
  onJumpToLocation: (hit: DeepSearchHit) => void;
  onReveal: (hit: DeepSearchHit) => void;
}

const CAT_FILTERS: { id: 'all' | FileCategory; label: string }[] = [
  { id: 'all', label: '全部类型' },
  { id: 'documents', label: '文档脚本' },
  { id: 'media', label: '影音素材' },
  { id: 'images', label: '图片设计' },
  { id: 'code', label: '代码配置' },
  { id: 'folders', label: '文件夹' },
  { id: 'archives', label: '安装包/压缩' },
];

export function DeepSearchPanel({
  query,
  scope,
  activeWorkspaceName,
  searchContent,
  category,
  loading,
  results,
  onChangeScope,
  onToggleSearchContent,
  onChangeCategory,
  onClearSearch,
  onOpenWorkbench,
  onJumpToLocation,
  onReveal,
}: Props) {
  return (
    <div className="p-6 max-w-[1640px] mx-auto space-y-5">
      {/* Deep Search Control Header */}
      <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <FileMagnifyingGlass size={19} weight="duotone" />
            </div>
            <div>
              <div className="text-[14.5px] font-bold text-[var(--ink-primary)]">
                跨子目录深度检索：「{query}」
              </div>
              <div className="text-[12px] text-[var(--ink-muted)]">
                {loading
                  ? '正在穿透所有子文件夹检索...'
                  : `共找到 ${results.length} 个匹配项（最多返回前 100 条最相关结果）`}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Scope Toggle */}
            <div className="flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-[var(--border-subtle)]">
              <button
                onClick={() => onChangeScope('all')}
                className={`px-3 py-1 rounded-lg text-[12px] font-semibold cursor-pointer transition-colors ${
                  scope === 'all'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                全部目录 (桌面+已添加)
              </button>
              <button
                onClick={() => onChangeScope('current')}
                className={`px-3 py-1 rounded-lg text-[12px] font-semibold cursor-pointer transition-colors ${
                  scope !== 'all'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                仅 {activeWorkspaceName} 含子目录
              </button>
            </div>

            {/* Content Search Toggle */}
            <button
              onClick={onToggleSearchContent}
              className={`px-3 py-1.5 rounded-xl text-[12px] font-semibold border transition-all cursor-pointer ${
                searchContent
                  ? 'bg-blue-600/12 border-blue-500/40 text-blue-700 dark:text-blue-300'
                  : 'bg-[var(--bg-surface-muted)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {searchContent ? '✓ 同时搜文本内容' : '同时搜文本内容 (.txt/.md)'}
            </button>

            <button
              onClick={onClearSearch}
              className="px-3 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[12px] font-semibold text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] flex items-center gap-1 cursor-pointer"
            >
              <X size={13} />
              <span>退出搜索</span>
            </button>
          </div>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {CAT_FILTERS.map((c) => {
            const active = category === c.id;
            return (
              <button
                key={c.id}
                onClick={() => onChangeCategory(c.id)}
                className={`px-3 py-1 rounded-full text-[12px] font-semibold border transition-all cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-transparent'
                    : 'bg-[var(--bg-surface-muted)] text-[var(--ink-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results List */}
      {loading ? (
        <div className="surface-card rounded-2xl p-6 space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-14 rounded-xl bg-slate-100 dark:bg-white/[0.05] animate-pulse" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <div className="surface-card rounded-2xl p-14 text-center space-y-2.5">
          <MagnifyingGlass size={32} className="mx-auto text-[var(--ink-muted)]" />
          <div className="text-[15px] font-bold text-[var(--ink-primary)]">未在子目录中找到匹配文件</div>
          <p className="text-[12.5px] text-[var(--ink-muted)]">
            可以尝试开启「同时搜文本内容」检索脚本文案正文，或切换范围到「全部目录」。
          </p>
        </div>
      ) : (
        <div className="surface-card rounded-2xl overflow-hidden divide-y divide-[var(--border-subtle)]">
          {results.map((hit, idx) => {
            const canViewInline =
              hit.canPreviewText ||
              hit.canPreviewImage ||
              hit.canPreviewVideo ||
              hit.canPreviewAudio ||
              hit.canPreviewPdf;

            return (
              <motion.div
                key={hit.path}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.14, delay: Math.min(idx * 0.01, 0.15) }}
                onClick={() => (hit.isDirectory ? onJumpToLocation(hit) : onOpenWorkbench(hit))}
                className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/90 dark:hover:bg-white/[0.03] transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div
                    className="w-10 h-10 rounded-xl shrink-0 flex items-center justify-center"
                    style={{
                      backgroundColor:
                        FILE_CATEGORY_META[hit.category]?.bgSoft || 'rgba(100,116,139,0.1)',
                    }}
                  >
                    <FileTypeIcon category={hit.category} ext={hit.ext} size={20} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
                        {hit.name}
                      </span>
                      <span
                        className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md shrink-0 text-white"
                        style={{ backgroundColor: hit.workspaceAccent || '#2563EB' }}
                      >
                        {hit.workspaceName}
                      </span>
                    </div>

                    <div className="text-[11.5px] font-mono text-[var(--ink-muted)] truncate mt-0.5">
                      {hit.relativePath}
                      {!hit.isDirectory ? ` · ${formatBytes(hit.size)}` : ''} ·{' '}
                      {formatRelativeTime(hit.mtimeMs)}
                    </div>

                    {hit.matchSnippet && (
                      <div className="mt-1 text-[11.5px] px-2.5 py-1 rounded-lg bg-blue-500/[0.06] border border-blue-500/15 text-[var(--ink-secondary)] truncate">
                        正文命中：…{hit.matchSnippet}…
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {hit.isDirectory ? (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onJumpToLocation(hit);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-blue-600/10 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white text-[12px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <ArrowBendUpRight size={13} weight="bold" />
                      <span>进入目录</span>
                    </button>
                  ) : (
                    <>
                      {canViewInline && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenWorkbench(hit);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-semibold flex items-center gap-1 shadow-2xs cursor-pointer"
                        >
                          {hit.canPreviewText ? <PencilSimple size={13} weight="bold" /> : <Eye size={13} weight="bold" />}
                          <span>{hit.canPreviewText ? '查看/编辑' : '在线预览'}</span>
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToLocation(hit);
                        }}
                        title="在网页中跳转到该文件所在的子文件夹"
                        className="px-2.5 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                      >
                        所在目录
                      </button>
                    </>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onReveal(hit);
                    }}
                    title="在 Windows 资源管理器中定位"
                    className="w-8 h-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[var(--ink-secondary)] flex items-center justify-center cursor-pointer"
                  >
                    <FolderOpen size={14} />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
