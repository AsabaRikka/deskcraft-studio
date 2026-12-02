import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  FolderSimple,
  Tag,
  Sparkle,
  Pulse,
  ListChecks,
  Trash,
  Broom,
  CheckSquare,
} from '@phosphor-icons/react';

export function BatchActionBar({
  selectedCount,
  totalInView,
  categories,
  onSelectAll,
  onClear,
  onBulkCategory,
  onBulkAddTag,
  onBulkToTodo,
  onBulkOrganize,
  onBulkHealthCheck,
  onBulkMarkCleanup,
  onBulkDelete,
}) {
  const [catOpen, setCatOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [tagInput, setTagInput] = useState('');

  const handleTagSubmit = (e) => {
    e.preventDefault();
    if (!tagInput.trim()) return;
    onBulkAddTag(tagInput.trim());
    setTagInput('');
    setTagOpen(false);
  };

  return (
    <AnimatePresence>
      {selectedCount > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 max-w-[calc(100%-1.5rem)]"
        >
          {/* Floating popover for Category or Tag */}
          {catOpen && (
            <div className="mb-2 p-2 rounded-2xl bg-white border border-black/[0.08] shadow-xl flex flex-wrap gap-1.5 justify-center">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    onBulkCategory(cat);
                    setCatOpen(false);
                  }}
                  className="px-3 py-1 rounded-full text-[12px] font-medium bg-[#F3F4F6] hover:bg-[#111214] hover:text-white text-[#111214] transition-colors cursor-pointer"
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {tagOpen && (
            <form
              onSubmit={handleTagSubmit}
              className="mb-2 p-2 rounded-2xl bg-white border border-black/[0.08] shadow-xl flex items-center gap-2 max-w-[320px] mx-auto"
            >
              <input
                type="text"
                autoFocus
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                placeholder="输入要批量添加的标签…"
                className="flex-1 h-8.5 px-3 rounded-xl bg-[#FAFAFA] border border-black/[0.08] text-[12.5px] text-[#111214] focus:outline-none focus:border-[#2563EB]"
              />
              <button
                type="submit"
                className="h-8.5 px-3.5 rounded-xl bg-[#111214] text-white text-[12px] font-medium cursor-pointer"
              >
                应用
              </button>
            </form>
          )}

          {/* Main Dark Floating Bar */}
          <div className="bg-[#111214] text-white rounded-full px-3 py-2 shadow-[0_18px_46px_-12px_rgba(17,18,20,0.5)] border border-white/10 flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar">
            <span className="px-2.5 py-1 rounded-full bg-white/12 text-[12px] font-medium tabular-nums whitespace-nowrap">
              已选 {selectedCount} 项
            </span>

            {selectedCount < totalInView && (
              <button
                type="button"
                onClick={onSelectAll}
                className="h-8 px-2.5 rounded-full text-[12px] text-white/80 hover:text-white hover:bg-white/10 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <CheckSquare size={14} />
                <span className="hidden sm:inline">全选当前</span>
              </button>
            )}

            <div className="w-px h-4 bg-white/15 mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={() => {
                setCatOpen((v) => !v);
                setTagOpen(false);
              }}
              className={`h-8 px-2.5 rounded-full text-[12px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                catOpen ? 'bg-white text-[#111214]' : 'text-white/90 hover:bg-white/12'
              }`}
            >
              <FolderSimple size={14} />
              <span>改虚拟分类</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTagOpen((v) => !v);
                setCatOpen(false);
              }}
              className={`h-8 px-2.5 rounded-full text-[12px] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                tagOpen ? 'bg-white text-[#111214]' : 'text-white/90 hover:bg-white/12'
              }`}
            >
              <Tag size={14} />
              <span>加标签</span>
            </button>

            <button
              type="button"
              onClick={onBulkToTodo}
              className="h-8 px-2.5 rounded-full text-[12px] text-blue-300 hover:bg-blue-500/20 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ListChecks size={14} weight="bold" />
              <span>转 To Do</span>
            </button>

            <button
              type="button"
              onClick={onBulkOrganize}
              className="h-8 px-2.5 rounded-full text-[12px] text-white/90 hover:bg-white/12 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Sparkle size={14} weight="fill" className="text-blue-400" />
              <span className="hidden md:inline">AI 提炼</span>
            </button>

            <button
              type="button"
              onClick={onBulkHealthCheck}
              className="h-8 px-2.5 rounded-full text-[12px] text-white/90 hover:bg-white/12 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Pulse size={14} weight="bold" className="text-emerald-400" />
              <span className="hidden md:inline">测活</span>
            </button>

            <button
              type="button"
              onClick={onBulkMarkCleanup}
              title="加入原平台待清理清单（适合 B站/小红书/抖音/AI对话）"
              className="h-8 px-2.5 rounded-full text-[12px] text-amber-300 hover:bg-amber-500/20 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Broom size={14} />
              <span className="hidden lg:inline">待清理</span>
            </button>

            <button
              type="button"
              onClick={onBulkDelete}
              className="h-8 px-2.5 rounded-full text-[12px] text-rose-300 hover:bg-rose-500/20 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Trash size={14} />
              <span>删除</span>
            </button>

            <button
              type="button"
              onClick={onClear}
              className="w-7.5 h-7.5 rounded-full text-white/65 hover:text-white hover:bg-white/12 flex items-center justify-center shrink-0 cursor-pointer ml-0.5"
              aria-label="取消选择"
            >
              <X size={14} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
