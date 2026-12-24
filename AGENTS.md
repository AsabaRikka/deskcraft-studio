# DeskCraft + Curio (P63) — 项目规范

## 常用命令
- 开发启动：`npm run dev`（Web `http://localhost:5173`，API `http://127.0.0.1:3001`）
- 生产构建：`npm run build`（`tsc -b && vite build`）
- 仅启动后端：`npm run start`
- 冒烟测试：`node --test tests/smoke.test.mjs`

## 目录职责
- `src/`：DeskCraft 桌面空间前端（TSX），按 `components/{layout,files,system,modals,workbench}`、`hooks/`、`api/`、`types/`、`utils/` 分层。
- `src/curio/`：Curio 效率与知识画廊前端（JSX），按 `components/{layout,gallery,browser,efficiency,modals}`、`hooks/`、`api/`、`utils/` 分层。
- `server/`：DeskCraft Express 后端（ESM `.mjs`），按 `routes/` 与 `services/files/` 分层。
- `server/curio/`：Curio 后端，`routes/` 按域拆分（云端可迁移：`bookmarks`/`efficiency`/`connectorsAndTasks`；本机能力：`browserSync`/`previews`）。
- `remote-agent/`：零依赖跨机协同节点（端口 `3848`），保持平铺结构以兼容 `deploy-sync.mjs` 热推送。
- `extension/`：Chrome / Edge 书签实时同步扩展。
- `tests/`：Node 内置 `node:test` 冒烟与回归测试。

## 项目禁区
- 严禁提交或泄露 `remote-agent/agent-config.json`、`.env*`、`data/`、`.deskcraft-data/`、`.harness/`、`sessions_export/`。
- `remote-agent/` 文件清单与 `deploy-sync.mjs` 联动，改动前须核对热同步白名单。
- 虚拟分类与收纳盒操作不得移动用户磁盘真实文件；真实浏览器书签修改前必须自动备份。
