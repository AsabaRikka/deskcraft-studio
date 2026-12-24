import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  MagnifyingGlass,
  Play,
  ArrowSquareOut,
  FolderSimple,
  ArrowElbowDownLeft,
} from '@phosphor-icons/react';
import type { FileItem, SoftwareItem, WorkspaceEntry } from '../../types';
import { FileTypeIcon } from '../files/FileTypeIcon';
import { SoftwareIconTile } from '../system/SoftwareHubView';
import { formatBytes } from '../../utils/format';

interface Props {
  workspaces: WorkspaceEntry[];
  files: FileItem[];
  apps: SoftwareItem[];
  onClose: () => void;
  onSelectWorkspace: (id: string) => void;
  onOpenFile: (file: FileItem) => void;
  onLaunchApp: (app: SoftwareItem) => void;
}

type ResultItem =
  | { kind: 'app'; id: string; app: SoftwareItem }
  | { kind: 'file'; id: string; file: FileItem }
  | { kind: 'workspace'; id: string; workspace: WorkspaceEntry };

export function CommandPalette({
  workspaces,
  files,
  apps,
  onClose,
  onSelectWorkspace,
  onOpenFile,
  onLaunchApp,
}: Props) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);

  const results = useMemo<ResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: ResultItem[] = [];

    // Apps (prioritize launchable & pinned)
    const matchedApps = apps
      .filter((a) =>
        !q
          ? a.pinned || a.launchCount > 0 || a.canLaunch
          : a.name.toLowerCase().includes(q) || a.publisher.toLowerCase().includes(q)
      )
      .slice(0, q ? 8 : 5);
    for (const app of matchedApps) {
      list.push({ kind: 'app', id: `app:${app.id}`, app });
    }

    // Current workspace files
    const matchedFiles = files
      .filter((f) => (!q ? true : f.name.toLowerCase().includes(q)))
      .slice(0, q ? 8 : 5);
    for (const file of matchedFiles) {
      list.push({ kind: 'file', id: `file:${file.id}`, file });
    }

    // Workspaces
    const matchedWs = workspaces.filter((w) =>
      !q ? true : w.name.toLowerCase().includes(q) || w.path.toLowerCase().includes(q)
    );
    for (const workspace of matchedWs) {
      list.push({ kind: 'workspace', id: `ws:${workspace.id}`, workspace });
    }

    return list;
  }, [apps, files, workspaces, query]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  function activate(item: ResultItem) {
    if (item.kind === 'app') onLaunchApp(item.app);
    else if (item.kind === 'file') onOpenFile(item.file);
    else onSelectWorkspace(item.workspace.id);
    onClose();
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCursor((c) => (results.length ? (c + 1) % results.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCursor((c) => (results.length ? (c - 1 + results.length) % results.length : 0));
      } else if (e.key === 'Enter' && results[cursor]) {
        e.preventDefault();
        activate(results[cursor]);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [results, cursor]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-start justify-center pt-[12vh] p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: -8 }}
        transition={{ duration: 0.16 }}
        onClick={(e) => e.stopPropagation()}
        className="surface-float rounded-2xl w-full max-w-[600px] overflow-hidden"
      >
        {/* Search Input */}
        <div className="px-4 py-3.5 border-b border-[var(--border-subtle)] flex items-center gap-3">
          <MagnifyingGlass size={19} className="text-blue-600 dark:text-blue-400 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入文件名、文件夹名或本地软件名，回车直达..."
            className="flex-1 bg-transparent text-[14.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
          />
          <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-white/8 text-[var(--ink-muted)]">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[420px] overflow-y-auto p-2 space-y-0.5">
          {results.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">
              未找到匹配的文件或本地软件
            </div>
          ) : (
            results.map((item, idx) => {
              const active = idx === cursor;
              return (
                <button
                  key={item.id}
                  onMouseEnter={() => setCursor(idx)}
                  onClick={() => activate(item)}
                  className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600/10 text-[var(--ink-primary)]'
                      : 'text-[var(--ink-secondary)] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  {item.kind === 'app' && (
                    <>
                      <div className="flex items-center gap-3 min-w-0">
                        <SoftwareIconTile app={item.app} size="sm" />
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                            {item.app.name}
                          </div>
                          <div className="text-[11px] text-[var(--ink-muted)] truncate">
                            本地软件 · {item.app.publisher}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1 shrink-0">
                        <Play size={11} weight="fill" />
                        <span>启动</span>
                      </span>
                    </>
                  )}

                  {item.kind === 'file' && (
                    <>
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                          <FileTypeIcon category={item.file.category} ext={item.file.ext} size={17} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                            {item.file.name}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                            {item.file.isDirectory
                              ? `${item.file.childCount} 项`
                              : formatBytes(item.file.size)}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] text-[var(--ink-muted)] flex items-center gap-1 shrink-0">
                        <ArrowSquareOut size={12} />
                        <span>打开</span>
                      </span>
                    </>
                  )}

                  {item.kind === 'workspace' && (
                    <>
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                          <FolderSimple size={17} weight="duotone" color={item.workspace.accent} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-semibold text-[var(--ink-primary)] truncate">
                            切换工作区 · {item.workspace.name}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--ink-muted)] truncate">
                            {item.workspace.path}
                          </div>
                        </div>
                      </div>
                      <ArrowElbowDownLeft size={13} className="text-[var(--ink-muted)] shrink-0" />
                    </>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
          <span>↑ ↓ 选择 · Enter 执行</span>
          <span className="font-mono">DeskCraft Command</span>
        </div>
      </motion.div>
    </div>
  );
}
