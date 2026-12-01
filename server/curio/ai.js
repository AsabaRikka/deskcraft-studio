import { DEFAULT_CATEGORIES, extractDomain } from './store.js';

const CATEGORY_RULES = [
  {
    category: '设计灵感',
    domains: [
      'cosmos.so', 'are.na', 'dribbble.com', 'behance.net', 'awwwards.com', 'figma.com',
      'pinterest.com', 'mobbin.com', 'layers.to', 'read.cv', 'phosphoricons.com', 'unsplash.com',
      'fontshare.com', 'fonts.google.com', 'framer.com', 'godly.website', 'siteinspire.com',
      'curated.design', 'refero.design', 'typewolf.com', 'coolors.co',
    ],
    keywords: [
      'design', 'ui', 'ux', 'icon', 'font', 'typography', 'color', 'palette', 'figma', 'moodboard',
      'portfolio', 'gallery', 'illustration', 'aesthetic', 'brand', 'css gallery',
      '设计', '灵感', '排版', '字体', '配色', '图标', '画廊', '美学', '交互', '原型', '视觉',
    ],
    defaultTags: ['设计', '视觉灵感'],
  },
  {
    category: 'AI 与前沿',
    domains: [
      'openai.com', 'anthropic.com', 'deepseek.com', 'huggingface.co', 'replicate.com',
      'perplexity.ai', 'claude.ai', 'chatgpt.com', 'midjourney.com', 'ollama.com',
      'siliconflow.cn', 'arxiv.org', 'poe.com', 'groq.com', 'cohere.com', 'mistral.ai',
      'cursor.com', 'v0.dev', 'notebooklm.google.com',
    ],
    keywords: [
      'ai', 'llm', 'gpt', 'claude', 'gemini', 'deepseek', 'prompt', 'agent', 'rag', 'transformer',
      'diffusion', 'machine learning', 'neural', 'model', 'inference', 'ollama', 'mcp',
      '大模型', '人工智能', '提示词', '智能体', '推理', '微调', '生成式',
    ],
    defaultTags: ['AI', '大模型'],
  },
  {
    category: '开发与工程',
    domains: [
      'github.com', 'gitlab.com', 'stackoverflow.com', 'npmjs.com', 'developer.mozilla.org',
      'mdn.io', 'react.dev', 'vuejs.org', 'nextjs.org', 'vite.dev', 'vitejs.dev', 'tailwindcss.com',
      'nodejs.org', 'typescriptlang.org', 'rust-lang.org', 'go.dev', 'python.org', 'vercel.com',
      'cloudflare.com', 'supabase.com', 'docker.com', 'juejin.cn', 'segmentfault.com', 'v2ex.com',
      'hackernews', 'news.ycombinator.com', 'web.dev',
    ],
    keywords: [
      'code', 'developer', 'api', 'sdk', 'react', 'vue', 'node', 'javascript', 'typescript',
      'python', 'rust', 'golang', 'docker', 'kubernetes', 'database', 'sql', 'git', 'open source',
      'docs', 'documentation', 'framework', 'library', 'frontend', 'backend', 'algorithm',
      '开发', '代码', '前端', '后端', '架构', '文档', '开源', '接口', '数据库', '编程', '工程',
    ],
    defaultTags: ['开发', '技术文档'],
  },
  {
    category: '效率工具',
    domains: [
      'raycast.com', 'notion.so', 'obsidian.md', 'linear.app', 'excalidraw.com', 'miro.com',
      'raindrop.io', 'todoist.com', 'airtable.com', 'feishu.cn', 'yuque.com', 'flomoapp.com',
      'cron.com', 'loom.com', 'cal.com', 'zapier.com', 'make.com', 'canva.com', 'tinypng.com',
      'squoosh.app', 'remove.bg', 'transform.tools',
    ],
    keywords: [
      'productivity', 'workflow', 'tool', 'utility', 'workspace', 'note', 'notes', 'whiteboard',
      'calendar', 'task', 'automation', 'converter', 'launcher', 'bookmark', 'clipper', 'editor',
      '效率', '工具', '白板', '笔记', '待办', '工作流', '自动化', '转换', '在线工具',
    ],
    defaultTags: ['效率工具', '工作流'],
  },
  {
    category: '影音与视觉',
    domains: [
      'youtube.com', 'youtu.be', 'bilibili.com', 'vimeo.com', 'mubi.com', 'spotify.com',
      'music.apple.com', 'soundcloud.com', 'netflix.com', 'douban.com', 'letterboxd.com',
      'xiaoyuzhoufm.com', 'podcast', 'twitch.tv',
    ],
    keywords: [
      'video', 'film', 'movie', 'cinema', 'music', 'podcast', 'audio', 'album', 'soundtrack',
      'streaming', 'trailer', 'documentary', 'photography', 'photo',
      '视频', '电影', '影评', '音乐', '播客', '纪录片', '摄影', '影音', '歌单',
    ],
    defaultTags: ['影音', '媒体'],
  },
  {
    category: '阅读与文章',
    domains: [
      'medium.com', 'substack.com', 'paulgraham.com', 'stratechery.com', 'waitbutwhy.com',
      'fs.blog', 'aeon.co', 'newyorker.com', 'theatlantic.com', 'wired.com', 'theverge.com',
      '36kr.com', 'sspai.com', 'ruanyifeng.com', 'zhihu.com', 'wikipedia.org',
    ],
    keywords: [
      'essay', 'article', 'blog', 'newsletter', 'book', 'reading', 'guide', 'manifesto',
      'opinion', 'analysis', 'method', 'thinking', 'history', 'philosophy', 'interview',
      '文章', '博客', '长文', '深度', '思考', '方法论', '专栏', '书评', '阅读',
    ],
    defaultTags: ['深度阅读', '文章'],
  },
];

function extractLocalTags(text, domain, originalFolder, matchedKeywords) {
  const tags = new Set();
  for (const kw of matchedKeywords.slice(0, 2)) {
    if (kw.length >= 2 && kw.length <= 12) {
      tags.add(kw.length <= 4 && /^[a-z]+$/.test(kw) ? kw.toUpperCase() : kw);
    }
  }
  if (originalFolder) {
    const lastSeg = originalFolder.split('/').pop()?.trim();
    if (lastSeg && lastSeg.length <= 10) tags.add(lastSeg);
  }
  if (domain && tags.size < 3) {
    const brand = domain.split('.')[0];
    if (brand && brand.length >= 2 && brand.length <= 14 && !/^(www|docs|app|blog|m)$/.test(brand)) {
      tags.add(brand);
    }
  }
  return [...tags].slice(0, 4);
}

/**
 * Local heuristic classifier & extractive summarizer (used when no API key is configured)
 */
export function localAnalyzeBookmark(bookmark, allowedCategories = DEFAULT_CATEGORIES) {
  const domain = extractDomain(bookmark.url).toLowerCase();
  const haystack = [
    bookmark.title,
    bookmark.description,
    bookmark.originalFolder,
    bookmark.siteName,
    domain,
    (bookmark.excerpt || '').slice(0, 600),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  let bestCategory = allowedCategories.includes('生活与收藏')
    ? '生活与收藏'
    : (allowedCategories[0] || '未分类');
  let bestScore = 0;
  let matchedKeywords = [];

  for (const rule of CATEGORY_RULES) {
    if (!allowedCategories.includes(rule.category)) continue;
    let score = 0;
    const hits = [];

    for (const d of rule.domains) {
      if (domain === d || domain.endsWith(`.${d}`) || domain.includes(d)) {
        score += 10;
      }
    }

    for (const kw of rule.keywords) {
      if (haystack.includes(kw.toLowerCase())) {
        score += 2;
        hits.push(kw);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestCategory = rule.category;
      matchedKeywords = hits;
    }
  }

  // Build concise summary (chat-aware and media-aware)
  const cleanDesc = (bookmark.description || '').replace(/\s+/g, ' ').trim();
  const messages = Array.isArray(bookmark.messages) ? bookmark.messages : [];
  const excerptLines = (bookmark.excerpt || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 16);

  let summary = '';
  const highlights = [];

  if (bookmark.itemType === 'chat' && messages.length > 0) {
    const firstUser = messages.find((m) => m.role === 'user')?.text?.replace(/\s+/g, ' ').trim() || '';
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant')?.text?.replace(/\s+/g, ' ').trim() || '';
    if (firstUser && lastAssistant) {
      const qShort = firstUser.length > 36 ? `${firstUser.slice(0, 34)}…` : firstUser;
      const aShort = lastAssistant.length > 76 ? `${lastAssistant.slice(0, 74)}…` : lastAssistant;
      summary = `围绕「${qShort}」展开的对话：${aShort}`;
    } else {
      const base = firstUser || lastAssistant;
      summary = base.length > 115 ? `${base.slice(0, 113)}…` : base;
    }

    const userPrompts = messages.filter((m) => m.role === 'user').slice(0, 3);
    for (const p of userPrompts) {
      const txt = p.text.replace(/\s+/g, ' ').trim();
      if (txt) highlights.push(`提问：${txt.length > 36 ? `${txt.slice(0, 34)}…` : txt}`);
    }
  } else if (cleanDesc.length >= 18) {
    summary = cleanDesc.length > 120 ? `${cleanDesc.slice(0, 118)}…` : cleanDesc;
  } else if (excerptLines.length > 0) {
    const first = excerptLines[0];
    summary = first.length > 120 ? `${first.slice(0, 118)}…` : first;
  } else if (bookmark.author) {
    summary = `${bookmark.siteName || domain} 创作者「${bookmark.author}」的作品：${bookmark.title || domain}。`;
  } else {
    summary = `来自 ${bookmark.siteName || domain} 的${bookmark.itemType === 'chat' ? 'AI 对话记录' : '收藏'}「${bookmark.title || domain}」，已归类至「${bestCategory}」。`;
  }

  if (highlights.length === 0) {
    for (const line of excerptLines.slice(0, 3)) {
      const clipped = line.length > 48 ? `${line.slice(0, 46)}…` : line;
      if (clipped !== summary && !highlights.includes(clipped)) {
        highlights.push(clipped);
      }
    }
  }
  if (highlights.length === 0 && bookmark.author) {
    highlights.push(`创作者：${bookmark.author}`);
  }
  if (highlights.length === 0 && (bookmark.collectionName || bookmark.originalFolder)) {
    highlights.push(`原收藏夹：${bookmark.collectionName || bookmark.originalFolder}`);
  }
  if (highlights.length === 0) {
    highlights.push(`来源域名：${domain || '未知'}`);
  }

  const ruleObj = CATEGORY_RULES.find((r) => r.category === bestCategory);
  let tags = extractLocalTags(haystack, domain, bookmark.originalFolder, matchedKeywords);
  if (tags.length === 0 && ruleObj) {
    tags = [...ruleObj.defaultTags];
  }

  return {
    summary,
    highlights: highlights.slice(0, 3),
    category: bestCategory,
    tags,
    aiGenerated: false,
  };
}

function extractJsonBlock(text) {
  const trimmed = String(text || '').trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown code fences if present
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      return JSON.parse(fenced[1].trim());
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('AI 返回内容不是有效的 JSON');
  }
}

export async function aiAnalyzeBookmark(bookmark, settings) {
  const categories = settings.categories?.length ? settings.categories : DEFAULT_CATEGORIES;

  if (!settings.aiEnabled || !settings.apiKey || !settings.apiBaseUrl) {
    return localAnalyzeBookmark(bookmark, categories);
  }

  const isChat = bookmark.itemType === 'chat' || (Array.isArray(bookmark.messages) && bookmark.messages.length > 0);
  const endpoint = `${settings.apiBaseUrl.replace(/\/+$/, '')}/chat/completions`;
  const systemPrompt = [
    isChat
      ? '你是一个极简、高品味的个人 AI 对话知识提炼助手。'
      : '你是一个极简、高品味的个人书签与多平台收藏策展助手。',
    '根据提供的信息，输出严格的 JSON 对象（不要输出任何额外说明），字段如下：',
    isChat
      ? '- "summary": 字符串，45~90 字的中文核心结论概要，直接提炼这段对话讨论了什么问题、得出了什么关键方案或结论。'
      : '- "summary": 字符串，40~85 字的中文精炼概要，直击这个内容是什么、有什么核心价值，不要套话（不要写"该网站是一个..."）。',
    '- "highlights": 字符串数组，2~3 条核心看点或知识点，每条不超过 24 字。',
    `- "category": 字符串，必须严格从以下分类中选择最合适的一个：${JSON.stringify(categories)}。`,
    '- "tags": 字符串数组，2~4 个精准短标签（中英文皆可，不含 # 号）。',
  ].join('\n');

  const userPayload = {
    url: bookmark.url,
    title: bookmark.title,
    platform: bookmark.platform || bookmark.siteName,
    itemType: bookmark.itemType || 'bookmark',
    author: bookmark.author || '',
    originalFolder: bookmark.collectionName || bookmark.originalFolder || '',
    description: bookmark.description || '',
    excerpt: (bookmark.excerpt || '').slice(0, 2400),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: settings.model || 'deepseek-chat',
        temperature: 0.3,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: JSON.stringify(userPayload) },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`AI 接口错误 (${res.status}): ${errText.slice(0, 160)}`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('AI 接口未返回有效文本');
    }

    const parsed = extractJsonBlock(content);
    const chosenCategory = categories.includes(parsed.category)
      ? parsed.category
      : localAnalyzeBookmark(bookmark, categories).category;

    const tags = Array.isArray(parsed.tags)
      ? parsed.tags.map((t) => String(t).replace(/^#/, '').trim()).filter(Boolean).slice(0, 5)
      : [];

    const highlights = Array.isArray(parsed.highlights)
      ? parsed.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 3)
      : [];

    return {
      summary: String(parsed.summary || '').trim() || localAnalyzeBookmark(bookmark, categories).summary,
      highlights,
      category: chosenCategory,
      tags,
      aiGenerated: true,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function testAiConnection(settings) {
  if (!settings.apiBaseUrl || !settings.apiKey) {
    throw new Error('请先填写 API Base URL 和 API Key');
  }
  const endpoint = `${settings.apiBaseUrl.replace(/\/+$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: settings.model || 'deepseek-chat',
        max_tokens: 24,
        messages: [{ role: 'user', content: 'Reply with OK' }],
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 180)}`);
    }
    const data = await res.json();
    const reply = data?.choices?.[0]?.message?.content || 'OK';
    return { ok: true, model: data?.model || settings.model, reply: reply.trim() };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Interactive follow-up on any saved bookmark / AI conversation OR extract actionable tasks for To Do
 */
export async function aiFollowupBookmark(bookmark, { question, mode = 'chat' }, settings) {
  const contextLines = [
    `标题：${bookmark.title || ''}`,
    `来源：${bookmark.platform || bookmark.siteName || bookmark.domain || ''}`,
    `链接：${bookmark.url || ''}`,
    bookmark.summary ? `概要：${bookmark.summary}` : '',
    bookmark.description ? `简介：${bookmark.description}` : '',
    bookmark.notes ? `用户备注：${bookmark.notes}` : '',
  ].filter(Boolean);

  const historyMsgs = Array.isArray(bookmark.messages) ? bookmark.messages.slice(-12) : [];
  if (historyMsgs.length > 0) {
    contextLines.push(
      '历史对话节选：\n' +
        historyMsgs
          .map((m) => `${m.role === 'user' ? '用户' : 'AI'}：${String(m.text || '').slice(0, 500)}`)
          .join('\n')
    );
  } else if (bookmark.excerpt) {
    contextLines.push(`正文摘录：\n${String(bookmark.excerpt).slice(0, 1800)}`);
  }

  const contextText = contextLines.join('\n');

  // Local fallback when AI API is not configured
  if (!settings.aiEnabled || !settings.apiKey || !settings.apiBaseUrl) {
    if (mode === 'extract-tasks') {
      const tasks = [];
      const baseTitle = (bookmark.title || bookmark.domain || '该内容').slice(0, 42);
      if (Array.isArray(bookmark.highlights) && bookmark.highlights.length > 0) {
        for (const h of bookmark.highlights.slice(0, 3)) {
          tasks.push({
            title: `跟进要点：${String(h).replace(/^提问：/, '').slice(0, 48)}`,
            body: `来源于「${baseTitle}」\n${bookmark.url}`,
          });
        }
      } else {
        tasks.push({
          title: `${bookmark.itemType === 'chat' ? '复盘并落地对话方案' : '精读并整理笔记'}：${baseTitle}`,
          body: `${bookmark.summary || bookmark.description || ''}\n${bookmark.url}`.trim(),
        });
      }
      return { tasks, aiGenerated: false };
    }

    const answer = [
      `当前处于「本地模式」（尚未在设置页启用大模型 API Key），已为你检索该条目的本地内容：`,
      bookmark.summary ? `• 核心概要：${bookmark.summary}` : null,
      bookmark.highlights?.length ? `• 核心看点：${bookmark.highlights.join('；')}` : null,
      `• 如需针对「${question}」进行深度 AI 续聊与推理，点击左下角「AI 引擎与设置」填入 DeepSeek / OpenAI / 本地 Ollama 即可立刻解锁。`,
    ]
      .filter(Boolean)
      .join('\n');
    return { answer, aiGenerated: false };
  }

  const endpoint = `${settings.apiBaseUrl.replace(/\/+$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35000);

  try {
    const messages =
      mode === 'extract-tasks'
        ? [
            {
              role: 'system',
              content:
                '你是一个极简高效的行动规划助手。根据提供的收藏内容或历史 AI 对话，拆解出 2~4 条具体、可执行、简短的待办任务。严格输出 JSON：{"tasks":[{"title":"不超过36字的可执行动词任务","body":"一句补充说明"}]}，不要输出多余文字。',
            },
            { role: 'user', content: contextText },
          ]
        : [
            {
              role: 'system',
              content:
                '你正在帮助用户在个人知识库 Curio 中，基于已保存的收藏内容或历史 AI 对话继续深入探讨。请结合提供的上下文给出清晰、直接、有条理的中文回答。',
            },
            { role: 'user', content: `【背景资料】\n${contextText}\n\n【我的追问】\n${question}` },
          ];

    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: settings.model || 'deepseek-chat',
        temperature: mode === 'extract-tasks' ? 0.3 : 0.6,
        messages,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`AI 接口错误 (${res.status}): ${errText.slice(0, 160)}`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content?.trim() || '';

    if (mode === 'extract-tasks') {
      const parsed = extractJsonBlock(content);
      const tasks = Array.isArray(parsed.tasks)
        ? parsed.tasks
            .map((t) => ({
              title: String(t.title || '').trim().slice(0, 80),
              body: String(t.body || '').trim(),
            }))
            .filter((t) => t.title)
            .slice(0, 5)
        : [];
      return { tasks, aiGenerated: true };
    }

    return { answer: content || 'AI 未返回内容', aiGenerated: true };
  } finally {
    clearTimeout(timer);
  }
}
