import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
const STICKIES_FILE = path.join(DATA_DIR, 'stickies.json');
const MDNOTES_FILE = path.join(DATA_DIR, 'mdnotes.json');
const EVENTS_FILE = path.join(DATA_DIR, 'events.json');

function todayOffset(days = 0) {
  const d = new Date(Date.now() + days * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function createInitialStickies() {
  const now = new Date().toISOString();
  return [
    {
      id: 'sticky-1',
      title: '随手灵感便签',
      content:
        '把碎片想法、临时账号备忘、灵光一现的选题随手记在这里。\n\n支持一键置顶、换柔和底色，也可以随时升级成正式 Markdown 长笔记或转为 To Do 计划。',
      color: 'white',
      pinned: true,
      tags: ['使用提示'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sticky-2',
      title: '本周想看的收藏主题',
      content: '1. 整理 B站与小红书里的设计参考\n2. 复盘 Gemini 里的技术方案对话\n3. 清理一次 404 失效书签',
      color: 'sky',
      pinned: false,
      tags: ['清单'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sticky-3',
      title: '配色与排版备忘',
      content: '主画布 #FAFAFA，纯白卡片 #FFFFFF，强调色 #2563EB。\n克制留白，信息分层清晰。',
      color: 'sage',
      pinned: false,
      tags: ['设计'],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function createInitialMdNotes() {
  const now = new Date().toISOString();
  return [
    {
      id: 'md-welcome',
      title: '欢迎使用 Curio Markdown 笔记',
      folder: '默认笔记',
      tags: ['指南', 'Markdown'],
      pinned: true,
      sourceBookmarkId: null,
      sourceUrl: '',
      content: `# 欢迎使用 Curio Markdown 笔记

你可以在这里沉淀深度思考、技术文档、读书笔记，或者在 **知识画廊** 中把任意书签与 AI 对话一键转存到这里继续编辑。

## 支持的常用语法

- **粗体**、*斜体*、~~删除线~~ 与 \`行内代码\`
- 点击预览区的复选框可直接勾选进度：
  - [x] 连接 Chrome & Edge 书签收藏夹
  - [x] 接入 B站 / 小红书 / 抖音与 4 大 AI 平台
  - [ ] 连接 Microsoft To Do 同步日常计划

> 提示：右上角可以自由切换「纯编辑 / 分栏预览 / 纯阅读」三种视图，并随时导出标准 \`.md\` 文件。

\`\`\`js
// 支持代码块高亮排版
const workflow = ['收藏', '提炼概要', '沉淀笔记', '加入计划'];
console.log(workflow.join(' -> '));
\`\`\`

| 模块 | 核心作用 |
| --- | --- |
| 知识画廊 | 聚合多平台书签、收藏与 AI 对话 |
| 便签 & MD 笔记 | 轻量速记与结构化深度写作 |
| 计划 & 日历 | 将灵感落地为每日可执行日程 |
`,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function createInitialEvents() {
  const now = new Date().toISOString();
  return [
    {
      id: 'evt-1',
      title: '每周书签与 AI 知识复盘',
      date: todayOffset(0),
      startTime: '20:30',
      endTime: '21:00',
      allDay: false,
      color: 'blue',
      location: 'Curio 工作台',
      notes: '回顾本周收藏的重点文章与 AI 对话，挑选 2~3 条转为下周计划。',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'evt-2',
      title: '深度阅读与笔记整理',
      date: todayOffset(1),
      startTime: '10:00',
      endTime: '11:30',
      allDay: false,
      color: 'emerald',
      location: '',
      notes: '整理重点灵感并输出 Markdown 总结。',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

let writeQueue = Promise.resolve();

async function atomicWrite(filePath, data) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, filePath);
}

function enqueue(fn) {
  writeQueue = writeQueue.then(fn, fn);
  return writeQueue;
}

class WorkspaceStore {
  constructor() {
    this.stickies = [];
    this.mdNotes = [];
    this.events = [];
    this.loaded = false;
  }

  async init() {
    if (this.loaded) return;
    await fs.mkdir(DATA_DIR, { recursive: true });

    try {
      const raw = await fs.readFile(STICKIES_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      this.stickies = Array.isArray(parsed) ? parsed : createInitialStickies();
    } catch {
      this.stickies = createInitialStickies();
      await atomicWrite(STICKIES_FILE, this.stickies);
    }

    try {
      const raw = await fs.readFile(MDNOTES_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      this.mdNotes = Array.isArray(parsed) ? parsed : createInitialMdNotes();
    } catch {
      this.mdNotes = createInitialMdNotes();
      await atomicWrite(MDNOTES_FILE, this.mdNotes);
    }

    try {
      const raw = await fs.readFile(EVENTS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      this.events = Array.isArray(parsed) ? parsed : createInitialEvents();
    } catch {
      this.events = createInitialEvents();
      await atomicWrite(EVENTS_FILE, this.events);
    }

    this.loaded = true;
  }

  // ---- Stickies ----
  getStickies() {
    return this.stickies;
  }

  async createSticky(input = {}) {
    const now = new Date().toISOString();
    const record = {
      id: crypto.randomUUID(),
      title: String(input.title || '').trim(),
      content: String(input.content || ''),
      color: input.color || 'white',
      pinned: Boolean(input.pinned),
      tags: Array.isArray(input.tags) ? input.tags.filter(Boolean) : [],
      createdAt: now,
      updatedAt: now,
    };
    this.stickies.unshift(record);
    await enqueue(() => atomicWrite(STICKIES_FILE, [...this.stickies]));
    return record;
  }

  async updateSticky(id, patch = {}) {
    const idx = this.stickies.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    const updated = {
      ...this.stickies[idx],
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    this.stickies[idx] = updated;
    await enqueue(() => atomicWrite(STICKIES_FILE, [...this.stickies]));
    return updated;
  }

  async deleteSticky(id) {
    const prev = this.stickies.length;
    this.stickies = this.stickies.filter((s) => s.id !== id);
    if (this.stickies.length === prev) return false;
    await enqueue(() => atomicWrite(STICKIES_FILE, [...this.stickies]));
    return true;
  }

  // ---- Markdown Notes ----
  getMdNotes() {
    return this.mdNotes;
  }

  async createMdNote(input = {}) {
    const now = new Date().toISOString();
    const record = {
      id: crypto.randomUUID(),
      title: String(input.title || '未命名笔记').trim() || '未命名笔记',
      folder: String(input.folder || '默认笔记').trim() || '默认笔记',
      tags: Array.isArray(input.tags) ? input.tags.filter(Boolean) : [],
      pinned: Boolean(input.pinned),
      content: String(input.content || ''),
      sourceBookmarkId: input.sourceBookmarkId || null,
      sourceUrl: input.sourceUrl || '',
      createdAt: now,
      updatedAt: now,
    };
    this.mdNotes.unshift(record);
    await enqueue(() => atomicWrite(MDNOTES_FILE, [...this.mdNotes]));
    return record;
  }

  async updateMdNote(id, patch = {}) {
    const idx = this.mdNotes.findIndex((n) => n.id === id);
    if (idx === -1) return null;
    const updated = {
      ...this.mdNotes[idx],
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    this.mdNotes[idx] = updated;
    await enqueue(() => atomicWrite(MDNOTES_FILE, [...this.mdNotes]));
    return updated;
  }

  async deleteMdNote(id) {
    const prev = this.mdNotes.length;
    this.mdNotes = this.mdNotes.filter((n) => n.id !== id);
    if (this.mdNotes.length === prev) return false;
    await enqueue(() => atomicWrite(MDNOTES_FILE, [...this.mdNotes]));
    return true;
  }

  // ---- Calendar Events ----
  getEvents() {
    return this.events;
  }

  async createEvent(input = {}) {
    const title = String(input.title || '').trim();
    if (!title) throw new Error('请输入日程标题');
    const date = String(input.date || todayOffset(0)).slice(0, 10);
    const now = new Date().toISOString();
    const record = {
      id: crypto.randomUUID(),
      title: title.slice(0, 160),
      date,
      startTime: input.allDay ? '' : String(input.startTime || '09:00'),
      endTime: input.allDay ? '' : String(input.endTime || '10:00'),
      allDay: Boolean(input.allDay),
      color: input.color || 'blue',
      location: String(input.location || '').trim(),
      notes: String(input.notes || '').trim(),
      createdAt: now,
      updatedAt: now,
    };
    this.events.push(record);
    await enqueue(() => atomicWrite(EVENTS_FILE, [...this.events]));
    return record;
  }

  async updateEvent(id, patch = {}) {
    const idx = this.events.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    const updated = {
      ...this.events[idx],
      ...patch,
      id,
      updatedAt: new Date().toISOString(),
    };
    this.events[idx] = updated;
    await enqueue(() => atomicWrite(EVENTS_FILE, [...this.events]));
    return updated;
  }

  async deleteEvent(id) {
    const prev = this.events.length;
    this.events = this.events.filter((e) => e.id !== id);
    if (this.events.length === prev) return false;
    await enqueue(() => atomicWrite(EVENTS_FILE, [...this.events]));
    return true;
  }

  exportIcs() {
    const esc = (s = '') =>
      String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Curio//Personal Calendar//CN',
      'CALSCALE:GREGORIAN',
    ];

    for (const evt of this.events) {
      const ymd = String(evt.date || '').replace(/-/g, '');
      if (!/^\d{8}$/.test(ymd)) continue;
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${evt.id}@curio.local`);
      lines.push(`SUMMARY:${esc(evt.title)}`);
      if (evt.allDay || !evt.startTime) {
        lines.push(`DTSTART;VALUE=DATE:${ymd}`);
      } else {
        const st = evt.startTime.replace(':', '') + '00';
        const et = (evt.endTime || evt.startTime).replace(':', '') + '00';
        lines.push(`DTSTART:${ymd}T${st}`);
        lines.push(`DTEND:${ymd}T${et}`);
      }
      if (evt.location) lines.push(`LOCATION:${esc(evt.location)}`);
      if (evt.notes) lines.push(`DESCRIPTION:${esc(evt.notes)}`);
      lines.push('END:VEVENT');
    }

    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }
}

export const workspaceStore = new WorkspaceStore();
