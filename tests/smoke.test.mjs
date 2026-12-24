import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';

import { registerCurioRoutes } from '../server/curio/routes.js';
import { buildStats } from '../server/curio/routes/helpers.js';
import { registerWorkspaceRoutes } from '../server/routes/workspaces.mjs';
import { registerFileRoutes } from '../server/routes/files.mjs';
import { registerRemoteRoutes } from '../server/routes/remotes.mjs';
import { registerSystemRoutes } from '../server/routes/system.mjs';

function collectRegisteredRoutes(app) {
  const routes = [];
  const stack = app.router?.stack || app._router?.stack || [];
  for (const layer of stack) {
    if (layer.route?.path) {
      const methods = Object.keys(layer.route.methods || {}).map((m) => m.toUpperCase());
      routes.push({ path: layer.route.path, methods });
    }
  }
  return routes;
}

test('DeskCraft 与 Curio 全部模块化路由可正常挂载', () => {
  const app = express();
  registerCurioRoutes(app);
  registerWorkspaceRoutes(app);
  registerFileRoutes(app);
  registerRemoteRoutes(app);
  registerSystemRoutes(app);

  const routes = collectRegisteredRoutes(app);
  const paths = new Set(routes.map((r) => r.path));

  // 云端可迁移域核心路由
  for (const expected of [
    '/api/health',
    '/api/bookmarks',
    '/api/bookmarks/:id',
    '/api/bookmarks/bulk-update',
    '/api/todo',
    '/api/stickies',
    '/api/mdnotes',
    '/api/events',
    '/api/settings',
    '/api/tasks/active',
  ]) {
    assert.ok(paths.has(expected), `缺少核心路由: ${expected}`);
  }

  // 本机能力域核心路由
  for (const expected of [
    '/api/sync/status',
    '/api/browser-folders/:browser/tree',
    '/api/browser-folders/unify',
    '/api/curio/preview',
    '/api/image-proxy',
  ]) {
    assert.ok(paths.has(expected), `缺少本机能力路由: ${expected}`);
  }
});

test('buildStats 正确聚合分类、健康状态、双端来源与标签统计', () => {
  const sample = [
    {
      id: '1',
      url: 'https://github.com/example/a',
      category: '开发与工程',
      healthStatus: 'live',
      sources: ['chrome', 'edge'],
      favorite: true,
      summary: 'ok',
      tags: ['AI', 'GitHub'],
    },
    {
      id: '2',
      url: 'https://www.bilibili.com/video/BV1xx',
      category: '影音与视觉',
      healthStatus: 'dead',
      sources: ['chrome'],
      favorite: false,
      summary: '',
      needsSourceCleanup: true,
      tags: ['AI'],
    },
  ];

  const stats = buildStats(sample, ['开发与工程', '影音与视觉']);
  assert.equal(stats.total, 2);
  assert.equal(stats.favorites, 1);
  assert.equal(stats.unsummarized, 1);
  assert.equal(stats.needsCleanup, 1);
  assert.equal(stats.bySource.chrome, 2);
  assert.equal(stats.bySource.edge, 1);
  assert.equal(stats.bySource.both, 1);
  assert.equal(stats.byHealth.live, 1);
  assert.equal(stats.byHealth.dead, 1);
  assert.equal(stats.topTags[0].name, 'AI');
  assert.equal(stats.topTags[0].count, 2);
});
