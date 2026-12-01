import http from 'node:http';
import { loadState, saveState, makeId } from './store.mjs';
import { SMART_TOPICS } from './files.mjs';
import { store as curioStore } from './curio/store.js';

export function buildAgentBaseUrl(host, port) {
  const cleanHost = String(host || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const cleanPort = Number(port || 3848);
  return `http://${cleanHost}:${cleanPort}`;
}

export async function agentRequest(remoteHost, apiPath, options = {}) {
  const base = buildAgentBaseUrl(remoteHost.host, remoteHost.port);
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs || 15000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${base}${apiPath}`, {
      method: options.method || 'GET',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Agent-Token': remoteHost.token,
        ...(options.headers || {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `远程节点响应错误 (${res.status})`);
    }
    return data;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`连接远程节点 ${remoteHost.host}:${remoteHost.port} 超时，请确认对方已启动托盘节点且 Tailscale/局域网连通`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function getRemoteHostById(remoteHostId) {
  const state = await loadState();
  return (state.remoteHosts || []).find((r) => r.id === remoteHostId) || null;
}

export async function testRemoteHostConnection({ host, port = 3848, token }) {
  if (!host || !token) throw new Error('请填写远程主机地址和访问密钥 Token');
  return agentRequest({ host, port, token }, '/agent/info', { timeoutMs: 7000 });
}

export async function browseRemoteHost(remoteHost, targetPath = '') {
  const qs = targetPath ? `?path=${encodeURIComponent(targetPath)}` : '';
  return agentRequest(remoteHost, `/agent/browse${qs}`, { timeoutMs: 12000 });
}

export async function scanRemoteWorkspace(ws, remoteHost, subPath = '') {
  const qs = new URLSearchParams({ root: ws.path, subPath: subPath || '' });
  const raw = await agentRequest(remoteHost, `/agent/scan?${qs.toString()}`, { timeoutMs: 20000 });

  const state = await loadState();
  const cleanSub = String(raw.subPath || '');
  const shelfScopeKey = cleanSub ? `${ws.id}::${cleanSub.toLowerCase()}` : ws.id;
  const shelfConfig = state.customShelves[shelfScopeKey] || { shelves: [], assignments: {} };

  const items = (raw.items || []).map((item) => {
    const customShelfId = shelfConfig.assignments?.[item.name] || null;
    return {
      ...item,
      id: `${ws.id}::${item.relativePath || item.name}`,
      remoteHostId: remoteHost.id,
      remoteHostName: remoteHost.name,
      shelfId: customShelfId || item.smartTopic || item.category,
    };
  });

  return {
    workspaceId: ws.id,
    shelfScopeKey,
    isRemote: true,
    remoteHostId: remoteHost.id,
    remoteHostName: remoteHost.name,
    rootPath: raw.rootPath,
    path: raw.path,
    subPath: raw.subPath,
    breadcrumbs: raw.breadcrumbs || [{ label: '', subPath: '' }],
    scannedAt: raw.scannedAt || Date.now(),
    items,
    customShelves: shelfConfig.shelves || [],
    stats: raw.stats,
    history: [],
  };
}

export async function smartClassifyRemoteWorkspace(ws, remoteHost, subPath = '') {
  const scan = await scanRemoteWorkspace(ws, remoteHost, subPath);
  const items = scan.items;
  if (items.length === 0) return { usedAi: false, shelfCount: 0, classifiedCount: 0 };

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
      const prompt = `请将以下远程电脑目录中的文件夹和文件按业务主题归纳为 3~6 个清晰中文分组。
严格返回 JSON：{"groups":[{"name":"分组名","accent":"#2563EB","items":["准确原名1"]}]}
待分类列表：${JSON.stringify(compactList)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${curioSettings.apiKey}` },
        body: JSON.stringify({ model: curioSettings.model, temperature: 0.2, messages: [{ role: 'user', content: prompt }] }),
      });
      if (res.ok) {
        const data = await res.json();
        const m = (data?.choices?.[0]?.message?.content || '').match(/\{[\s\S]*\}/);
        if (m) {
          const parsed = JSON.parse(m[0]);
          if (Array.isArray(parsed.groups) && parsed.groups.length > 0) aiGroups = parsed.groups;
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
      const valid = g.items.filter((n) => knownNames.has(n) && !assigned.has(n));
      if (!valid.length) continue;
      const id = makeId('smart');
      nextShelves.push({ id, name: String(g.name).trim().slice(0, 18), accent: /^#[0-9a-fA-F]{6}$/.test(g.accent || '') ? g.accent : '#2563EB' });
      for (const n of valid) {
        nextAssignments[n] = id;
        assigned.add(n);
      }
    }
    for (const it of items) {
      if (!assigned.has(it.name)) nextAssignments[it.name] = it.smartTopic;
    }
  } else {
    const byTopic = new Map();
    for (const it of items) {
      const t = it.smartTopic || 'general';
      if (!byTopic.has(t)) byTopic.set(t, []);
      byTopic.get(t).push(it.name);
    }
    for (const [k, names] of byTopic.entries()) {
      const meta = SMART_TOPICS[k] || SMART_TOPICS.general;
      const id = makeId('smart');
      nextShelves.push({ id, name: meta.label, accent: meta.accent });
      for (const n of names) nextAssignments[n] = id;
    }
  }

  state.customShelves[scan.shelfScopeKey] = { shelves: nextShelves, assignments: nextAssignments };
  await saveState(state);
  return { usedAi: Boolean(aiGroups), shelfCount: nextShelves.length, classifiedCount: Object.keys(nextAssignments).length };
}

export async function deepSearchRemoteWorkspace(ws, remoteHost, { q, category, searchContent }) {
  const qs = new URLSearchParams({
    root: ws.path,
    q: q || '',
    category: category || 'all',
    content: searchContent ? '1' : '0',
  });
  const data = await agentRequest(remoteHost, `/agent/deep-search?${qs.toString()}`, { timeoutMs: 20000 });
  return (data.results || []).map((hit) => ({
    ...hit,
    id: `${ws.id}::${hit.relativePath}`,
    workspaceId: ws.id,
    workspaceName: `${ws.name} (${remoteHost.name})`,
    workspaceAccent: ws.accent || '#0284C7',
    remoteHostId: remoteHost.id,
    remoteHostName: remoteHost.name,
  }));
}

export function pipeRemoteStream(req, res, remoteHost, targetPath) {
  const url = `${buildAgentBaseUrl(remoteHost.host, remoteHost.port)}/agent/stream?path=${encodeURIComponent(targetPath)}`;
  const headers = { 'X-Agent-Token': remoteHost.token };
  if (req.headers.range) headers.Range = req.headers.range;

  const upstreamReq = http.get(url, { headers }, (upstreamRes) => {
    const outHeaders = {};
    for (const key of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control']) {
      if (upstreamRes.headers[key]) outHeaders[key] = upstreamRes.headers[key];
    }
    res.writeHead(upstreamRes.statusCode || 200, outHeaders);
    upstreamRes.pipe(res);
  });

  upstreamReq.on('error', () => {
    if (!res.headersSent) res.status(502).end();
  });
}

export function pipeRemoteTerminalExec(req, res, remoteHost, body) {
  const targetUrl = new URL(`${buildAgentBaseUrl(remoteHost.host, remoteHost.port)}/agent/terminal/exec`);
  const payload = Buffer.from(JSON.stringify(body || {}), 'utf8');

  const upstreamReq = http.request(
    {
      hostname: targetUrl.hostname,
      port: targetUrl.port,
      path: targetUrl.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': payload.length,
        'X-Agent-Token': remoteHost.token,
      },
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode || 200, {
        'Content-Type': upstreamRes.headers['content-type'] || 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      upstreamRes.pipe(res);
    }
  );

  upstreamReq.on('error', (err) => {
    if (!res.headersSent) {
      res.status(502).json({ error: `连接远程终端失败: ${err.message}` });
    }
  });

  req.on('close', () => {
    upstreamReq.destroy();
  });

  upstreamReq.write(payload);
  upstreamReq.end();
}
