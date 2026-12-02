import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadState, saveState, makeId } from '../../store.mjs';
import { store as curioStore } from '../../curio/store.js';
import {
  IGNORED_NAMES,
  SEARCH_SKIP_DIRS,
  SMART_TOPICS,
  TEXT_PREVIEW_EXTS,
  DESIGN_PROJECT_EXTS,
  classifyFile,
  inferSmartTopic,
  buildFolderSummaryHint,
  buildFileFlags,
  getAllWorkspacesWithPaths,
} from './taxonomy.mjs';

const scanResultCache = new Map();
const SCAN_CACHE_TTL_MS = 20000;

export function clearScanCache() {
  scanResultCache.clear();
}

async function mapWithConcurrency(list, concurrency, fn) {
  const results = new Array(list.length);
  let idx = 0;
  const worker = async () => {
    while (idx < list.length) {
      const i = idx++;
      results[i] = await fn(list[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
  return results;
}

export async function scanWorkspace(workspaceId, rootDir, subPath = '') {
  const resolvedRoot = path.resolve(rootDir);
  const cleanSub = String(subPath || '').replace(/^[/\\]+/, '');
  const resolvedDir = cleanSub ? path.resolve(resolvedRoot, cleanSub) : resolvedRoot;

  if (
    resolvedDir.toLowerCase() !== resolvedRoot.toLowerCase() &&
    !resolvedDir.toLowerCase().startsWith(resolvedRoot.toLowerCase() + path.sep)
  ) {
    throw new Error('目标子目录超出工作区范围');
  }

  const statDir = await fs.stat(resolvedDir);
  if (!statDir.isDirectory()) {
    throw new Error('目标路径不是有效文件夹');
  }

  const state = await loadState();
  const shelfScopeKey = cleanSub ? `${workspaceId}::${cleanSub.toLowerCase()}` : workspaceId;
  const shelfConfig = state.customShelves[shelfScopeKey] || { shelves: [], assignments: {} };

  const cacheKey = `${workspaceId}::${resolvedDir.toLowerCase()}`;
  const shelfSig = JSON.stringify(shelfConfig);
  const cached = scanResultCache.get(cacheKey);
  if (
    cached &&
    cached.dirMtimeMs === statDir.mtimeMs &&
    cached.shelfSig === shelfSig &&
    Date.now() - cached.ts < SCAN_CACHE_TTL_MS
  ) {
    return {
      ...cached.result,
      history: state.history.filter(
        (h) => path.resolve(h.workspacePath).toLowerCase() === resolvedDir.toLowerCase()
      ),
    };
  }

  const entries = await fs.readdir(resolvedDir, { withFileTypes: true });
  const visibleEntries = entries.filter((entry) => {
    const lower = entry.name.toLowerCase();
    return !IGNORED_NAMES.has(lower) && !entry.name.startsWith('~$');
  });
  const now = Date.now();
  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

  const rawItems = await mapWithConcurrency(visibleEntries, 24, async (entry) => {
    const fullPath = path.join(resolvedDir, entry.name);
    let stats;
    try {
      stats = await fs.stat(fullPath);
    } catch {
      return null;
    }

    const isDirectory = entry.isDirectory();
    const ext = isDirectory ? '' : path.extname(entry.name).toLowerCase();
    const category = classifyFile(entry.name, isDirectory);

    let childCount = 0;
    let folderSize = 0;
    let innerSummary = null;

    if (isDirectory) {
      try {
        const sub = await fs.readdir(fullPath, { withFileTypes: true });
        childCount = sub.length;
        const counts = { documents: 0, images: 0, media: 0, code: 0, archives: 0, folders: 0 };
        let hasDesignProject = false;
        let hasCodeProject = false;
        const sample = sub.slice(0, 24);
        const fileStatsPromises = [];
        for (const s of sample) {
          if (s.isDirectory()) {
            counts.folders += 1;
            if (s.name === '.git' || s.name === 'src') hasCodeProject = true;
          } else {
            const sExt = path.extname(s.name).toLowerCase();
            if (DESIGN_PROJECT_EXTS.has(sExt)) hasDesignProject = true;
            if (s.name === 'package.json' || s.name === 'pyproject.toml' || s.name === 'Cargo.toml') {
              hasCodeProject = true;
            }
            const sc = classifyFile(s.name, false);
            if (sc in counts) counts[sc] += 1;
            fileStatsPromises.push(
              fs.stat(path.join(fullPath, s.name)).then((ss) => ss.size).catch(() => 0)
            );
          }
        }
        if (fileStatsPromises.length > 0) {
          const sizes = await Promise.all(fileStatsPromises);
          for (const sz of sizes) folderSize += sz;
        }
        innerSummary = { counts, hasDesignProject, hasCodeProject };
      } catch {
        childCount = 0;
      }
    }

    const size = isDirectory ? folderSize : stats.size;
    const mtimeMs = stats.mtimeMs;
    const isStale = now - mtimeMs > thirtyDaysMs;
    const smartTopic = inferSmartTopic(entry.name, isDirectory, ext, innerSummary);
    const customShelfId = shelfConfig.assignments?.[entry.name] || null;
    const relPath = path.relative(resolvedRoot, fullPath).replace(/\\/g, '/');

    return {
      id: `${workspaceId}::${relPath}`,
      name: entry.name,
      path: fullPath,
      relativePath: relPath,
      ext,
      isDirectory,
      category,
      smartTopic,
      summaryHint: isDirectory ? buildFolderSummaryHint(childCount, innerSummary) : '',
      shelfId: customShelfId || smartTopic,
      size,
      childCount,
      mtimeMs,
      birthtimeMs: stats.birthtimeMs,
      isStale,
      ...buildFileFlags(isDirectory, ext, size),
    };
  });
  const items = rawItems.filter(Boolean);

  const relSegments = cleanSub ? cleanSub.split(/[\\/]+/).filter(Boolean) : [];
  const breadcrumbs = [{ label: '', subPath: '' }];
  let acc = '';
  for (const seg of relSegments) {
    acc = acc ? `${acc}/${seg}` : seg;
    breadcrumbs.push({ label: seg, subPath: acc });
  }

  const totalFiles = items.filter((i) => !i.isDirectory).length;
  const totalFolders = items.filter((i) => i.isDirectory).length;
  const totalSize = items.reduce((acc2, i) => acc2 + i.size, 0);
  const staleCount = items.filter((i) => !i.isDirectory && i.isStale).length;
  const installerCount = items.filter((i) => i.category === 'archives').length;
  const categoryBreakdown = {};
  const topicBreakdown = {};
  for (const item of items) {
    if (!categoryBreakdown[item.category]) categoryBreakdown[item.category] = { count: 0, size: 0 };
    categoryBreakdown[item.category].count += 1;
    categoryBreakdown[item.category].size += item.size;

    if (!topicBreakdown[item.smartTopic]) topicBreakdown[item.smartTopic] = { count: 0, size: 0 };
    topicBreakdown[item.smartTopic].count += 1;
    topicBreakdown[item.smartTopic].size += item.size;
  }

  const loosePenalty = Math.min(48, Math.max(0, totalFiles - 6) * 2.2);
  const stalePenalty = Math.min(24, staleCount * 2.5);
  const installerPenalty = Math.min(18, installerCount * 4.5);
  const cleanlinessScore = Math.max(12, Math.round(100 - loosePenalty - stalePenalty - installerPenalty));

  const workspaceHistory = state.history
    .filter((h) => path.resolve(h.workspacePath).toLowerCase() === resolvedDir.toLowerCase())
    .slice(0, 12);

  const result = {
    workspaceId,
    shelfScopeKey,
    rootPath: resolvedRoot,
    path: resolvedDir,
    subPath: relSegments.join('/'),
    breadcrumbs,
    scannedAt: Date.now(),
    items,
    customShelves: shelfConfig.shelves || [],
    stats: {
      totalItems: items.length,
      totalFiles,
      totalFolders,
      totalSize,
      staleCount,
      installerCount,
      cleanlinessScore,
      categoryBreakdown,
      topicBreakdown,
    },
    history: workspaceHistory,
  };

  if (scanResultCache.size > 40) {
    const oldestKey = scanResultCache.keys().next().value;
    if (oldestKey) scanResultCache.delete(oldestKey);
  }
  scanResultCache.set(cacheKey, {
    ts: Date.now(),
    dirMtimeMs: statDir.mtimeMs,
    shelfSig,
    result,
  });
  return result;
}

export async function smartClassifyDirectory(workspaceId, rootDir, subPath = '') {
  const scan = await scanWorkspace(workspaceId, rootDir, subPath);
  const items = scan.items;
  if (items.length === 0) {
    return { usedAi: false, shelfCount: 0, classifiedCount: 0 };
  }

  const curioSettings = curioStore.getSettings?.() || {};
  const canUseAi = Boolean(
    curioSettings.aiEnabled && curioSettings.apiKey && curioSettings.apiBaseUrl && curioSettings.model
  );

  let aiGroups = null;
  if (canUseAi) {
    try {
      const compactList = items.slice(0, 80).map((it) => ({
        name: it.name,
        type: it.isDirectory ? 'folder' : it.ext || 'file',
        hint: it.summaryHint || it.category,
      }));
      const endpoint = `${String(curioSettings.apiBaseUrl).replace(/\/+$/, '')}/chat/completions`;
      const prompt = `你是一个专业的文件与桌面空间整理专家。请将以下桌面/目录中的文件夹和文件，按业务主题智能归纳成 3~6 个清晰简短的中文分组（例如：文案与口播脚本、买量视频素材、AE与设计工程、项目与代码、常用工具与归档等）。
要求：
1. 每个文件/文件夹必须归入且仅归入一个分组；
2. 分组名简洁直观（2~7个中文字），不要出现笼统的"文件夹"分组；
3. 严格返回 JSON：{"groups":[{"name":"分组名","accent":"#2563EB","items":["准确原名1","准确原名2"]}]}
accent 仅从 ["#2563EB","#EA580C","#E11D48","#059669","#0D9488","#D97706","#0284C7"] 中挑选且尽量不重复。

待分类列表：
${JSON.stringify(compactList)}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 18000);
      const res = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${curioSettings.apiKey}`,
        },
        body: JSON.stringify({
          model: curioSettings.model,
          temperature: 0.2,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const rawText = data?.choices?.[0]?.message?.content || '';
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (Array.isArray(parsed.groups) && parsed.groups.length > 0) {
            aiGroups = parsed.groups;
          }
        }
      }
    } catch {
      aiGroups = null;
    }
  }

  const state = await loadState();
  const nextShelves = [];
  const nextAssignments = {};
  const knownNames = new Set(items.map((i) => i.name));

  if (aiGroups) {
    const assigned = new Set();
    for (const g of aiGroups) {
      if (!g?.name || !Array.isArray(g.items)) continue;
      const validItems = g.items.filter((n) => knownNames.has(n) && !assigned.has(n));
      if (validItems.length === 0) continue;
      const shelfId = makeId('smart');
      nextShelves.push({
        id: shelfId,
        name: String(g.name).trim().slice(0, 18),
        accent: /^#[0-9a-fA-F]{6}$/.test(g.accent || '') ? g.accent : '#2563EB',
      });
      for (const fileName of validItems) {
        nextAssignments[fileName] = shelfId;
        assigned.add(fileName);
      }
    }
    for (const item of items) {
      if (!assigned.has(item.name)) {
        nextAssignments[item.name] = item.smartTopic;
      }
    }
  } else {
    const byTopic = new Map();
    for (const item of items) {
      const t = item.smartTopic || 'general';
      if (!byTopic.has(t)) byTopic.set(t, []);
      byTopic.get(t).push(item.name);
    }
    for (const [topicKey, names] of byTopic.entries()) {
      const meta = SMART_TOPICS[topicKey] || SMART_TOPICS.general;
      const shelfId = makeId('smart');
      nextShelves.push({ id: shelfId, name: meta.label, accent: meta.accent });
      for (const n of names) nextAssignments[n] = shelfId;
    }
  }

  state.customShelves[scan.shelfScopeKey] = {
    shelves: nextShelves,
    assignments: nextAssignments,
  };
  await saveState(state);
  clearScanCache();

  return {
    usedAi: Boolean(aiGroups),
    shelfCount: nextShelves.length,
    classifiedCount: Object.keys(nextAssignments).length,
  };
}

export async function resetWorkspaceShelves(shelfScopeKey) {
  const state = await loadState();
  delete state.customShelves[shelfScopeKey];
  await saveState(state);
  clearScanCache();
}

export async function deepSearchFiles({
  query = '',
  scope = 'all',
  category = 'all',
  searchContent = false,
  limit = 100,
}) {
  const q = String(query || '').trim().toLowerCase();
  const allWorkspaces = await getAllWorkspacesWithPaths();
  const targets =
    scope === 'all'
      ? allWorkspaces
      : allWorkspaces.filter((w) => w.id === scope);

  const results = [];
  const maxDepth = 6;

  async function walk(ws, rootDir, currentDir, depth) {
    if (results.length >= limit || depth > maxDepth) return;
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (results.length >= limit) break;
      const lower = entry.name.toLowerCase();
      if (IGNORED_NAMES.has(lower) || entry.name.startsWith('~$')) continue;

      const isDirectory = entry.isDirectory();
      if (isDirectory && SEARCH_SKIP_DIRS.has(lower)) continue;

      const fullPath = path.join(currentDir, entry.name);
      const ext = isDirectory ? '' : path.extname(entry.name).toLowerCase();
      const cat = classifyFile(entry.name, isDirectory);
      const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      const parentRel = path.dirname(relPath).replace(/\\/g, '/');
      const parentSubPath = parentRel === '.' ? '' : parentRel;

      const catOk = category === 'all' || cat === category;
      let matched = false;
      let matchSnippet = '';

      if (catOk) {
        if (!q || lower.includes(q) || relPath.toLowerCase().includes(q)) {
          matched = true;
        } else if (searchContent && !isDirectory && TEXT_PREVIEW_EXTS.has(ext)) {
          try {
            const st = await fs.stat(fullPath);
            if (st.size > 0 && st.size <= 300 * 1024) {
              const content = await fs.readFile(fullPath, 'utf8');
              const idx = content.toLowerCase().indexOf(q);
              if (idx !== -1) {
                matched = true;
                const start = Math.max(0, idx - 26);
                const end = Math.min(content.length, idx + q.length + 54);
                matchSnippet = content.slice(start, end).replace(/\s+/g, ' ').trim();
              }
            }
          } catch {
            // skip unreadable
          }
        }
      }

      if (matched) {
        try {
          const st = await fs.stat(fullPath);
          const size = isDirectory ? 0 : st.size;
          results.push({
            id: `${ws.id}::${relPath}`,
            workspaceId: ws.id,
            workspaceName: ws.name,
            workspaceAccent: ws.accent,
            name: entry.name,
            path: fullPath,
            relativePath: relPath,
            parentSubPath,
            ext,
            isDirectory,
            category: cat,
            smartTopic: inferSmartTopic(entry.name, isDirectory, ext),
            summaryHint: '',
            shelfId: cat,
            size,
            childCount: 0,
            mtimeMs: st.mtimeMs,
            birthtimeMs: st.birthtimeMs,
            isStale: Date.now() - st.mtimeMs > 30 * 24 * 60 * 60 * 1000,
            matchSnippet,
            ...buildFileFlags(isDirectory, ext, size),
          });
        } catch {
          // ignore
        }
      }

      if (isDirectory && depth < maxDepth) {
        await walk(ws, rootDir, fullPath, depth + 1);
      }
    }
  }

  for (const ws of targets) {
    if (!ws.path || !existsSync(ws.path)) continue;
    await walk(ws, path.resolve(ws.path), path.resolve(ws.path), 0);
  }

  results.sort((a, b) => {
    const aName = q && a.name.toLowerCase().includes(q) ? 1 : 0;
    const bName = q && b.name.toLowerCase().includes(q) ? 1 : 0;
    if (aName !== bName) return bName - aName;
    return b.mtimeMs - a.mtimeMs;
  });

  return { query, scope, total: results.length, results };
}
