import { useState } from 'react';
import { motion } from 'motion/react';
import { X, FolderSimplePlus, DownloadSimple, FileText, Image } from '@phosphor-icons/react';
import { WORKSPACE_ACCENTS } from '../utils/format';
import { api } from '../api/client';

interface Props {
  knownPaths: { desktop: string; downloads: string; documents: string; pictures: string };
  onClose: () => void;
  onAdded: (workspaceId: string) => void;
  onNotify: (title: string, description?: string, tone?: 'info' | 'success' | 'error') => void;
}

export function AddFolderModal({ knownPaths, onClose, onAdded, onNotify }: Props) {
  const [folderPath, setFolderPath] = useState('');
  const [name, setName] = useState('');
  const [accent, setAccent] = useState('#0D9488');
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);

  const presets = [
    { label: '下载目录', path: knownPaths.downloads, accent: '#0D9488', icon: DownloadSimple },
    { label: '我的文档', path: knownPaths.documents, accent: '#2563EB', icon: FileText },
    { label: '图片素材', path: knownPaths.pictures, accent: '#E11D48', icon: Image },
  ].filter((p) => Boolean(p.path));

  async function handleBrowse() {
    setPicking(true);
    try {
      const res = await api.pickFolder();
      if (res.path) {
        setFolderPath(res.path);
        const seg = res.path.split(/[\\/]/).filter(Boolean).pop() || '';
        if (!name) setName(seg);
      }
    } catch (err) {
      onNotify('无法打开系统文件夹选择器', (err as Error).message, 'error');
    } finally {
      setPicking(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!folderPath.trim()) return;
    setSaving(true);
    try {
      const res = await api.addWorkspace({
        folderPath: folderPath.trim(),
        name: name.trim() || undefined,
        accent,
      });
      onNotify(
        res.existed ? '该文件夹已在工作区中' : '已挂载本地文件夹',
        res.workspace.path,
        'success'
      );
      onAdded(res.workspace.id);
    } catch (err) {
      onNotify('添加文件夹失败', (err as Error).message, 'error');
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
        className="surface-float rounded-2xl w-full max-w-[500px] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-600/12 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <FolderSimplePlus size={18} weight="duotone" />
            </div>
            <h2 className="text-[15.5px] font-bold text-[var(--ink-primary)]">
              添加可视化整理文件夹
            </h2>
          </div>
          <button onClick={onClose} className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Quick Presets */}
          {presets.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                常用系统目录快捷填入
              </div>
              <div className="grid grid-cols-3 gap-2">
                {presets.map((p) => {
                  const Icon = p.icon;
                  return (
                    <button
                      type="button"
                      key={p.label}
                      onClick={() => {
                        setFolderPath(p.path);
                        setName(p.label);
                        setAccent(p.accent);
                      }}
                      className="p-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] hover:border-blue-500/40 hover:bg-blue-500/[0.04] text-left transition-all cursor-pointer"
                    >
                      <Icon size={17} weight="duotone" style={{ color: p.accent }} />
                      <div className="text-[12.5px] font-semibold text-[var(--ink-primary)] mt-1.5">
                        {p.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Path Input + Native Browse */}
          <div className="space-y-1.5">
            <label className="block text-[12.5px] font-semibold text-[var(--ink-primary)]">
              本地文件夹路径
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={folderPath}
                onChange={(e) => setFolderPath(e.target.value)}
                placeholder="例如 D:\Projects 或 C:\Users\...\Downloads"
                className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[12.5px] font-mono text-[var(--ink-primary)] outline-none focus:border-blue-500"
              />
              <button
                type="button"
                disabled={picking}
                onClick={handleBrowse}
                className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-[12.5px] font-semibold shrink-0 cursor-pointer disabled:opacity-50"
              >
                {picking ? '选择中...' : '浏览文件夹'}
              </button>
            </div>
          </div>

          {/* Display Name */}
          <div className="space-y-1.5">
            <label className="block text-[12.5px] font-semibold text-[var(--ink-primary)]">
              空间显示名称
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="留空默认使用文件夹原名"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[13px] text-[var(--ink-primary)] outline-none focus:border-blue-500"
            />
          </div>

          {/* Accent Picker */}
          <div className="space-y-1.5">
            <label className="block text-[12.5px] font-semibold text-[var(--ink-primary)]">
              标识色
            </label>
            <div className="flex items-center gap-2">
              {WORKSPACE_ACCENTS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setAccent(c)}
                  style={{ backgroundColor: c }}
                  className={`w-7 h-7 rounded-full transition-transform cursor-pointer ${
                    accent === c ? 'ring-2 ring-offset-2 ring-offset-[var(--bg-surface)] ring-blue-600 scale-110' : 'opacity-80 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[var(--border-strong)] text-[13px] font-semibold text-[var(--ink-secondary)] cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!folderPath.trim() || saving}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[13px] font-semibold cursor-pointer"
            >
              {saving ? '添加中...' : '挂载到侧栏'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
