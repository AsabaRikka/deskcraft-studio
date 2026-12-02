import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadState, saveState, makeId } from '../../store.mjs';
import { CATEGORY_MAP, SMART_TOPICS, isPathAllowed, runPowerShell } from './taxonomy.mjs';
import { scanWorkspace, clearScanCache } from './scanner.mjs';
import { resolveCollisionFreeDest } from './operations.mjs';

export async function pickNativeFolder(title = '选择要可视化整理的文件夹') {
  const safeTitle = title.replace(/"/g, '').replace(/'/g, "''");
  const out = await runPowerShell(`
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class ModernFolderPicker {
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [ComImport]
    [Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")]
    private class FileOpenDialogRCW {}

    [ComImport]
    [Guid("42f85136-db7e-439c-85f1-e4075d135fc8")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IFileOpenDialog {
        [PreserveSig] int Show(IntPtr parent);
        void SetFileTypes();
        void SetFileTypeIndex(uint iFileType);
        void GetFileTypeIndex(out uint piFileType);
        void Advise();
        void Unadvise();
        void SetOptions(uint fos);
        void GetOptions(out uint pfos);
        void SetDefaultFolder(IShellItem psi);
        void SetFolder(IShellItem psi);
        void GetFolder(out IShellItem ppsi);
        void GetCurrentSelection(out IShellItem ppsi);
        void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);
        void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);
        void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);
        void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);
        void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);
        void GetResult(out IShellItem ppsi);
    }

    [ComImport]
    [Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellItem {
        void BindToHandler();
        void GetParent();
        void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);
    }

    public static string Pick(string title) {
        var dialog = (IFileOpenDialog)new FileOpenDialogRCW();
        uint options;
        dialog.GetOptions(out options);
        dialog.SetOptions(options | 0x20 | 0x40 | 0x800);
        if (!string.IsNullOrEmpty(title)) dialog.SetTitle(title);
        IntPtr hwnd = GetForegroundWindow();
        int hr = dialog.Show(hwnd);
        if (hr != 0) return "";
        IShellItem item;
        dialog.GetResult(out item);
        string path;
        item.GetDisplayName(0x80058000, out path);
        return path ?? "";
    }
}
"@
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    Write-Output ([ModernFolderPicker]::Pick('${safeTitle}'))
  `);
  return out || null;
}

export async function pickNativeExecutable() {
  const out = await runPowerShell(`
    Add-Type -AssemblyName System.Windows.Forms
    $owner = New-Object System.Windows.Forms.Form
    $owner.TopMost = $true
    $dialog = New-Object System.Windows.Forms.OpenFileDialog
    $dialog.Title = '选择本地软件可执行文件或快捷方式'
    $dialog.Filter = '应用程序 (*.exe;*.lnk;*.bat;*.cmd)|*.exe;*.lnk;*.bat;*.cmd|所有文件 (*.*)|*.*'
    $result = $dialog.ShowDialog($owner)
    $owner.Dispose()
    if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
      Write-Output $dialog.FileName
    }
  `);
  return out || null;
}

export async function previewOrganizePlan(workspaceId, rootDir, strategy = 'by-semantic', subPath = '') {
  const scan = await scanWorkspace(workspaceId, rootDir, subPath);
  const dirPath = scan.path;
  const state = await loadState();
  const customShelfList = state.customShelves[scan.shelfScopeKey]?.shelves || [];
  const customShelfMap = Object.fromEntries(customShelfList.map((s) => [s.id, s.name]));

  const groupMap = new Map();
  const candidates =
    strategy === 'by-semantic' || strategy === 'sync-shelves'
      ? scan.items.filter((i) => !Object.values(SMART_TOPICS).some((t) => t.folderName === i.name))
      : scan.items.filter((i) => !i.isDirectory);

  for (const item of candidates) {
    let targetFolder = null;
    let groupReason = '';

    if (strategy === 'by-semantic') {
      if (item.category === 'shortcuts') continue;
      const meta = SMART_TOPICS[item.smartTopic] || SMART_TOPICS.general;
      if (item.isDirectory && item.name === meta.folderName) continue;
      targetFolder = meta.folderName;
      groupReason = `智能主题 · ${meta.label}`;
    } else if (strategy === 'by-type') {
      if (item.category === 'shortcuts') continue;
      const cfg = CATEGORY_MAP[item.category];
      targetFolder = cfg ? cfg.folderName : '07_其他文件';
      groupReason = cfg ? cfg.label : '其他文件';
    } else if (strategy === 'by-type-all') {
      const cfg = CATEGORY_MAP[item.category];
      targetFolder = cfg ? cfg.folderName : '07_其他文件';
      groupReason = cfg ? cfg.label : '其他文件';
    } else if (strategy === 'by-month') {
      const d = new Date(item.mtimeMs);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      targetFolder = `按月归档_${ym}`;
      groupReason = `${d.getFullYear()}年${d.getMonth() + 1}月修改`;
    } else if (strategy === 'clean-clutter') {
      if (item.category === 'archives' || item.isStale) {
        targetFolder = item.category === 'archives' ? '待清理_安装包与压缩包' : '待清理_30天未改动';
        groupReason = item.category === 'archives' ? '安装包 / 压缩包' : '超过 30 天未访问';
      } else {
        continue;
      }
    } else if (strategy === 'sync-shelves') {
      const customName = customShelfMap[item.shelfId];
      if (customName) {
        if (item.isDirectory && item.name === customName) continue;
        targetFolder = customName;
        groupReason = `收纳盒 · ${customName}`;
      } else if (SMART_TOPICS[item.shelfId]) {
        targetFolder = SMART_TOPICS[item.shelfId].folderName;
        groupReason = SMART_TOPICS[item.shelfId].label;
      } else {
        continue;
      }
    }

    if (!targetFolder) continue;
    const destDir = path.join(dirPath, targetFolder);
    const destPath = path.join(destDir, item.name);
    if (path.resolve(item.path).toLowerCase() === path.resolve(destDir).toLowerCase()) continue;

    if (!groupMap.has(targetFolder)) {
      groupMap.set(targetFolder, { targetFolder, destDir, reason: groupReason, files: [] });
    }
    groupMap.get(targetFolder).files.push({
      name: item.name,
      from: item.path,
      to: destPath,
      size: item.size,
      ext: item.ext,
      category: item.category,
      isDirectory: item.isDirectory,
    });
  }

  const groups = Array.from(groupMap.values()).sort((a, b) => b.files.length - a.files.length);
  const totalMoves = groups.reduce((acc, g) => acc + g.files.length, 0);
  const totalBytes = groups.reduce((acc, g) => acc + g.files.reduce((s, f) => s + f.size, 0), 0);

  return { strategy, workspacePath: dirPath, totalMoves, totalBytes, groups };
}

export async function executeOrganizePlan(dirPath, moves, label = '智能整理') {
  const allowed = await isPathAllowed(dirPath);
  if (!allowed) throw new Error('目标目录不在允许管理的工作区中');

  const completedMoves = [];
  const createdDirs = new Set();
  const errors = [];

  for (const m of moves) {
    try {
      if (!existsSync(m.from)) {
        errors.push({ file: path.basename(m.from), reason: '源文件不存在' });
        continue;
      }
      const destDir = path.dirname(m.to);
      if (!existsSync(destDir)) {
        await fs.mkdir(destDir, { recursive: true });
        createdDirs.add(destDir);
      }
      const safeDest = await resolveCollisionFreeDest(m.to);
      await fs.rename(m.from, safeDest);
      completedMoves.push({ from: m.from, to: safeDest });
    } catch (err) {
      errors.push({ file: path.basename(m.from), reason: err.message });
    }
  }

  let batch = null;
  if (completedMoves.length > 0) {
    const state = await loadState();
    batch = {
      id: makeId('org'),
      workspacePath: path.resolve(dirPath),
      label,
      createdAt: Date.now(),
      count: completedMoves.length,
      createdDirs: Array.from(createdDirs),
      moves: completedMoves,
    };
    state.history.unshift(batch);
    state.history = state.history.slice(0, 30);
    await saveState(state);
  }
  clearScanCache();

  return { batch, movedCount: completedMoves.length, errors };
}

export async function undoOrganizeBatch(batchId) {
  const state = await loadState();
  const idx = state.history.findIndex((h) => h.id === batchId);
  if (idx === -1) throw new Error('未找到对应的整理记录');

  const batch = state.history[idx];
  let restoredCount = 0;
  const errors = [];

  for (let i = batch.moves.length - 1; i >= 0; i -= 1) {
    const m = batch.moves[i];
    try {
      if (!existsSync(m.to)) continue;
      const safeOriginal = await resolveCollisionFreeDest(m.from);
      await fs.mkdir(path.dirname(safeOriginal), { recursive: true });
      await fs.rename(m.to, safeOriginal);
      restoredCount += 1;
    } catch (err) {
      errors.push({ file: path.basename(m.to), reason: err.message });
    }
  }

  for (const dir of batch.createdDirs || []) {
    try {
      const remaining = await fs.readdir(dir);
      if (remaining.length === 0) {
        await fs.rmdir(dir);
      }
    } catch {
      // ignore
    }
  }

  state.history.splice(idx, 1);
  await saveState(state);
  clearScanCache();

  return { restoredCount, errors };
}
