import React, { useEffect, useState } from 'react';
import {
  X,
  Sparkle,
  Eye,
  EyeSlash,
  CheckCircle,
  WarningCircle,
  DownloadSimple,
  ArrowCounterClockwise,
  Plus,
  CircleNotch,
} from '@phosphor-icons/react';

const PRESETS = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-7B-Instruct',
  },
  {
    id: 'ollama',
    name: '本地 Ollama',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:7b',
  },
];

export function SettingsModal({
  open,
  settings,
  onClose,
  onSave,
  onTestAi,
  onResetDemo,
}) {
  const [form, setForm] = useState(settings);
  const [showKey, setShowKey] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    if (open && settings) {
      setForm(settings);
      setTestResult(null);
    }
  }, [open, settings]);

  if (!open || !form) return null;

  const applyPreset = (preset) => {
    setForm((prev) => ({
      ...prev,
      providerPreset: preset.id,
      apiBaseUrl: preset.baseUrl,
      model: preset.model,
      apiKey: preset.id === 'ollama' && !prev.apiKey ? 'ollama' : prev.apiKey,
    }));
    setTestResult(null);
  };

  const handleAddCategory = (e) => {
    e.preventDefault();
    const cleaned = newCategory.trim();
    if (!cleaned) return;
    if (!form.categories.includes(cleaned)) {
      setForm((prev) => ({ ...prev, categories: [...prev.categories, cleaned] }));
    }
    setNewCategory('');
  };

  const handleRemoveCategory = (cat) => {
    if (form.categories.length <= 1) return;
    setForm((prev) => ({
      ...prev,
      categories: prev.categories.filter((c) => c !== cat),
    }));
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await onTestAi(form);
      setTestResult({ ok: true, message: `连接成功（模型：${res.model}）` });
    } catch (err) {
      setTestResult({ ok: false, message: err?.message || '连接失败' });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(form);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/25 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative z-10 w-full max-w-[600px] max-h-[88dvh] bg-white rounded-2xl border border-black/[0.08] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-[16px] font-semibold text-[#111214] tracking-[-0.015em]">
              AI 引擎与书签库设置
            </h2>
            <p className="text-[12px] text-[#8E95A2] mt-0.5">
              支持任意 OpenAI 兼容接口，未开启时自动使用本地规则与摘要提取
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full text-[#5A606B] hover:bg-black/[0.05] flex items-center justify-center cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* AI Toggle & Provider */}
          <div className="rounded-2xl border border-black/[0.07] bg-[#FAFAFA] p-4 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Sparkle size={17} weight="fill" className="text-[#2563EB]" />
                <div>
                  <div className="text-[13.5px] font-semibold text-[#111214]">
                    启用大模型智能分类与链接概要
                  </div>
                  <div className="text-[11.5px] text-[#8E95A2]">
                    配置后将自动调用模型生成高质量中文概要、看点与标签
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={form.aiEnabled}
                onClick={() => setForm((p) => ({ ...p, aiEnabled: !p.aiEnabled }))}
                className={`w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${
                  form.aiEnabled ? 'bg-[#2563EB]' : 'bg-zinc-300'
                }`}
              >
                <span
                  className={`block w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform absolute top-[3px] ${
                    form.aiEnabled ? 'translate-x-[23px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`px-3 py-1 rounded-full text-[12px] font-medium border transition-colors cursor-pointer ${
                    form.apiBaseUrl === p.baseUrl
                      ? 'bg-[#111214] text-white border-[#111214]'
                      : 'bg-white text-[#4B505A] border-black/[0.08] hover:bg-[#F3F4F6]'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 sm:col-span-2">
                <label className="block text-[12px] font-medium text-[#4B505A]">
                  API Base URL
                </label>
                <input
                  type="text"
                  value={form.apiBaseUrl || ''}
                  onChange={(e) => setForm((p) => ({ ...p, apiBaseUrl: e.target.value }))}
                  placeholder="https://api.deepseek.com/v1"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-black/[0.09] text-[13px] text-[#111214] focus:outline-none focus:border-[#2563EB]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[12px] font-medium text-[#4B505A]">API Key</label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={form.apiKey || ''}
                    onChange={(e) => setForm((p) => ({ ...p, apiKey: e.target.value }))}
                    placeholder="sk-..."
                    className="w-full h-10 pl-3 pr-9 rounded-xl bg-white border border-black/[0.09] text-[13px] text-[#111214] focus:outline-none focus:border-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E95A2] hover:text-[#111214] cursor-pointer"
                    aria-label={showKey ? '隐藏 Key' : '显示 Key'}
                  >
                    {showKey ? <EyeSlash size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[12px] font-medium text-[#4B505A]">模型名称</label>
                <input
                  type="text"
                  value={form.model || ''}
                  onChange={(e) => setForm((p) => ({ ...p, model: e.target.value }))}
                  placeholder="deepseek-chat"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-black/[0.09] text-[13px] text-[#111214] focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={testing}
                onClick={handleTest}
                className="h-8.5 px-3.5 rounded-full bg-white border border-black/[0.1] hover:bg-[#F3F4F6] text-[12.5px] font-medium text-[#111214] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {testing && <CircleNotch size={13} className="animate-spin" />}
                <span>{testing ? '测试连接中…' : '测试 API 连接'}</span>
              </button>

              {testResult && (
                <span
                  className={`inline-flex items-center gap-1.5 text-[12px] ${
                    testResult.ok ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle size={15} weight="fill" />
                  ) : (
                    <WarningCircle size={15} weight="fill" />
                  )}
                  <span className="max-w-[300px] truncate">{testResult.message}</span>
                </span>
              )}
            </div>
          </div>

          {/* Custom Smart Categories */}
          <div className="space-y-2.5">
            <label className="block text-[13px] font-semibold text-[#111214]">
              智能分类体系
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(form.categories || []).map((cat) => (
                <span
                  key={cat}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F3F4F6] text-[12.5px] text-[#2A2D34]"
                >
                  <span>{cat}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveCategory(cat)}
                    className="text-[#8E95A2] hover:text-[#111214] cursor-pointer"
                    aria-label={`移除分类 ${cat}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
            <form onSubmit={handleAddCategory} className="flex gap-2">
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="新增分类名称（如：产品案例）"
                className="flex-1 h-9.5 px-3 rounded-xl bg-[#FAFAFA] border border-black/[0.08] text-[12.5px] focus:outline-none focus:bg-white focus:border-[#2563EB]"
              />
              <button
                type="submit"
                className="h-9.5 px-3.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[12.5px] font-medium text-[#111214] inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} />
                添加
              </button>
            </form>
          </div>

          {/* Concurrency & Timeout */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-[12.5px]">
                <span className="font-medium text-[#4B505A]">批量并发数</span>
                <span className="tabular-nums font-semibold text-[#111214]">
                  {form.concurrency} 路
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={form.concurrency || 5}
                onChange={(e) => setForm((p) => ({ ...p, concurrency: Number(e.target.value) }))}
                className="w-full accent-[#2563EB]"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[12.5px]">
                <span className="font-medium text-[#4B505A]">单链接测活超时</span>
                <span className="tabular-nums font-semibold text-[#111214]">
                  {Math.round((form.timeoutMs || 10000) / 1000)} 秒
                </span>
              </div>
              <input
                type="range"
                min={4000}
                max={20000}
                step={2000}
                value={form.timeoutMs || 10000}
                onChange={(e) => setForm((p) => ({ ...p, timeoutMs: Number(e.target.value) }))}
                className="w-full accent-[#2563EB]"
              />
            </div>
          </div>

          {/* Data Backup & Reset */}
          <div className="pt-3 border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <a
                href="/api/bookmarks/export?format=html"
                className="h-9 px-3.5 rounded-full bg-white border border-black/[0.09] hover:bg-[#F3F4F6] text-[12.5px] font-medium text-[#2A2D34] inline-flex items-center gap-1.5"
              >
                <DownloadSimple size={14} />
                导出 HTML
              </a>
              <a
                href="/api/bookmarks/export?format=json"
                className="h-9 px-3.5 rounded-full bg-white border border-black/[0.09] hover:bg-[#F3F4F6] text-[12.5px] font-medium text-[#2A2D34] inline-flex items-center gap-1.5"
              >
                <DownloadSimple size={14} />
                导出 JSON
              </a>
            </div>

            <button
              type="button"
              onClick={async () => {
                await onResetDemo();
                onClose();
              }}
              className="h-9 px-3.5 rounded-full text-[12.5px] font-medium text-[#5A606B] hover:text-[#111214] hover:bg-black/[0.04] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowCounterClockwise size={14} />
              恢复精选示例数据
            </button>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-black/[0.06] bg-white flex justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9.5 px-4 rounded-full text-[13px] font-medium text-[#5A606B] hover:bg-black/[0.04] cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="h-9.5 px-5 rounded-full bg-[#111214] text-white text-[13px] font-medium hover:bg-[#23252A] active:scale-[0.98] cursor-pointer disabled:opacity-50"
          >
            {saving ? '保存中…' : '保存设置'}
          </button>
        </div>
      </div>
    </div>
  );
}
