const API_BASE = 'http://127.0.0.1:3001';
const BROWSER_ID = /Edg\//i.test(navigator.userAgent) ? 'edge' : 'chrome';

let applyingRemote = false;

async function postJson(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json().catch(() => ({}));
}

async function getFolderPath(parentId) {
  const parts = [];
  let cur = parentId;
  while (cur && cur !== '0') {
    try {
      const nodes = await chrome.bookmarks.get(cur);
      const node = nodes?.[0];
      if (!node) break;
      if (node.id !== '1' && node.id !== '2' && node.title) {
        parts.unshift(node.title);
      }
      cur = node.parentId;
    } catch {
      break;
    }
  }
  return parts.join(' / ');
}

async function ensureFolder(parentId, title) {
  const children = await chrome.bookmarks.getChildren(parentId);
  const found = children.find((c) => !c.url && c.title === title);
  if (found) return found;
  return chrome.bookmarks.create({ parentId, title });
}

async function findTargetNode(op) {
  if (op.nodeId) {
    try {
      const nodes = await chrome.bookmarks.get(String(op.nodeId));
      if (nodes?.[0]?.url) return nodes[0];
    } catch {
      // fall through to URL search
    }
  }
  const searchUrl = op.prevUrl || op.url;
  if (searchUrl) {
    const matches = await chrome.bookmarks.search({ url: searchUrl });
    if (matches?.[0]) return matches[0];
  }
  return null;
}

async function applyOp(op) {
  applyingRemote = true;
  try {
    let resultingNodeId = op.nodeId || '';

    if (op.op === 'add' && op.url) {
      const existing = await chrome.bookmarks.search({ url: op.url });
      if (existing?.[0]) {
        resultingNodeId = existing[0].id;
      } else {
        const curioRoot = await ensureFolder('1', 'Curio 智能分类');
        const catFolder = await ensureFolder(curioRoot.id, op.category || '未分类');
        const created = await chrome.bookmarks.create({
          parentId: catFolder.id,
          title: op.title || op.url,
          url: op.url,
        });
        resultingNodeId = created.id;
      }
    } else if (op.op === 'update') {
      const node = await findTargetNode(op);
      if (node) {
        const updatePayload = {};
        if (op.title) updatePayload.title = op.title;
        if (op.url) updatePayload.url = op.url;
        if (Object.keys(updatePayload).length > 0) {
          await chrome.bookmarks.update(node.id, updatePayload);
        }
        resultingNodeId = node.id;
      }
    } else if (op.op === 'delete') {
      const node = await findTargetNode(op);
      if (node) {
        await chrome.bookmarks.remove(node.id);
      }
    } else if (op.op === 'create_folder' && op.title) {
      const parentId = op.parentId === 'bookmark_bar' ? '1' : op.parentId === 'other' ? '2' : String(op.parentId || '1');
      const created = await chrome.bookmarks.create({ parentId, title: op.title });
      resultingNodeId = created.id;
    } else if (op.op === 'rename_folder' && op.nodeId && op.title) {
      await chrome.bookmarks.update(String(op.nodeId), { title: op.title });
      resultingNodeId = String(op.nodeId);
    } else if (op.op === 'delete_folder' && op.nodeId) {
      const targetId = String(op.nodeId);
      if (op.moveChildrenToParent) {
        const [folder] = await chrome.bookmarks.get(targetId);
        const children = await chrome.bookmarks.getChildren(targetId);
        if (folder?.parentId) {
          for (const ch of children) {
            await chrome.bookmarks.move(ch.id, { parentId: folder.parentId });
          }
        }
        await chrome.bookmarks.remove(targetId);
      } else {
        await chrome.bookmarks.removeTree(targetId);
      }
    } else if (op.op === 'move_bookmarks' && Array.isArray(op.nodeIds) && op.targetFolderId) {
      const destId =
        op.targetFolderId === 'bookmark_bar'
          ? '1'
          : op.targetFolderId === 'other'
            ? '2'
            : String(op.targetFolderId);
      for (const nid of op.nodeIds) {
        try {
          await chrome.bookmarks.move(String(nid), { parentId: destId });
        } catch {
          // ignore invalid id
        }
      }
    }

    await postJson('/api/sync/bridge/ack', {
      opId: op.id,
      nodeId: resultingNodeId,
      browser: BROWSER_ID,
      bookmarkId: op.bookmarkId,
    });
  } finally {
    setTimeout(() => {
      applyingRemote = false;
    }, 400);
  }
}

async function pollPendingOps() {
  try {
    const res = await fetch(`${API_BASE}/api/sync/bridge/pending?browser=${BROWSER_ID}`);
    if (!res.ok) return;
    const data = await res.json();
    const ops = Array.isArray(data.ops) ? data.ops : [];
    for (const op of ops) {
      await applyOp(op);
    }
  } catch {
    // Local Curio server offline; ignore quietly
  }
}

async function heartbeat() {
  try {
    await postJson('/api/sync/bridge/heartbeat', {
      browser: BROWSER_ID,
      version: '1.0.0',
    });
    await pollPendingOps();
  } catch {
    // Local Curio server offline
  }
}

// Listen to live browser bookmark mutations -> push to Curio immediately
chrome.bookmarks.onCreated.addListener(async (_id, node) => {
  if (applyingRemote || !node?.url) return;
  const folderPath = await getFolderPath(node.parentId);
  postJson('/api/sync/bridge/event', {
    browser: BROWSER_ID,
    eventType: 'created',
    bookmark: { id: node.id, title: node.title, url: node.url, folderPath },
  }).catch(() => {});
});

chrome.bookmarks.onChanged.addListener(async (id, changeInfo) => {
  if (applyingRemote) return;
  try {
    const nodes = await chrome.bookmarks.get(id);
    const node = nodes?.[0];
    if (!node?.url) return;
    postJson('/api/sync/bridge/event', {
      browser: BROWSER_ID,
      eventType: 'changed',
      bookmark: { id, title: changeInfo.title || node.title, url: changeInfo.url || node.url },
    }).catch(() => {});
  } catch {
    // ignore
  }
});

chrome.bookmarks.onRemoved.addListener((id, removeInfo) => {
  if (applyingRemote || !removeInfo?.node?.url) return;
  postJson('/api/sync/bridge/event', {
    browser: BROWSER_ID,
    eventType: 'removed',
    bookmark: { id, url: removeInfo.node.url },
  }).catch(() => {});
});

// Keepalive polling via chrome.alarms + fast interval while service worker is awake
chrome.alarms.create('curio-sync-poll', { periodInMinutes: 0.25 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'curio-sync-poll') {
    heartbeat();
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'SYNC_NOW') {
    heartbeat()
      .then(() => sendResponse({ ok: true, browser: BROWSER_ID }))
      .catch((err) => sendResponse({ ok: false, error: err?.message }));
    return true;
  }
  return false;
});

heartbeat();
setInterval(heartbeat, 4000);
