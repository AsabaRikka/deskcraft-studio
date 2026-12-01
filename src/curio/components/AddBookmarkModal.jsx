import React, { useState } from 'react';
import { X, LinkSimple, Sparkle, CircleNotch } from '@phosphor-icons/react';

export function AddBookmarkModal({ open, categories, onClose, onAdd }) {
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!url.trim()) {
      setError('请输入网页链接');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onAdd({
        url: url.trim(),
        category: category || undefined,
        notes: notes.trim() || undefined,
      });
      setUrl('');
      setCategory('');
      setNotes('');
      onClose();
    } catch (err) {
      setError(err?.message || '添加失败，请检查链接');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/25 backdrop-blur-[2px]"
        onClick={() => !submitting && onClose()}
      />

      <div className="relative z-10 w-full max-w-[480px] bg-white rounded-2xl border border-black/[0.08] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
          <div>
            <h2 className="text-[16px] font-semibold text-[#111214] tracking-[-0.015em]">
              添加新书签
            </h2>
            <p className="text-[12px] text-[#8E95A2] mt-0.5">
              自动抓取封面图、检测链接可用性并生成概要与智能分类
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="w-8 h-8 rounded-full text-[#5A606B] hover:bg-black/[0.05] flex items-center justify-center cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="add-url-input" className="block text-[12.5px] font-medium text-[#3F444E]">
              网页地址
            </label>
            <div className="relative">
              <LinkSimple
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8E95A2]"
              />
              <input
                id="add-url-input"
                type="text"
                autoFocus
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/article"
                className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#FAFAFA] border border-black/[0.09] text-[13.5px] text-[#111214] placeholder:text-[#8E95A2] focus:outline-none focus:bg-white focus:border-[#2563EB] focus:ring-3 focus:ring-[#2563EB]/12"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="add-cat-select" className="block text-[12.5px] font-medium text-[#3F444E]">
              分类（留空则自动智能归类）
            </label>
            <select
              id="add-cat-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-[#FAFAFA] border border-black/[0.09] text-[13px] text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB]"
            >
              <option value="">自动智能分类</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="add-notes-input" className="block text-[12.5px] font-medium text-[#3F444E]">
              个人备注（可选）
            </label>
            <textarea
              id="add-notes-input"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="随手记一句收藏原因…"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAFAFA] border border-black/[0.09] text-[13px] text-[#111214] placeholder:text-[#8E95A2] focus:outline-none focus:bg-white focus:border-[#2563EB] resize-none"
            />
          </div>

          {error && (
            <div className="text-[12.5px] text-rose-600 bg-rose-50 border border-rose-200/70 px-3.5 py-2 rounded-xl">
              {error}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-10 px-4 rounded-full text-[13px] font-medium text-[#5A606B] hover:bg-black/[0.04] cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-5 rounded-full bg-[#111214] text-white text-[13px] font-medium hover:bg-[#23252A] active:scale-[0.98] inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <CircleNotch size={15} className="animate-spin" />
                  <span>正在抓取与提炼…</span>
                </>
              ) : (
                <>
                  <Sparkle size={14} weight="fill" />
                  <span>采集并归档</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
