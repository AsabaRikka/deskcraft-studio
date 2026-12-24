import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  FolderSimplePlus,
  DownloadSimple,
  FileText,
  Image,
  Desktop,
  PlugsConnected,
  HardDrives,
  FolderSimple,
  ArrowLeft,
  Trash,
  Plus,
  CheckCircle,
} from '@phosphor-icons/react';
import type { RemoteHostEntry } from '../../types';
import { WORKSPACE_ACCENTS } from '../../utils/format';
import { api } from '../../api/client';

interface Props {
  knownPaths: { desktop: string; downloads: string; documents: string; pictures: string };
  remoteHosts: RemoteHostEntry[];
  onClose: () => void;
  onAdded: (workspaceId: string) => void;
  onRemotesChanged: () => void;
  onNotify: (title: string, description?: string, tone?: 'info' | 'success' | 'error') => void;
}

export function AddFolderModal({
  knownPaths,
  remoteHosts,
  onClose,
  onAdded,
  onRemotesChanged,
  onNotify,
}: Props) {
  const [tab, setTab] = useState<'local' | 'remote'>('local');

  // Local folder form: Modern Native Windows Explorer Folder Picker + optional inline browser
  const [folderPath, setFolderPath] = useState('');
  const [name, setName] = useState('');
  const [accent, setAccent] = useState('#0D9488');
  const [pickingNative, setPickingNative] = useState(false);
  const [showLocalBrowser, setShowLocalBrowser] = useState(false);
  const [localBrowsePath, setLocalBrowsePath] = useState('');
  const [localBrowseParent, setLocalBrowseParent] = useState('');
  const [localFolders, setLocalFolders] = useState<{ name: string; path: string; isDrive?: boolean }[]>([]);
  const [localBrowsing, setLocalBrowsing] = useState(false);
  const [localBrowseErr, setLocalBrowseErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const notifyRef = useRef(onNotify);
  notifyRef.current = onNotify;

  // Remote host management & browser
  const [selectedRemoteId, setSelectedRemoteId] = useState<string>(remoteHosts[0]?.id || '');
  const [showNewRemoteForm, setShowNewRemoteForm] = useState(remoteHosts.length === 0);
  const [connPaste, setConnPaste] = useState('');
  const [rName, setRName] = useState('');
  const [rHost, setRHost] = useState('');
  const [rPort, setRPort] = useState('3848');
  const [rToken, setRToken] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [deployTarget, setDeployTarget] = useState('');
  const [deploying, setDeploying] = useState(false);
  const [deployResult, setDeployResult] = useState<{
    mode: string;
    message: string;
    oneLineCmd?: string;
    batPath?: string;
  } | null>(null);

  const [browsePath, setBrowsePath] = useState('');
  const [browseParent, setBrowseParent] = useState('');
  const [browsePresets, setBrowsePresets] = useState<{ name: string; path: string }[]>([]);
  const [browseFolders, setBrowseFolders] = useState<{ name: string; path: string; isDrive?: boolean }[]>([]);
  const [browsing, setBrowsing] = useState(false);
  const [browseError, setBrowseError] = useState<string | null>(null);
  const [remoteDisplayName, setRemoteDisplayName] = useState('');

  const presets = [
    { label: '下载目录', path: knownPaths.downloads, accent: '#0D9488', icon: DownloadSimple },
    { label: '我的文档', path: knownPaths.documents, accent: '#2563EB', icon: FileText },
    { label: '图片素材', path: knownPaths.pictures, accent: '#E11D48', icon: Image },
  ].filter((p) => Boolean(p.path));

  useEffect(() => {
    if (!showLocalBrowser) return;
    let active = true;
    setLocalBrowsing(true);
    setLocalBrowseErr(null);
    api
      .browseLocal(localBrowsePath)
      .then((res) => {
        if (!active) return;
        setLocalBrowseParent(res.parentPath || '');
        setLocalFolders(res.folders || []);
      })
      .catch((err) => {
        if (!active) return;
        setLocalBrowseErr((err as Error).message);
      })
      .finally(() => {
        if (active) setLocalBrowsing(false);
      });
    return () => {
      active = false;
    };
  }, [showLocalBrowser, localBrowsePath]);

  useEffect(() => {
    if (tab !== 'remote' || !selectedRemoteId || showNewRemoteForm) return;
    let active = true;
    setBrowsing(true);
    setBrowseError(null);
    api
      .browseRemote(selectedRemoteId, browsePath)
      .then((res) => {
        if (!active) return;
        setBrowseParent(res.parentPath || '');
        setBrowsePresets(res.presets || []);
        setBrowseFolders(res.folders || []);
      })
      .catch((err) => {
        if (!active) return;
        setBrowseError((err as Error).message);
      })
      .finally(() => {
        if (active) setBrowsing(false);
      });
    return () => {
      active = false;
    };
  }, [tab, selectedRemoteId, browsePath, showNewRemoteForm]);

  function handlePasteConnString(raw: string) {
    setConnPaste(raw);
    const trimmed = raw.trim();
    // Format: nodeName@host:port|token  OR  host:port|token
    const pipeIdx = trimmed.indexOf('|');
    if (pipeIdx === -1) return;
    const left = trimmed.slice(0, pipeIdx).trim();
    const tok = trimmed.slice(pipeIdx + 1).trim();
    if (tok) setRToken(tok);

    let hostPort = left;
    const atIdx = left.indexOf('@');
    if (atIdx !== -1) {
      setRName(left.slice(0, atIdx).trim());
      hostPort = left.slice(atIdx + 1).trim();
    }
    const colonIdx = hostPort.lastIndexOf(':');
    if (colonIdx !== -1) {
      setRHost(hostPort.slice(0, colonIdx).trim());
      setRPort(hostPort.slice(colonIdx + 1).trim() || '3848');
    } else {
      setRHost(hostPort);
    }
  }

  async function handleOneClickDeploy(targetAddr?: string) {
    const target = (targetAddr ?? deployTarget).trim();
    if (!target) {
      onNotify('请先输入目标电脑的 Tailscale 地址', '例如 harness 或 100.x.y.z', 'error');
      return;
    }
    setDeploying(true);
    setDeployResult(null);
    try {
      const res = await api.deployRemoteTarget({ target });
      setDeployResult(res);
      if (res.mode === 'bootstrap-needed' && res.oneLineCmd) {
        navigator.clipboard?.writeText(res.oneLineCmd).catch(() => {});
        onNotify('首次部署命令已复制', '在对方电脑运行一次即自动装入 Documents 并回连，后续更新一键直推', 'info');
      } else {
        onRemotesChanged();
        onNotify('远程节点已自动部署并建立连接', res.message, 'success');
      }
    } catch (err) {
      onNotify('远程一键部署失败', (err as Error).message, 'error');
    } finally {
      setDeploying(false);
    }
  }

  async function handleSaveRemoteHost(e: React.FormEvent) {
    e.preventDefault();
    if (!rHost.trim() || !rToken.trim()) return;
    setConnecting(true);
    try {
      const res = await api.addRemote({
        name: rName.trim() || undefined,
        host: rHost.trim(),
        port: Number(rPort || 3848),
        token: rToken.trim(),
      });
      onNotify('远程电脑已连通', `${res.remote.name} (${res.remote.host}:${res.remote.port})`, 'success');
      onRemotesChanged();
      setSelectedRemoteId(res.remote.id);
      setBrowsePath('');
      setShowNewRemoteForm(false);
      setConnPaste('');
      setRName('');
      setRHost('');
      setRToken('');
    } catch (err) {
      onNotify('连接远程电脑失败', (err as Error).message, 'error');
    } finally {
      setConnecting(false);
    }
  }

  async function handleDeleteRemote(id: string) {
    try {
      await api.removeRemote(id);
      onRemotesChanged();
      const rest = remoteHosts.filter((r) => r.id !== id);
      if (selectedRemoteId === id) {
        setSelectedRemoteId(rest[0]?.id || '');
        setBrowsePath('');
        if (rest.length === 0) setShowNewRemoteForm(true);
      }
      onNotify('已移除远程节点', undefined, 'info');
    } catch (err) {
      onNotify('移除失败', (err as Error).message, 'error');
    }
  }

  async function handleMountRemoteFolder(targetPath: string, suggestedName?: string) {
    if (!selectedRemoteId || !targetPath) return;
    setSaving(true);
    try {
      const res = await api.addWorkspace({
        folderPath: targetPath,
        name: (remoteDisplayName || suggestedName || targetPath.split(/[\\/]/).filter(Boolean).pop() || targetPath).trim(),
        accent,
        remoteHostId: selectedRemoteId,
      });
      onNotify(
        res.existed ? '该远程文件夹已在侧栏中' : '已挂载远程文件夹',
        `${res.workspace.remoteHostName || ''} · ${res.workspace.path}`,
        'success'
      );
      onAdded(res.workspace.id);
    } catch (err) {
      onNotify('挂载失败', (err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleOpenNativePicker() {
    setPickingNative(true);
    try {
      const res = await api.pickFolder();
      if (res.path) {
        setFolderPath(res.path);
        const seg = res.path.split(/[\\/]/).filter(Boolean).pop() || '';
        if (!name.trim()) setName(seg);
        setShowLocalBrowser(false);
      }
    } catch (err) {
      notifyRef.current('打开系统文件浏览器失败', (err as Error).message, 'error');
    } finally {
      setPickingNative(false);
    }
  }

  function handleToggleLocalBrowser() {
    setShowLocalBrowser((prev) => {
      const next = !prev;
      if (next && folderPath.trim()) {
        setLocalBrowsePath(folderPath.trim());
      } else if (next) {
        setLocalBrowsePath('');
      }
      return next;
    });
  }

  function handleSelectLocalFolder(selectedPath: string, suggestedName?: string) {
    setFolderPath(selectedPath);
    const seg = suggestedName || selectedPath.split(/[\\/]/).filter(Boolean).pop() || selectedPath;
    if (!name.trim()) setName(seg);
    setShowLocalBrowser(false);
  }

  async function handleSubmitLocal(e: React.FormEvent) {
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

  const activeRemote = remoteHosts.find((r) => r.id === selectedRemoteId) || null;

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
        className="surface-float rounded-2xl w-full max-w-[600px] max-h-[86vh] flex flex-col overflow-hidden"
      >
        {/* Header + Mode Tabs */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-600/12 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <FolderSimplePlus size={18} weight="duotone" />
            </div>
            <h2 className="text-[15.5px] font-bold text-[var(--ink-primary)]">添加文件夹</h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex p-0.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setTab('local')}
                className={`px-3 py-1 rounded-lg text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                  tab === 'local'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <Desktop size={13} />
                <span>本机文件夹</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('remote')}
                className={`px-3 py-1 rounded-lg text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer ${
                  tab === 'remote'
                    ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-2xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <PlugsConnected size={13} className="text-sky-600 dark:text-sky-400" />
                <span>远程电脑 (Tailscale / 局域网)</span>
              </button>
            </div>

            <button
              onClick={onClose}
              className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] p-1 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'local' ? (
            <form onSubmit={handleSubmitLocal} className="space-y-4">
              {presets.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    常用本机目录快捷填入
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
                    disabled={pickingNative}
                    onClick={handleOpenNativePicker}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-[12.5px] font-semibold shrink-0 cursor-pointer hover:opacity-90 disabled:opacity-50 transition-opacity"
                  >
                    {pickingNative ? '请在系统窗口选择...' : '打开系统浏览器'}
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleLocalBrowser}
                    title="在网页弹窗内快速浏览磁盘"
                    className="px-2.5 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] shrink-0 cursor-pointer"
                  >
                    {showLocalBrowser ? '收起' : '内嵌浏览'}
                  </button>
                </div>

                {showLocalBrowser && (
                  <div className="mt-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] overflow-hidden shadow-xs">
                    <div className="px-3 py-2 bg-[var(--bg-surface-muted)] border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {localBrowsePath && (
                          <button
                            type="button"
                            onClick={() => setLocalBrowsePath(localBrowseParent)}
                            className="w-6 h-6 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0"
                          >
                            <ArrowLeft size={13} weight="bold" />
                          </button>
                        )}
                        <span className="text-[11.5px] font-mono text-[var(--ink-primary)] truncate">
                          {localBrowsePath || '本机全部本地磁盘（点击进入）'}
                        </span>
                      </div>
                      {localBrowsePath && (
                        <button
                          type="button"
                          onClick={() => handleSelectLocalFolder(localBrowsePath)}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                        >
                          选定当前目录
                        </button>
                      )}
                    </div>

                    <div className="max-h-[210px] overflow-y-auto divide-y divide-[var(--border-subtle)]">
                      {localBrowsing ? (
                        <div className="py-8 text-center text-[12px] text-[var(--ink-muted)]">
                          正在读取磁盘目录...
                        </div>
                      ) : localBrowseErr ? (
                        <div className="p-5 text-center space-y-2">
                          <div className="text-[12px] text-rose-600 dark:text-rose-400">
                            无权限访问该系统保护目录：{localBrowseErr}
                          </div>
                          <button
                            type="button"
                            onClick={() => setLocalBrowsePath(localBrowseParent)}
                            className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-white/10 text-[12px] font-semibold text-[var(--ink-primary)] cursor-pointer"
                          >
                            返回上一级
                          </button>
                        </div>
                      ) : localFolders.length === 0 ? (
                        <div className="py-8 text-center text-[12px] text-[var(--ink-muted)]">
                          此目录下无子文件夹，可点右上角「选定当前目录」
                        </div>
                      ) : (
                        localFolders.map((f) => (
                          <div
                            key={f.path}
                            onClick={() => setLocalBrowsePath(f.path)}
                            className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer group"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {f.isDrive ? (
                                <HardDrives size={16} weight="duotone" className="text-blue-600 shrink-0" />
                              ) : (
                                <FolderSimple size={16} weight="duotone" className="text-amber-600 shrink-0" />
                              )}
                              <span className="text-[12.5px] font-medium text-[var(--ink-primary)] truncate">
                                {f.name}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectLocalFolder(f.path, f.isDrive ? f.name : f.name);
                              }}
                              className="opacity-0 group-hover:opacity-100 px-2.5 py-0.5 rounded-lg bg-blue-600/10 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white text-[11px] font-semibold transition-all cursor-pointer shrink-0"
                            >
                              选定
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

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
                        accent === c
                          ? 'ring-2 ring-offset-2 ring-offset-[var(--bg-surface)] ring-blue-600 scale-110'
                          : 'opacity-80 hover:opacity-100'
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
          ) : (
            /* Remote Tailscale / LAN Host Tab */
            <div className="space-y-4">
              {/* Saved Remote Hosts Bar */}
              <div className="flex flex-wrap items-center gap-2">
                {remoteHosts.map((r) => {
                  const active = !showNewRemoteForm && selectedRemoteId === r.id;
                  return (
                    <div
                      key={r.id}
                      onClick={() => {
                        setSelectedRemoteId(r.id);
                        setBrowsePath('');
                        setShowNewRemoteForm(false);
                      }}
                      className={`group flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-xl border text-[12.5px] font-semibold cursor-pointer transition-all ${
                        active
                          ? 'bg-sky-600/12 border-sky-500/45 text-sky-700 dark:text-sky-300'
                          : 'bg-[var(--bg-surface-muted)] border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <PlugsConnected size={14} weight="duotone" />
                      <span>{r.name}</span>
                      <span className="font-mono text-[10.5px] opacity-70">{r.host}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteRemote(r.id);
                        }}
                        title="删除该远程节点"
                        className="opacity-50 hover:opacity-100 hover:text-rose-600 p-0.5 cursor-pointer"
                      >
                        <Trash size={12} />
                      </button>
                    </div>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setShowNewRemoteForm(true)}
                  className={`px-3 py-1.5 rounded-xl border border-dashed text-[12px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                    showNewRemoteForm
                      ? 'border-blue-500 text-blue-600 bg-blue-500/[0.06]'
                      : 'border-[var(--border-strong)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Plus size={13} weight="bold" />
                  <span>连接新电脑</span>
                </button>
              </div>

              {showNewRemoteForm ? (
                <div className="space-y-4">
                  {/* One-Click Tailscale Deploy / Push Update Box */}
                  <div className="p-3.5 rounded-xl bg-blue-500/[0.06] border border-blue-500/25 space-y-2.5">
                    <div className="text-[12.5px] font-bold text-[var(--ink-primary)]">
                      填入目标电脑 Tailscale 地址 · 一键安装到 Documents 并配对（后续更新秒推）
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={deployTarget}
                        onChange={(e) => setDeployTarget(e.target.value)}
                        placeholder="例如 harness 或 100.x.y.z（SSH 可写 用户名@地址）"
                        className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[12px] font-mono text-[var(--ink-primary)] outline-none focus:border-blue-500"
                      />
                      <button
                        type="button"
                        disabled={deploying || !deployTarget.trim()}
                        onClick={() => handleOneClickDeploy()}
                        className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[12px] font-semibold shrink-0 cursor-pointer"
                      >
                        {deploying ? '部署中...' : '一键部署 / 更新'}
                      </button>
                    </div>
                    {deployResult && (
                      <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] space-y-1.5 text-[11.5px]">
                        <div className="text-[var(--ink-primary)] font-medium">{deployResult.message}</div>
                        {deployResult.oneLineCmd && (
                          <div className="flex items-center gap-2">
                            <code className="flex-1 px-2 py-1 rounded bg-slate-900 text-slate-100 font-mono text-[10.5px] truncate">
                              {deployResult.oneLineCmd}
                            </code>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(deployResult.oneLineCmd || '').catch(() => {});
                                onNotify('已复制一行安装命令', '粘贴到目标电脑 PowerShell 运行即可', 'success');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                            >
                              复制命令
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <form onSubmit={handleSaveRemoteHost} className="space-y-3.5">
                  <div className="text-[11.5px] font-semibold text-[var(--ink-muted)]">
                    或者手动粘贴已运行节点的连接串：
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[12px] font-semibold text-[var(--ink-primary)]">
                      一键粘贴连接串（自动识别设备名 / IP / 端口 / 密钥）
                    </label>
                    <input
                      type="text"
                      value={connPaste}
                      onChange={(e) => handlePasteConnString(e.target.value)}
                      placeholder="例如 harness@100.x.x.x:3848|你的访问密钥Token"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-blue-500/40 text-[12px] font-mono text-[var(--ink-primary)] outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="space-y-1">
                      <label className="block text-[11.5px] font-semibold text-[var(--ink-muted)]">设备名</label>
                      <input
                        type="text"
                        value={rName}
                        onChange={(e) => setRName(e.target.value)}
                        placeholder="harness"
                        className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[12.5px] text-[var(--ink-primary)] outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11.5px] font-semibold text-[var(--ink-muted)]">Tailscale IP / 主机名</label>
                      <input
                        type="text"
                        value={rHost}
                        onChange={(e) => setRHost(e.target.value)}
                        placeholder="100.x.x.x 或 harness"
                        className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[12.5px] font-mono text-[var(--ink-primary)] outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11.5px] font-semibold text-[var(--ink-muted)]">端口</label>
                      <input
                        type="number"
                        value={rPort}
                        onChange={(e) => setRPort(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[12.5px] font-mono text-[var(--ink-primary)] outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11.5px] font-semibold text-[var(--ink-muted)]">访问密钥 Token</label>
                    <input
                      type="text"
                      value={rToken}
                      onChange={(e) => setRToken(e.target.value)}
                      placeholder="从目标电脑远程节点面板复制"
                      className="w-full px-3 py-1.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-strong)] text-[12px] font-mono text-[var(--ink-primary)] outline-none"
                    />
                  </div>

                  <div className="pt-1 flex justify-end gap-2">
                    {remoteHosts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowNewRemoteForm(false)}
                        className="px-3.5 py-2 rounded-xl border border-[var(--border-strong)] text-[12.5px] font-semibold text-[var(--ink-secondary)] cursor-pointer"
                      >
                        返回已连主机
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={!rHost.trim() || !rToken.trim() || connecting}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle size={15} weight="bold" />
                      <span>{connecting ? '正在测试连接...' : '测试连接并浏览目录'}</span>
                    </button>
                  </div>
                </form>
                </div>
              ) : activeRemote ? (
                /* Interactive Remote Directory Picker */
                <div className="space-y-3">
                  {/* Remote Quick Presets (Desktop / Downloads / Documents) */}
                  {!browsePath && browsePresets.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                        {activeRemote.name} 常用目录（一键挂载）
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {browsePresets.map((p) => (
                          <button
                            key={p.path}
                            type="button"
                            disabled={saving}
                            onClick={() => handleMountRemoteFolder(p.path, p.name)}
                            className="px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] hover:border-blue-500/45 hover:bg-blue-500/[0.05] text-left flex items-center justify-between gap-2 cursor-pointer transition-all"
                          >
                            <span className="text-[12.5px] font-semibold text-[var(--ink-primary)] truncate">
                              {p.name}
                            </span>
                            <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                              + 挂载
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Remote Path Bar */}
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)]">
                    <div className="flex items-center gap-2 min-w-0">
                      {browsePath && (
                        <button
                          type="button"
                          onClick={() => setBrowsePath(browseParent)}
                          className="w-6 h-6 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0"
                        >
                          <ArrowLeft size={13} weight="bold" />
                        </button>
                      )}
                      <span className="text-[12px] font-mono text-[var(--ink-primary)] truncate">
                        {browsePath || `${activeRemote.name} · 全部本地盘符`}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={deploying}
                        onClick={async () => {
                          setDeploying(true);
                          try {
                            const r = await api.mountRemoteSmb(activeRemote.id);
                            onNotify('SMB 极速整盘挂载成功', r.message, 'success');
                          } catch (err) {
                            onNotify('SMB 挂载提示', (err as Error).message, 'error');
                          } finally {
                            setDeploying(false);
                          }
                        }}
                        title={`通过 SMB 3.1.1 把 ${activeRemote.name} 的全部硬盘直接挂到本机资源管理器（真实容量 + 免代理高速直传）`}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        {deploying ? '挂载中...' : 'SMB 极速挂盘'}
                      </button>
                      <button
                        type="button"
                        disabled={deploying}
                        onClick={() => handleOneClickDeploy(`${activeRemote.host}:${activeRemote.port}`)}
                        title={`将本机最新的托盘节点代码推送更新到 ${activeRemote.name}`}
                        className="px-2.5 py-1 rounded-lg border border-blue-500/35 bg-blue-500/[0.08] hover:bg-blue-600 hover:text-white text-blue-700 dark:text-blue-300 text-[11px] font-semibold shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        推送最新节点
                      </button>
                      <a
                        href={`/api/remotes/${encodeURIComponent(activeRemote.id)}/mount-script?drive=Y`}
                        title={`备用：下载 WebDAV Y盘脚本`}
                        className="px-2 py-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] text-[11px] font-medium shrink-0 hover:text-[var(--ink-primary)] transition-colors"
                      >
                        WebDAV
                      </a>
                      {browsePath && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleMountRemoteFolder(browsePath)}
                          className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11.5px] font-semibold shrink-0 cursor-pointer"
                        >
                          {saving ? '挂载中...' : '挂载当前目录'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Folder List */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] max-h-[240px] overflow-y-auto divide-y divide-[var(--border-subtle)]">
                    {browsing ? (
                      <div className="py-10 text-center text-[12.5px] text-[var(--ink-muted)]">
                        正在读取 {activeRemote.name} 的目录列表...
                      </div>
                    ) : browseError ? (
                      <div className="p-6 text-center text-[12.5px] text-rose-600 dark:text-rose-400">
                        {browseError}
                      </div>
                    ) : browseFolders.length === 0 ? (
                      <div className="py-10 text-center text-[12.5px] text-[var(--ink-muted)]">
                        此目录下没有子文件夹，可点击右上角「挂载当前目录」直接添加
                      </div>
                    ) : (
                      browseFolders.map((f) => (
                        <div
                          key={f.path}
                          onClick={() => setBrowsePath(f.path)}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {f.isDrive ? (
                              <HardDrives size={17} weight="duotone" className="text-blue-600 shrink-0" />
                            ) : (
                              <FolderSimple size={17} weight="duotone" className="text-amber-600 shrink-0" />
                            )}
                            <span className="text-[13px] font-medium text-[var(--ink-primary)] truncate">
                              {f.name}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMountRemoteFolder(f.path, f.name);
                            }}
                            className="opacity-0 group-hover:opacity-100 px-2.5 py-1 rounded-lg bg-blue-600/10 hover:bg-blue-600 text-blue-700 dark:text-blue-300 hover:text-white text-[11px] font-semibold transition-all cursor-pointer shrink-0"
                          >
                            直接挂载
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Optional Custom Name & Color */}
                  <div className="flex items-center gap-3 pt-1">
                    <input
                      type="text"
                      value={remoteDisplayName}
                      onChange={(e) => setRemoteDisplayName(e.target.value)}
                      placeholder="可选：自定义侧栏显示名称"
                      className="flex-1 px-3 py-1.5 rounded-xl bg-[var(--bg-surface-muted)] border border-[var(--border-subtle)] text-[12.5px] text-[var(--ink-primary)] outline-none"
                    />
                    <div className="flex items-center gap-1.5">
                      {WORKSPACE_ACCENTS.slice(0, 6).map((c) => (
                        <button
                          type="button"
                          key={c}
                          onClick={() => setAccent(c)}
                          style={{ backgroundColor: c }}
                          className={`w-5 h-5 rounded-full cursor-pointer ${
                            accent === c ? 'ring-2 ring-offset-1 ring-blue-600' : 'opacity-75'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
