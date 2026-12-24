import { useState } from 'react';
import { motion } from 'motion/react';
import { X, SquaresFour } from '@phosphor-icons/react';
import { WORKSPACE_ACCENTS } from '../../utils/format';

interface Props {
  onClose: () => void;
  onCreate: (name: string, accent: string) => Promise<void>;
}

export function CreateShelfModal({ onClose, onCreate }: Props) {
  const [name, setName] = useState('');
  const [accent, setAccent] = useState('#2563EB');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onCreate(name.trim(), accent);
      onClose();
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
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        onClick={(e) => e.stopPropagation()}
        className="surface-float rounded-2xl w-full max-w-[420px] overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SquaresFour size={18} weight="duotone" className="text-blue-600" />
            <h3 className="text-[15px] font-bold text-[var(--ink-primary)]">新建自定义收纳盒</h3>
          </div>
          <button onClick={onClose} className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer">
            <X size={17} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[12.5px] font-semibold text-[var(--ink-primary)]">
              收纳盒名称
            </label>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：本周待办项目、客户交付素材、待发资料"
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[13px] text-[var(--ink-primary)] outline-none focus:border-blue-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[12.5px] font-semibold text-[var(--ink-primary)]">
              标签色
            </label>
            <div className="flex items-center gap-2">
              {WORKSPACE_ACCENTS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setAccent(c)}
                  style={{ backgroundColor: c }}
                  className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                    accent === c
                      ? 'ring-2 ring-offset-2 ring-offset-[var(--bg-surface)] ring-blue-600 scale-110'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="pt-1 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl border border-[var(--border-strong)] text-[12.5px] font-semibold text-[var(--ink-secondary)] cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!name.trim() || saving}
              className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[12.5px] font-semibold cursor-pointer"
            >
              {saving ? '创建中...' : '创建收纳盒'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
