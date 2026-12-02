import fs from 'node:fs/promises';
import { existsSync, createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadState, saveState, makeId } from '../../store.mjs';
import { MIME_BY_EXT, TEXT_PREVIEW_EXTS, isPathAllowed, runPowerShell } from './taxonomy.mjs';
import { clearScanCache } from './scanner.mjs';

export async function resolveCollisionFreeDest(destPath) {
  if (!existsSync(destPath)) return destPath;
  const dir = path.dirname(destPath);
  const ext = path.extname(destPath);
  const base = path.basename(destPath, ext);
  let i = 1;
  while (i < 999) {
    const candidate = path.join(dir, `${base} (${i})${ext}`);
    if (!existsSync(candidate)) return candidate;
    i += 1;
  }
  return path.join(dir, `${base}_${Date.now()}${ext}`);
}

async function resolveCopyDest(destDir, baseName) {
  let candidate = path.join(destDir, baseName);
  if (!existsSync(candidate)) return candidate;
  const ext = path.extname(baseName);
  const stem = ext ? baseName.slice(0, -ext.length) : baseName;
  for (let i = 1; i <= 999; i += 1) {
    const suffix = i === 1 ? ' - 副本' : ` - 副本 (${i})`;
    candidate = path.join(destDir, `${stem}${suffix}${ext}`);
    if (!existsSync(candidate)) return candidate;
  }
  return path.join(destDir, `${stem}_${Date.now()}${ext}`);
}

export async function readTextPreview(targetPath) {
  const allowed = await isPathAllowed(targetPath);
  if (!allowed) throw new Error('无权访问该路径');
  const MAX_BYTES = 2 * 1024 * 1024;
  const st = await fs.stat(targetPath);
  const readSize = Math.min(st.size, MAX_BYTES);
  const fd = await fs.open(targetPath, 'r');
  try {
    const buf = Buffer.alloc(readSize);
    const { bytesRead } = await fd.read(buf, 0, readSize, 0);
    return {
      content: buf.subarray(0, bytesRead).toString('utf8'),
      truncated: st.size > MAX_BYTES,
      size: st.size,
      mtimeMs: st.mtimeMs,
    };
  } finally {
    await fd.close();
  }
}

export async function writeTextFile(targetPath, content) {
  const allowed = await isPathAllowed(targetPath);
  if (!allowed) throw new Error('无权修改该路径下的文件');
  const ext = path.extname(targetPath).toLowerCase();
  if (ext && !TEXT_PREVIEW_EXTS.has(ext)) {
    throw new Error(`暂不支持在线保存 ${ext} 类型文件`);
  }
  await fs.writeFile(targetPath, String(content ?? ''), 'utf8');
  const st = await fs.stat(targetPath);
  return { ok: true, size: st.size, mtimeMs: st.mtimeMs };
}

export async function createNewTextFile(parentDir, fileName, initialContent = '') {
  const allowed = await isPathAllowed(parentDir);
  if (!allowed) throw new Error('无权在此目录创建文件');
  let cleanName = String(fileName || '').replace(/[<>:"/\\|?*]/g, '').trim();
  if (!cleanName) throw new Error('文件名不能为空');
  if (!path.extname(cleanName)) cleanName = `${cleanName}.txt`;
  const fullPath = path.join(parentDir, cleanName);
  if (existsSync(fullPath)) throw new Error('同名文件已存在');
  await fs.writeFile(fullPath, String(initialContent || ''), 'utf8');
  const st = await fs.stat(fullPath);
  const ext = path.extname(cleanName).toLowerCase();
  clearScanCache();
  return { path: fullPath, name: cleanName, ext, size: st.size, mtimeMs: st.mtimeMs };
}

export function streamMediaFile(req, res, targetPath) {
  const resolved = path.resolve(targetPath);
  const stat = statSync(resolved);
  const fileSize = stat.size;
  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
  const range = req.headers.range;

  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (!m) {
      res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      return res.end();
    }
    let safeStart;
    let safeEnd;
    if (m[1] === '' && m[2] !== '') {
      const suffix = parseInt(m[2], 10);
      safeStart = Math.max(0, fileSize - suffix);
      safeEnd = fileSize - 1;
    } else {
      safeStart = parseInt(m[1], 10);
      safeEnd = m[2] !== '' ? parseInt(m[2], 10) : Math.min(safeStart + 1024 * 1024 * 4 - 1, fileSize - 1);
    }
    if (Number.isNaN(safeStart) || Number.isNaN(safeEnd) || safeStart >= fileSize || safeStart > safeEnd) {
      res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
      return res.end();
    }
    safeEnd = Math.min(safeEnd, fileSize - 1);
    const chunkSize = safeEnd - safeStart + 1;

    res.writeHead(206, {
      'Content-Range': `bytes ${safeStart}-${safeEnd}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=300',
    });
    const stream = createReadStream(resolved, { start: safeStart, end: safeEnd });
    res.on('close', () => stream.destroy());
    stream.on('error', () => res.end());
    stream.pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=300',
    });
    const stream = createReadStream(resolved);
    res.on('close', () => stream.destroy());
    stream.on('error', () => res.end());
    stream.pipe(res);
  }
}

export function openInSystem(targetPath) {
  if (!existsSync(targetPath)) {
    throw new Error('目标文件或目录不存在');
  }
  const child = spawn('cmd.exe', ['/c', 'start', '""', targetPath], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
}

export function revealInExplorer(targetPath) {
  if (!existsSync(targetPath)) {
    throw new Error('目标路径不存在');
  }
  const child = spawn('explorer.exe', [`/select,${path.resolve(targetPath)}`], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}

export async function moveSingleItem(fromPath, toDir) {
  const allowedFrom = await isPathAllowed(fromPath);
  const allowedTo = await isPathAllowed(toDir);
  if (!allowedFrom || !allowedTo) throw new Error('无权移动工作区以外的文件');

  await fs.mkdir(toDir, { recursive: true });
  const dest = await resolveCollisionFreeDest(path.join(toDir, path.basename(fromPath)));
  await fs.rename(fromPath, dest);

  const state = await loadState();
  const batch = {
    id: makeId('mov'),
    workspacePath: path.dirname(fromPath),
    label: `移动 ${path.basename(fromPath)}`,
    createdAt: Date.now(),
    count: 1,
    createdDirs: [],
    moves: [{ from: fromPath, to: dest }],
  };
  state.history.unshift(batch);
  state.history = state.history.slice(0, 30);
  await saveState(state);
  clearScanCache();

  return { batch, dest };
}

export async function createSubFolder(parentDir, name) {
  const allowed = await isPathAllowed(parentDir);
  if (!allowed) throw new Error('无权在此目录创建文件夹');
  const cleanName = name.replace(/[<>:"/\\|?*]/g, '').trim();
  if (!cleanName) throw new Error('文件夹名称不能为空');
  const fullPath = path.join(parentDir, cleanName);
  await fs.mkdir(fullPath, { recursive: true });
  clearScanCache();
  return { path: fullPath, name: cleanName };
}

export async function renameFileItem(itemPath, newName) {
  const allowed = await isPathAllowed(itemPath);
  if (!allowed) throw new Error('无权修改该路径');
  const cleanName = newName.replace(/[<>:"/\\|?*]/g, '').trim();
  if (!cleanName) throw new Error('新名称不能为空');
  const nextPath = path.join(path.dirname(itemPath), cleanName);
  if (existsSync(nextPath)) throw new Error('目标名称已存在');
  await fs.rename(itemPath, nextPath);
  clearScanCache();
  return { path: nextPath, name: cleanName };
}

export async function copyItemsToDir(fromPaths, toDir) {
  const allowedTo = await isPathAllowed(toDir);
  if (!allowedTo) throw new Error('无权粘贴到工作区以外的目录');
  await fs.mkdir(toDir, { recursive: true });
  const resolvedTo = path.resolve(toDir);

  const copied = [];
  const errors = [];
  for (const rawFrom of fromPaths || []) {
    try {
      const from = path.resolve(String(rawFrom || ''));
      if (!(await isPathAllowed(from)) || !existsSync(from)) {
        errors.push({ path: rawFrom, reason: '源文件不存在或无权访问' });
        continue;
      }
      if (resolvedTo.toLowerCase().startsWith(from.toLowerCase() + path.sep)) {
        errors.push({ path: rawFrom, reason: '不能将文件夹复制到其自身子目录中' });
        continue;
      }
      const dest = await resolveCopyDest(resolvedTo, path.basename(from));
      await fs.cp(from, dest, { recursive: true, force: false, errorOnExist: true });
      copied.push({ from, to: dest });
    } catch (err) {
      errors.push({ path: rawFrom, reason: err.message });
    }
  }
  clearScanCache();
  return { copiedCount: copied.length, copied, errors };
}

export async function moveItemsBatch(fromPaths, toDir) {
  const allowedTo = await isPathAllowed(toDir);
  if (!allowedTo) throw new Error('无权移动到工作区以外的目录');
  await fs.mkdir(toDir, { recursive: true });
  const resolvedTo = path.resolve(toDir);

  const completedMoves = [];
  const errors = [];
  for (const rawFrom of fromPaths || []) {
    try {
      const from = path.resolve(String(rawFrom || ''));
      if (!(await isPathAllowed(from)) || !existsSync(from)) {
        errors.push({ path: rawFrom, reason: '源文件不存在或无权访问' });
        continue;
      }
      if (path.dirname(from).toLowerCase() === resolvedTo.toLowerCase()) {
        continue;
      }
      if (resolvedTo.toLowerCase() === from.toLowerCase() || resolvedTo.toLowerCase().startsWith(from.toLowerCase() + path.sep)) {
        errors.push({ path: rawFrom, reason: '不能将文件夹移动到其自身内部' });
        continue;
      }
      const dest = await resolveCollisionFreeDest(path.join(resolvedTo, path.basename(from)));
      try {
        await fs.rename(from, dest);
      } catch (err) {
        if (err && err.code === 'EXDEV') {
          await fs.cp(from, dest, { recursive: true });
          await fs.rm(from, { recursive: true, force: true });
        } else {
          throw err;
        }
      }
      completedMoves.push({ from, to: dest });
    } catch (err) {
      errors.push({ path: rawFrom, reason: err.message });
    }
  }

  let batch = null;
  if (completedMoves.length > 0) {
    const state = await loadState();
    batch = {
      id: makeId('mov'),
      workspacePath: path.dirname(completedMoves[0].from),
      label: completedMoves.length === 1
        ? `移动 ${path.basename(completedMoves[0].from)}`
        : `移动 ${completedMoves.length} 个项目`,
      createdAt: Date.now(),
      count: completedMoves.length,
      createdDirs: [],
      moves: completedMoves,
    };
    state.history.unshift(batch);
    state.history = state.history.slice(0, 30);
    await saveState(state);
  }
  clearScanCache();
  return { batch, movedCount: completedMoves.length, errors };
}

export async function trashItemsToRecycleBin(targetPaths) {
  const valid = [];
  const errors = [];
  for (const raw of targetPaths || []) {
    const p = path.resolve(String(raw || ''));
    if (!(await isPathAllowed(p)) || !existsSync(p)) {
      errors.push({ path: raw, reason: '文件不存在或无权删除' });
      continue;
    }
    valid.push(p);
  }
  if (valid.length === 0) return { trashedCount: 0, errors };

  const jsonB64 = Buffer.from(JSON.stringify(valid), 'utf8').toString('base64');
  await runPowerShell(`
    Add-Type -AssemblyName Microsoft.VisualBasic
    $paths = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${jsonB64}')) | ConvertFrom-Json
    foreach ($p in $paths) {
      if (Test-Path -LiteralPath $p -PathType Container) {
        [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
      } elseif (Test-Path -LiteralPath $p -PathType Leaf) {
        [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
      }
    }
  `);
  clearScanCache();
  return { trashedCount: valid.length, errors };
}
