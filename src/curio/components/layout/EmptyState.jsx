import React from 'react';
import { BookmarkSimple, Plus, UploadSimple, FunnelX } from '@phosphor-icons/react';

export function EmptyState({ hasFilters, onClearFilters, onOpenAdd, onOpenImport }) {
  return (
    <div className="my-16 max-w-[420px] mx-auto text-center px-6 py-10 rounded-3xl bg-white border border-black/[0.06] shadow-[0_8px_30px_-14px_rgba(17,18,20,0.08)]">
      <div className="w-12 h-12 rounded-2xl bg-[#F3F4F6] text-[#5A606B] flex items-center justify-center mx-auto mb-4">
        {hasFilters ? <FunnelX size={22} /> : <BookmarkSimple size={22} />}
      </div>

      <h3 className="text-[16px] font-semibold text-[#111214] tracking-[-0.015em]">
        {hasFilters ? '没有匹配的书签' : '画廊里还没有书签'}
      </h3>

      <p className="text-[13px] text-[#8E95A2] mt-1.5 leading-relaxed">
        {hasFilters
          ? '尝试调整搜索关键词，或清空当前的分类与健康状态筛选条件。'
          : '添加一个常用链接，或者直接导入浏览器的 bookmarks.html 开始智能整理。'}
      </p>

      <div className="mt-6 flex items-center justify-center gap-2.5">
        {hasFilters ? (
          <button
            type="button"
            onClick={onClearFilters}
            className="h-9.5 px-4 rounded-full bg-[#111214] text-white text-[13px] font-medium hover:bg-[#23252A] cursor-pointer"
          >
            重置筛选
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onOpenImport}
              className="h-9.5 px-4 rounded-full bg-white border border-black/[0.09] text-[#111214] text-[13px] font-medium hover:bg-[#F3F4F6] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UploadSimple size={15} />
              导入书签
            </button>
            <button
              type="button"
              onClick={onOpenAdd}
              className="h-9.5 px-4 rounded-full bg-[#111214] text-white text-[13px] font-medium hover:bg-[#23252A] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={15} weight="bold" />
              添加链接
            </button>
          </>
        )}
      </div>
    </div>
  );
}
