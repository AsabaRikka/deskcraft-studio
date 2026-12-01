import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
const TODO_FILE = path.join(DATA_DIR, 'todo.json');
const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';

function createInitialTodoState() {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  return {
    lists: [
      {
        id: 'list-inbox',
        title: '默认任务',
        remoteId: null,
        isDefault: true,
        createdAt: now,
      },
      {
        id: 'list-reading',
        title: '待看与学习清单',
        remoteId: null,
        isDefault: false,
        createdAt: now,
      },
    ],
    tasks: [
      {
        id: 'task-welcome-1',
        listId: 'list-inbox',
        remoteId: null,
        remoteListId: null,
        title: '用「批量测活」清理一次 Chrome / Edge 失效书签',
        body: '在画廊左侧点「链接体检」即可查看失效或重定向书签并一键处理。',
        status: 'notStarted',
        importance: 'high',
        dueDate: today,
        myDay: true,
        steps: [
          { id: 'st-1', title: '筛选关注分类并点击顶部「批量测活」', completed: false, remoteId: null },
          { id: 'st-2', title: '处理 404 失效链接并同步回浏览器', completed: false, remoteId: null },
        ],
        sourceBookmarkId: null,
        sourceUrl: '',
        sourcePlatform: null,
        createdAt: now,
        updatedAt: now,
        syncedAt: null,
      },
      {
        id: 'task-welcome-2',
        listId: 'list-reading',
        remoteId: null,
        remoteListId: null,
        title: '把常用收藏或 AI 对话一键转为可执行待办',
        body: '在任意书签卡片或详情抽屉点击「加入 To Do 计划」，会自动附带原链接与 AI 概要。',
        status: 'notStarted',
        importance: 'normal',
        dueDate: null,
        myDay: true,
        steps: [],
        sourceBookmarkId: null,
        sourceUrl: '',
        sourcePlatform: null,
        createdAt: now,
        updatedAt: now,
        syncedAt: null,
      },
    ],
    msAuth: {
      connected: false,
      mode: null, // 'oauth' | 'token'
      clientId: '',
      tenant: 'consumers',
      accessToken: '',
      refreshToken: '',
      expiresAt: 0,
      accountName: '',
      accountEmail: '',
      lastSyncAt: null,
      lastError: '',
    },
  };
}

let todoWriteQueue = Promise.resolve();

async function atomicWriteTodo(data) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${TODO_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, TODO_FILE);
}

class TodoManager {
  constructor() {
    this.state = createInitialTodoState();
    this.loaded = false;
    this.pendingDeviceAuth = null; // { deviceCode, clientId, tenant, expiresAt }
  }

  async init() {
    if (this.loaded) return;
    await fs.mkdir(DATA_DIR, { recursive: true });
    try {
      const raw = await fs.readFile(TODO_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      const fallback = createInitialTodoState();
      this.state = {
        lists: Array.isArray(parsed.lists) && parsed.lists.length > 0 ? parsed.lists : fallback.lists,
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : fallback.tasks,
        msAuth: { ...fallback.msAuth, ...(parsed.msAuth || {}) },
      };
    } catch {
      this.state = createInitialTodoState();
      await atomicWriteTodo(this.state);
    }
    this.loaded = true;
  }

  async save() {
    const snap = structuredClone(this.state);
    todoWriteQueue = todoWriteQueue.then(
      () => atomicWriteTodo(snap),
      () => atomicWriteTodo(snap)
    );
    return todoWriteQueue;
  }

  getPublicState() {
    const { msAuth } = this.state;
    return {
      lists: this.state.lists,
      tasks: this.state.tasks,
      msStatus: {
        connected: Boolean(msAuth.connected && msAuth.accessToken),
        mode: msAuth.mode,
        clientId: msAuth.clientId || '',
        tenant: msAuth.tenant || 'consumers',
        accountName: msAuth.accountName || '',
        accountEmail: msAuth.accountEmail || '',
        lastSyncAt: msAuth.lastSyncAt || null,
        lastError: msAuth.lastError || '',
      },
    };
  }

  // ---- Microsoft Graph Auth Helpers ----

  async getValidAccessToken() {
    const auth = this.state.msAuth;
    if (!auth.connected || !auth.accessToken) return null;

    // Refresh if within 3 minutes of expiry and we have a refreshToken
    if (auth.refreshToken && auth.clientId && auth.expiresAt && Date.now() > auth.expiresAt - 180000) {
      try {
        const tenant = auth.tenant || 'consumers';
        const body = new URLSearchParams({
          client_id: auth.clientId,
          grant_type: 'refresh_token',
          refresh_token: auth.refreshToken,
          scope: 'Tasks.ReadWrite User.Read offline_access',
        });
        const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body,
        });
        const data = await res.json();
        if (res.ok && data.access_token) {
          auth.accessToken = data.access_token;
          if (data.refresh_token) auth.refreshToken = data.refresh_token;
          auth.expiresAt = Date.now() + Number(data.expires_in || 3600) * 1000;
          auth.lastError = '';
          await this.save();
          return auth.accessToken;
        }
      } catch (err) {
        auth.lastError = `Token 自动刷新失败: ${err?.message || ''}`;
        await this.save();
      }
    }

    return auth.accessToken;
  }

  async graphFetch(endpoint, options = {}) {
    const token = await this.getValidAccessToken();
    if (!token) throw new Error('尚未连接 Microsoft To Do');

    const res = await fetch(`${GRAPH_BASE}${endpoint}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });

    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `Microsoft Graph 错误 (${res.status})`;
      if (res.status === 401) {
        this.state.msAuth.lastError = '授权已过期，请重新连接 Microsoft To Do';
        await this.save();
      }
      throw new Error(msg);
    }
    return data;
  }

  /**
   * Step 1 of official OAuth 2.0 Device Code Flow (Microsoft Entra / Personal Account)
   */
  async startDeviceCodeFlow({ clientId, tenant = 'consumers' }) {
    const cid = String(clientId || '').trim();
    if (!cid) throw new Error('请填写 Azure 应用的 Client ID（应用程序 ID）');

    const safeTenant = ['consumers', 'common', 'organizations'].includes(tenant) ? tenant : 'consumers';
    const body = new URLSearchParams({
      client_id: cid,
      scope: 'Tasks.ReadWrite User.Read offline_access',
    });

    const res = await fetch(`https://login.microsoftonline.com/${safeTenant}/oauth2/v2.0/devicecode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.device_code) {
      throw new Error(data.error_description || data.error || '无法发起微软设备码授权，请确认已开启「允许公共客户端流」');
    }

    this.pendingDeviceAuth = {
      deviceCode: data.device_code,
      clientId: cid,
      tenant: safeTenant,
      expiresAt: Date.now() + Number(data.expires_in || 900) * 1000,
    };

    this.state.msAuth.clientId = cid;
    this.state.msAuth.tenant = safeTenant;
    await this.save();

    return {
      userCode: data.user_code,
      verificationUri: data.verification_uri || 'https://microsoft.com/devicelogin',
      message: data.message,
      expiresIn: data.expires_in || 900,
      interval: data.interval || 5,
    };
  }

  /**
   * Step 2 of Device Code Flow: poll token endpoint until user completes login
   */
  async pollDeviceCodeAuth() {
    const pending = this.pendingDeviceAuth;
    if (!pending) {
      return { status: 'idle' };
    }
    if (Date.now() > pending.expiresAt) {
      this.pendingDeviceAuth = null;
      return { status: 'expired', error: '设备码已过期，请重新获取' };
    }

    const body = new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      client_id: pending.clientId,
      device_code: pending.deviceCode,
    });

    const res = await fetch(`https://login.microsoftonline.com/${pending.tenant}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.error === 'authorization_pending' || data.error === 'slow_down') {
        return { status: 'pending' };
      }
      this.pendingDeviceAuth = null;
      return { status: 'error', error: data.error_description || data.error || '授权未完成' };
    }

    this.pendingDeviceAuth = null;
    this.state.msAuth = {
      connected: true,
      mode: 'oauth',
      clientId: pending.clientId,
      tenant: pending.tenant,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || '',
      expiresAt: Date.now() + Number(data.expires_in || 3600) * 1000,
      accountName: '',
      accountEmail: '',
      lastSyncAt: null,
      lastError: '',
    };
    await this.save();

    await this.fetchAccountProfile();
    const syncSummary = await this.syncWithMicrosoftTodo();

    return { status: 'connected', syncSummary, state: this.getPublicState() };
  }

  /**
   * Alternative Quick Connect using a Graph Explorer Access Token
   */
  async connectWithAccessToken(rawToken) {
    const token = String(rawToken || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) throw new Error('请粘贴有效的 Microsoft Graph Access Token');

    this.state.msAuth = {
      ...this.state.msAuth,
      connected: true,
      mode: 'token',
      accessToken: token,
      refreshToken: '',
      expiresAt: Date.now() + 3600 * 1000,
      lastError: '',
    };
    await this.save();

    try {
      await this.fetchAccountProfile();
      const syncSummary = await this.syncWithMicrosoftTodo();
      return { ok: true, syncSummary, state: this.getPublicState() };
    } catch (err) {
      this.state.msAuth.connected = false;
      this.state.msAuth.accessToken = '';
      this.state.msAuth.lastError = err?.message || 'Token 无效';
      await this.save();
      throw err;
    }
  }

  async fetchAccountProfile() {
    try {
      const me = await this.graphFetch('/me');
      this.state.msAuth.accountName = me?.displayName || '';
      this.state.msAuth.accountEmail = me?.mail || me?.userPrincipalName || '';
      await this.save();
    } catch {
      // Optional if only Tasks.ReadWrite scope granted
    }
  }

  async disconnectMicrosoft() {
    this.pendingDeviceAuth = null;
    this.state.msAuth = {
      ...this.state.msAuth,
      connected: false,
      mode: null,
      accessToken: '',
      refreshToken: '',
      expiresAt: 0,
      accountName: '',
      accountEmail: '',
      lastError: '',
    };
    await this.save();
    return this.getPublicState();
  }

  /**
   * Bidirectional sync with Microsoft To Do
   */
  async syncWithMicrosoftTodo() {
    if (!this.state.msAuth.connected) {
      throw new Error('尚未连接 Microsoft To Do');
    }

    const listsRes = await this.graphFetch('/me/todo/lists');
    const remoteLists = Array.isArray(listsRes?.value) ? listsRes.value : [];

    let syncedLists = 0;
    let pulledTasks = 0;
    let pushedTasks = 0;

    // 1. Merge remote lists -> local
    for (const rl of remoteLists) {
      let localList =
        this.state.lists.find((l) => l.remoteId === rl.id) ||
        this.state.lists.find(
          (l) => !l.remoteId && (rl.wellknownListName === 'defaultList' ? l.isDefault : l.title === rl.displayName)
        );

      if (localList) {
        localList.remoteId = rl.id;
        localList.title = rl.displayName || localList.title;
        if (rl.wellknownListName === 'defaultList') localList.isDefault = true;
      } else {
        localList = {
          id: `ms-list-${crypto.randomUUID().slice(0, 8)}`,
          title: rl.displayName || '未命名清单',
          remoteId: rl.id,
          isDefault: rl.wellknownListName === 'defaultList',
          createdAt: new Date().toISOString(),
        };
        this.state.lists.push(localList);
      }
      syncedLists += 1;

      // 2. Pull tasks for this list
      const tasksRes = await this.graphFetch(`/me/todo/lists/${encodeURIComponent(rl.id)}/tasks?$top=100`);
      const remoteTasks = Array.isArray(tasksRes?.value) ? tasksRes.value : [];

      for (const rt of remoteTasks) {
        const dueDate = rt.dueDateTime?.dateTime ? rt.dueDateTime.dateTime.slice(0, 10) : null;
        const bodyContent = rt.body?.content || '';

        let localTask = this.state.tasks.find((t) => t.remoteId === rt.id);
        if (localTask) {
          localTask.listId = localList.id;
          localTask.remoteListId = rl.id;
          localTask.title = rt.title || localTask.title;
          localTask.body = bodyContent;
          localTask.status = rt.status === 'completed' ? 'completed' : 'notStarted';
          localTask.importance = rt.importance === 'high' ? 'high' : 'normal';
          localTask.dueDate = dueDate;
          localTask.updatedAt = rt.lastModifiedDateTime || new Date().toISOString();
          localTask.syncedAt = new Date().toISOString();
        } else {
          this.state.tasks.unshift({
            id: crypto.randomUUID(),
            listId: localList.id,
            remoteId: rt.id,
            remoteListId: rl.id,
            title: rt.title || '未命名任务',
            body: bodyContent,
            status: rt.status === 'completed' ? 'completed' : 'notStarted',
            importance: rt.importance === 'high' ? 'high' : 'normal',
            dueDate,
            myDay: dueDate === new Date().toISOString().slice(0, 10),
            steps: [],
            sourceBookmarkId: null,
            sourceUrl: '',
            sourcePlatform: null,
            createdAt: rt.createdDateTime || new Date().toISOString(),
            updatedAt: rt.lastModifiedDateTime || new Date().toISOString(),
            syncedAt: new Date().toISOString(),
          });
        }
        pulledTasks += 1;
      }
    }

    // 3. Push local-only non-welcome tasks up to Microsoft To Do
    const defaultRemoteList = this.state.lists.find((l) => l.remoteId && l.isDefault) || this.state.lists.find((l) => l.remoteId);
    if (defaultRemoteList) {
      for (const t of this.state.tasks) {
        if (t.remoteId || String(t.id).startsWith('task-welcome-')) continue;
        const targetList = this.state.lists.find((l) => l.id === t.listId && l.remoteId) || defaultRemoteList;
        try {
          const created = await this.graphFetch(
            `/me/todo/lists/${encodeURIComponent(targetList.remoteId)}/tasks`,
            {
              method: 'POST',
              body: JSON.stringify(this.#toGraphTaskPayload(t)),
            }
          );
          if (created?.id) {
            t.remoteId = created.id;
            t.remoteListId = targetList.remoteId;
            t.listId = targetList.id;
            t.syncedAt = new Date().toISOString();
            pushedTasks += 1;
          }
        } catch {
          // continue pushing remaining tasks
        }
      }
    }

    this.state.msAuth.lastSyncAt = new Date().toISOString();
    this.state.msAuth.lastError = '';
    await this.save();

    return { syncedLists, pulledTasks, pushedTasks };
  }

  #toGraphTaskPayload(task) {
    const payload = {
      title: task.title,
      status: task.status === 'completed' ? 'completed' : 'notStarted',
      importance: task.importance === 'high' ? 'high' : 'normal',
    };
    const bodyLines = [];
    if (task.body) bodyLines.push(task.body);
    if (task.sourceUrl && !String(task.body || '').includes(task.sourceUrl)) {
      bodyLines.push(`原链接：${task.sourceUrl}`);
    }
    if (bodyLines.length > 0) {
      payload.body = { content: bodyLines.join('\n\n'), contentType: 'text' };
    }
    if (task.dueDate) {
      payload.dueDateTime = {
        dateTime: `${task.dueDate}T18:00:00`,
        timeZone: 'Asia/Shanghai',
      };
    }
    return payload;
  }

  // ---- Local + Write-Through CRUD ----

  async createList(title) {
    const cleaned = String(title || '').trim();
    if (!cleaned) throw new Error('请输入清单名称');

    let remoteId = null;
    if (this.state.msAuth.connected) {
      try {
        const created = await this.graphFetch('/me/todo/lists', {
          method: 'POST',
          body: JSON.stringify({ displayName: cleaned }),
        });
        remoteId = created?.id || null;
      } catch {
        // fallback local only
      }
    }

    const list = {
      id: crypto.randomUUID(),
      title: cleaned,
      remoteId,
      isDefault: false,
      createdAt: new Date().toISOString(),
    };
    this.state.lists.push(list);
    await this.save();
    return list;
  }

  async deleteList(id) {
    const list = this.state.lists.find((l) => l.id === id);
    if (!list) return false;
    if (list.isDefault) throw new Error('默认清单不可删除');

    if (this.state.msAuth.connected && list.remoteId) {
      try {
        await this.graphFetch(`/me/todo/lists/${encodeURIComponent(list.remoteId)}`, {
          method: 'DELETE',
        });
      } catch {
        // ignore remote error
      }
    }

    this.state.lists = this.state.lists.filter((l) => l.id !== id);
    this.state.tasks = this.state.tasks.filter((t) => t.listId !== id);
    await this.save();
    return true;
  }

  async createTask(input) {
    const title = String(input?.title || '').trim();
    if (!title) throw new Error('请输入任务内容');

    const defaultList = this.state.lists.find((l) => l.isDefault) || this.state.lists[0];
    const targetList = this.state.lists.find((l) => l.id === input?.listId) || defaultList;
    const now = new Date().toISOString();

    const task = {
      id: crypto.randomUUID(),
      listId: targetList.id,
      remoteId: null,
      remoteListId: targetList.remoteId || null,
      title: title.slice(0, 200),
      body: String(input?.body || '').trim(),
      status: input?.status === 'completed' ? 'completed' : 'notStarted',
      importance: input?.importance === 'high' ? 'high' : 'normal',
      dueDate: input?.dueDate || null,
      myDay: Boolean(input?.myDay),
      steps: Array.isArray(input?.steps)
        ? input.steps.map((s) => ({
            id: crypto.randomUUID(),
            title: String(typeof s === 'string' ? s : s.title || '').trim(),
            completed: Boolean(s?.completed),
            remoteId: null,
          })).filter((s) => s.title)
        : [],
      sourceBookmarkId: input?.sourceBookmarkId || null,
      sourceUrl: input?.sourceUrl || '',
      sourcePlatform: input?.sourcePlatform || null,
      createdAt: now,
      updatedAt: now,
      syncedAt: null,
    };

    if (this.state.msAuth.connected && targetList.remoteId) {
      try {
        const created = await this.graphFetch(
          `/me/todo/lists/${encodeURIComponent(targetList.remoteId)}/tasks`,
          {
            method: 'POST',
            body: JSON.stringify(this.#toGraphTaskPayload(task)),
          }
        );
        if (created?.id) {
          task.remoteId = created.id;
          task.remoteListId = targetList.remoteId;
          task.syncedAt = new Date().toISOString();
          // Push steps if any
          for (const step of task.steps) {
            try {
              const createdStep = await this.graphFetch(
                `/me/todo/lists/${encodeURIComponent(targetList.remoteId)}/tasks/${encodeURIComponent(created.id)}/checklistItems`,
                {
                  method: 'POST',
                  body: JSON.stringify({ displayName: step.title, isChecked: step.completed }),
                }
              );
              if (createdStep?.id) step.remoteId = createdStep.id;
            } catch {
              // ignore step failure
            }
          }
        }
      } catch (err) {
        this.state.msAuth.lastError = err?.message || '';
      }
    }

    this.state.tasks.unshift(task);
    await this.save();
    return task;
  }

  async updateTask(id, patch) {
    const idx = this.state.tasks.findIndex((t) => t.id === id);
    if (idx === -1) return null;

    const current = this.state.tasks[idx];
    const updated = {
      ...current,
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };

    if (this.state.msAuth.connected && updated.remoteId && updated.remoteListId) {
      try {
        await this.graphFetch(
          `/me/todo/lists/${encodeURIComponent(updated.remoteListId)}/tasks/${encodeURIComponent(updated.remoteId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify(this.#toGraphTaskPayload(updated)),
          }
        );
        updated.syncedAt = new Date().toISOString();
      } catch (err) {
        this.state.msAuth.lastError = err?.message || '';
      }
    }

    this.state.tasks[idx] = updated;
    await this.save();
    return updated;
  }

  async deleteTask(id) {
    const task = this.state.tasks.find((t) => t.id === id);
    if (!task) return false;

    if (this.state.msAuth.connected && task.remoteId && task.remoteListId) {
      try {
        await this.graphFetch(
          `/me/todo/lists/${encodeURIComponent(task.remoteListId)}/tasks/${encodeURIComponent(task.remoteId)}`,
          { method: 'DELETE' }
        );
      } catch {
        // ignore remote delete error
      }
    }

    this.state.tasks = this.state.tasks.filter((t) => t.id !== id);
    await this.save();
    return true;
  }
}

export const todoManager = new TodoManager();
