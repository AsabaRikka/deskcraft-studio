import React, { useRef, useState } from 'react';
import {
  X,
  UploadSimple,
  FileHtml,
  CheckCircle,
  Pulse,
  Sparkle,
  CircleNotch,
} from '@phosphor-icons/react';

export function ImportModal({
  open,
  onClose,
  onImportFile,
  onStartHealthCheck,
  onStartOrganize,
}) {
  const fileRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  if (!open) return null;

  const processFile = async (file) => {
    if (!file) return;
    setUploading(true);
    setError('');
    setResult(null);
    try {
      const res = await onImportFile(file);
      setResult(res);
    } catch (err) {
      setError(err?.message || '导入失败，请确认是有效的书签 HTML 或 JSON 文件');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleClose = () => {
    if (uploading) return;
    setResult(null);
    setError('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/25 backdrop-blur-[2px]" onClick={handleClose} />

      <div className="relative z-10 w-full max-w-[520px] bg-white rounded-2xl border border-black/[0.08] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
          <div>
            <h2 className="text-[16px] font-semibold text-[#111214] tracking-[-0.015em]">
              导入浏览器书签
            </h2>
            <p className="text-[12px] text-[#8E95A2] mt-0.5">
              支持 Chrome、Edge、Firefox、Safari、Arc 导出的 HTML 书签文件
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="w-8 h-8 rounded-full text-[#5A606B] hover:bg-black/[0.05] flex items-center justify-center cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {!result ? (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileRef.current?.click()}
                className={`rounded-2xl border-2 border-dashed p-8 text-center cursor-pointer transition-all ${
                  dragging
                    ? 'border-[#2563EB] bg-blue-50/40'
                    : 'border-black/[0.1] bg-[#FAFAFA] hover:border-black/[0.2] hover:bg-[#F4F5F7]'
                }`}
              >
                <input
                  ref={fileRef}
                  type="file"
                  accept=".html,.htm,.json"
                  className="hidden"
                  onChange={(e) => processFile(e.target.files?.[0])}
                />

                <div className="w-12 h-12 rounded-2xl bg-white border border-black/[0.07] shadow-xs mx-auto flex items-center justify-center mb-3">
                  {uploading ? (
                    <CircleNotch size={22} className="animate-spin text-[#2563EB]" />
                  ) : (
                    <UploadSimple size={22} className="text-[#111214]" />
                  )}
                </div>

                <div className="text-[14px] font-medium text-[#111214]">
                  {uploading ? '正在解析并自动去重…' : '拖入 bookmarks.html 文件，或点击选择'}
                </div>
                <div className="text-[12px] text-[#8E95A2] mt-1">
                  自动保留原目录路径、跳过重复链接并完成初步智能归类
                </div>
              </div>

              <div className="rounded-xl bg-[#FAFAFA] border border-black/[0.05] p-4 space-y-2 text-[12px] text-[#5A606B]">
                <div className="font-medium text-[#111214] flex items-center gap-1.5">
                  <FileHtml size={15} className="text-[#2563EB]" />
                  如何从浏览器导出书签？
                </div>
                <p className="leading-relaxed">
                  <strong>Chrome / Edge：</strong>打开书签管理器（
                  <code className="px-1 py-0.5 rounded bg-black/[0.05] text-[#111214]">
                    Ctrl + Shift + O
                  </code>
                  ）→ 右上角「…」菜单 → 选择「导出书签」得到 HTML 文件。
                </p>
              </div>

              {error && (
                <div className="text-[12.5px] text-rose-600 bg-rose-50 border border-rose-200/70 px-3.5 py-2.5 rounded-xl">
                  {error}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-5">
              <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/70 p-5 flex items-start gap-3.5">
                <CheckCircle size={24} weight="fill" className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-[15px] font-semibold text-emerald-950">
                    导入完成！新增 {result.addedCount} 条书签
                  </div>
                  <div className="text-[12.5px] text-emerald-800/80 mt-1">
                    共解析 {result.parsed} 条有效链接，自动去重跳过 {result.skippedCount} 条已有记录。
                  </div>
                </div>
              </div>

              {result.addedIds?.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-[12.5px] font-medium text-[#5A606B]">
                    接下来可以对刚导入的 {result.addedIds.length} 条书签立即执行：
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        onStartHealthCheck({ ids: result.addedIds });
                        handleClose();
                      }}
                      className="h-11 px-4 rounded-xl bg-white border border-black/[0.1] hover:bg-[#F3F4F6] text-[13px] font-medium text-[#111214] inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Pulse size={16} weight="bold" className="text-emerald-600" />
                      <span>批量测活</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onStartOrganize({ ids: result.addedIds });
                        handleClose();
                      }}
                      className="h-11 px-4 rounded-xl bg-[#111214] hover:bg-[#23252A] text-[13px] font-medium text-white inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Sparkle size={15} weight="fill" />
                      <span>抓取封面 + 生成概要</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleClose}
                  className="h-9.5 px-5 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[13px] font-medium text-[#111214] cursor-pointer"
                >
                  完成
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
