import React, { useEffect, useState } from 'react';
import {
  X,
  CheckCircle,
  WarningCircle,
  Copy,
  Check,
  ArrowUpRight,
  ArrowsClockwise,
  SignOut,
  CircleNotch,
  Key,
  ShieldCheck,
} from '@phosphor-icons/react';
import { formatRelativeTime } from '../gallery/healthMeta.js';

export function MsTodoConnectModal({
  open,
  msStatus,
  onClose,
  onStartDeviceCode,
  onPollDeviceCode,
  onConnectToken,
  onSyncNow,
  onDisconnect,
}) {
  const [mode, setMode] = useState('oauth'); // 'oauth' | 'token'
  const [clientId, setClientId] = useState(msStatus?.clientId || '');
  const [tenant, setTenant] = useState(msStatus?.tenant || 'consumers');
  const [deviceInfo, setDeviceInfo] = useState(null);
  const [polling, setPolling] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (open) {
      setClientId(msStatus?.clientId || '');
      setTenant(msStatus?.tenant || 'consumers');
      setFeedback(null);
    } else {
      setPolling(false);
      setDeviceInfo(null);
    }
  }, [open, msStatus]);

  // Auto-poll Microsoft OAuth device code status every 3.5s
  useEffect(() => {
    if (!open || !polling || !deviceInfo) return;
    const timer = setInterval(async () => {
      try {
        const res = await onPollDeviceCode();
        if (res.status === 'connected') {
          setPolling(false);
          setDeviceInfo(null);
          setFeedback({
            ok: true,
            text: `已成功连接 Microsoft To Do！同步了 ${res.syncSummary?.syncedLists ?? 0} 个清单、${res.syncSummary?.pulledTasks ?? 0} 条任务。`,
          });
        } else if (res.status === 'expired' || res.status === 'error') {
          setPolling(false);
          setDeviceInfo(null);
          setFeedback({ ok: false, text: res.error || '微软授权未完成，请重试' });
        }
      } catch (err) {
        setPolling(false);
        setFeedback({ ok: false, text: err?.message || '轮询授权失败' });
      }
    }, 3500);
    return () => clearInterval(timer);
  }, [open, polling, deviceInfo, onPollDeviceCode]);

  if (!open) return null;

  const handleStartOAuth = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const info = await onStartDeviceCode({ clientId: clientId.trim(), tenant });
      setDeviceInfo(info);
      setPolling(true);
    } catch (err) {
      setFeedback({ ok: false, text: err?.message || '启动微软登录失败' });
    } finally {
      setBusy(false);
    }
  };

  const handleTokenSubmit = async (e) => {
    e.preventDefault();
    if (!manualToken.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await onConnectToken(manualToken.trim());
      setManualToken('');
      setFeedback({
        ok: true,
        text: `已连接 Microsoft To Do！同步 ${res.syncSummary?.syncedLists ?? 0} 个清单，${res.syncSummary?.pulledTasks ?? 0} 条任务。`,
      });
    } catch (err) {
      setFeedback({ ok: false, text: err?.message || 'Token 验证失败，请确认已勾选 Tasks.ReadWrite 权限' });
    } finally {
      setBusy(false);
    }
  };

  const handleCopyCode = async () => {
    if (!deviceInfo?.userCode) return;
    try {
      await navigator.clipboard.writeText(deviceInfo.userCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/25 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative z-10 w-full max-w-[580px] max-h-[90dvh] bg-white rounded-2xl border border-black/[0.08] shadow-2xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-[16px] font-semibold text-[#111214] tracking-[-0.015em]">
              连接 Microsoft To Do（双向同步）
            </h2>
            <p className="text-[12px] text-[#8E95A2] mt-0.5">
              使用微软官方 Microsoft Graph API，与 Windows / 手机版 Microsoft To Do 实时互通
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

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {feedback && (
            <div
              className={`rounded-xl px-4 py-3 text-[12.5px] flex items-start gap-2.5 border ${
                feedback.ok
                  ? 'bg-emerald-50/80 text-emerald-900 border-emerald-200/80'
                  : 'bg-rose-50/80 text-rose-900 border-rose-200/80'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle size={17} weight="fill" className="text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <WarningCircle size={17} weight="fill" className="text-rose-600 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{feedback.text}</span>
            </div>
          )}

          {msStatus?.connected ? (
            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-emerald-100 text-emerald-800">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                    Microsoft To Do 已连接
                  </div>
                  <div className="text-[15px] font-semibold text-[#111214] mt-2">
                    {msStatus.accountName || 'Microsoft 账号'}
                  </div>
                  {msStatus.accountEmail && (
                    <div className="text-[12.5px] text-[#5A606B]">{msStatus.accountEmail}</div>
                  )}
                  <div className="text-[11.5px] text-[#6B7280] mt-1">
                    上次同步：{formatRelativeTime(msStatus.lastSyncAt)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setFeedback(null);
                    try {
                      const res = await onSyncNow();
                      setFeedback({
                        ok: true,
                        text: `同步完成：拉取 ${res.summary?.pulledTasks ?? 0} 条，推送 ${res.summary?.pushedTasks ?? 0} 条任务`,
                      });
                    } catch (err) {
                      setFeedback({ ok: false, text: err?.message || '同步失败' });
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="h-9 px-4 rounded-full bg-[#111214] text-white text-[12.5px] font-medium hover:bg-[#23252A] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ArrowsClockwise size={14} className={busy ? 'animate-spin' : ''} />
                  <span>立即双向同步</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await onDisconnect();
                    setFeedback({ ok: true, text: '已断开 Microsoft To Do 连接（本地计划已保留）' });
                  }}
                  className="h-9 px-4 rounded-full bg-white border border-black/[0.1] hover:bg-rose-50 hover:text-rose-700 text-[12.5px] font-medium text-[#4B505A] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <SignOut size={14} />
                  <span>断开连接</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Auth mode switcher */}
              <div className="flex items-center gap-1.5 p-1 rounded-full bg-[#F3F4F6] w-fit">
                <button
                  type="button"
                  onClick={() => setMode('oauth')}
                  className={`h-8 px-3.5 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    mode === 'oauth' ? 'bg-white text-[#111214] shadow-xs' : 'text-[#5A606B]'
                  }`}
                >
                  <ShieldCheck size={14} />
                  <span>官方 OAuth 长期登录（推荐）</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('token')}
                  className={`h-8 px-3.5 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    mode === 'token' ? 'bg-white text-[#111214] shadow-xs' : 'text-[#5A606B]'
                  }`}
                >
                  <Key size={14} />
                  <span>Graph Token 快速体验</span>
                </button>
              </div>

              {mode === 'oauth' ? (
                <div className="space-y-4">
                  <form onSubmit={handleStartOAuth} className="space-y-3">
                    <div className="space-y-1">
                      <label className="block text-[12px] font-medium text-[#4B505A]">
                        Azure 应用程序（客户端）ID (Client ID)
                      </label>
                      <input
                        type="text"
                        value={clientId}
                        onChange={(e) => setClientId(e.target.value)}
                        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                        className="w-full h-10 px-3 rounded-xl bg-[#FAFAFA] border border-black/[0.09] text-[13px] font-mono text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[12px] font-medium text-[#4B505A]">
                        微软账号类型
                      </label>
                      <select
                        value={tenant}
                        onChange={(e) => setTenant(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl bg-[#FAFAFA] border border-black/[0.09] text-[13px] text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB]"
                      >
                        <option value="consumers">个人微软账号（Outlook / Live / Hotmail）</option>
                        <option value="common">个人或公司/学校账号（通用）</option>
                      </select>
                    </div>

                    <button
                      type="submit"
                      disabled={busy || !clientId.trim()}
                      className="h-10 px-5 rounded-full bg-[#111214] hover:bg-[#23252A] text-white text-[13px] font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {busy && <CircleNotch size={14} className="animate-spin" />}
                      <span>获取微软登录设备码</span>
                    </button>
                  </form>

                  {/* Active Device Code Card */}
                  {deviceInfo && (
                    <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 space-y-3">
                      <div className="text-[13px] font-semibold text-[#111214]">
                        请在微软官方登录页输入以下验证码：
                      </div>
                      <div className="flex items-center gap-2">
                        <code className="px-4 py-2 rounded-xl bg-white border border-blue-200 text-[20px] font-bold tracking-[0.14em] text-[#2563EB] font-mono">
                          {deviceInfo.userCode}
                        </code>
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="h-10 px-3.5 rounded-xl bg-white border border-black/[0.08] hover:bg-[#F3F4F6] text-[12.5px] font-medium text-[#111214] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedCode ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                          <span>{copiedCode ? '已复制' : '复制'}</span>
                        </button>
                        <a
                          href={deviceInfo.verificationUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-10 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5"
                        >
                          <span>打开微软登录页</span>
                          <ArrowUpRight size={14} weight="bold" />
                        </a>
                      </div>
                      <div className="text-[12px] text-[#4B505A] flex items-center gap-1.5">
                        <CircleNotch size={13} className="animate-spin text-[#2563EB]" />
                        <span>等待你在浏览器中完成授权，完成后会自动同步…</span>
                      </div>
                    </div>
                  )}

                  {/* Concise 1-minute Azure setup instructions */}
                  <div className="rounded-xl bg-[#FAFAFA] border border-black/[0.06] p-4 space-y-1.5 text-[12px] text-[#5A606B] leading-relaxed">
                    <div className="font-semibold text-[#111214]">
                      如何免费获取个人 Client ID（约 1 分钟，长期自动刷新免登）？
                    </div>
                    <ol className="list-decimal list-inside space-y-1">
                      <li>
                        打开{' '}
                        <a
                          href="https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#2563EB] underline"
                        >
                          Azure 应用注册
                        </a>{' '}
                        → 点击「新注册」，名称填 <code className="px-1 rounded bg-black/[0.05]">Curio</code>，账户类型选「仅个人 Microsoft 账户」或「所有组织目录和个人账户」。
                      </li>
                      <li>进入刚创建的应用 → 左侧「身份验证」→ 开启「允许公共客户端流」并保存。</li>
                      <li>回到「概述」复制「应用程序(客户端) ID」粘贴到上方即可。</li>
                    </ol>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleTokenSubmit} className="space-y-3">
                  <div className="space-y-1">
                    <label className="block text-[12px] font-medium text-[#4B505A]">
                      Microsoft Graph Access Token
                    </label>
                    <textarea
                      rows={3}
                      value={manualToken}
                      onChange={(e) => setManualToken(e.target.value)}
                      placeholder="粘贴从 Microsoft Graph Explorer 复制的 Access Token…"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#FAFAFA] border border-black/[0.09] text-[12px] font-mono text-[#111214] focus:outline-none focus:bg-white focus:border-[#2563EB] resize-none"
                    />
                  </div>
                  <p className="text-[11.5px] text-[#6B7280] leading-relaxed">
                    打开{' '}
                    <a
                      href="https://developer.microsoft.com/graph/graph-explorer"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#2563EB] underline"
                    >
                      Microsoft Graph Explorer
                    </a>{' '}
                    登录你的微软账号 → 在「Modify permissions」同意 <code className="px-1 rounded bg-black/[0.05]">Tasks.ReadWrite</code> → 复制「Access token」粘贴到上方即可立刻同步（约 1 小时有效，长期使用推荐左侧 OAuth 登录）。
                  </p>
                  <button
                    type="submit"
                    disabled={busy || !manualToken.trim()}
                    className="h-10 px-5 rounded-full bg-[#111214] hover:bg-[#23252A] text-white text-[13px] font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {busy && <CircleNotch size={14} className="animate-spin" />}
                    <span>验证并立即同步</span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-black/[0.06] bg-white flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-5 rounded-full bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[12.5px] font-medium text-[#111214] cursor-pointer"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
