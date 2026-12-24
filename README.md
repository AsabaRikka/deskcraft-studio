# 拾境 DeskCraft + Curio 统一桌面工作台

单入口整合**本地桌面空间管理（DeskCraft）**、**个人效率/画廊中枢（Curio）**与**零依赖跨机远程协同节点（Remote Agent）**的全栈桌面工作台。

## 核心能力
- **原生桌面级文件管理**：鼠标左键框选多选、Ctrl/Shift 多选、`Ctrl+C/X/V/A` 复制剪切粘贴、`Delete` 移入 Windows 回收站、`F2` 重命名、拖拽移入文件夹、四档视图（大图标 / 中图标 / 小图标 / 详细列表）。
- **零改动虚拟整理模式**：在软件内按语义/AI 创建虚拟收纳盒与跨盒拖拽，**不移动磁盘真实文件，保持 Windows 原桌面布局不变**；物理整理支持一键撤回。
- **全格式内置工作台**：左键即时预览、双击在线编辑（文本/代码/Markdown/JSON/HTML、Word `.docx`、Excel `.xlsx/.xls/.csv`、图片 Canvas 标注、竖屏自适应可拖进度条视频播放器）。
- **本地软件与系统进程管理**：已装软件快速启动/卸载/分组管理，运行进程实时 CPU/内存监控与管理。
- **Curio 效率中枢与知识画廊**：聚合待办计划（支持 Microsoft To Do 同步）、便签、Markdown 笔记、日程日历，以及 Chrome/Edge 双端书签统一、真实收藏夹直改（自动备份还原）与网页瀑布流预览。
- **跨机协同节点 (`remote-agent/`)**：基于 Tailscale 的一键部署与热推送自更新、原生 SMB 3.1.1 极速整盘共享挂载、双向 OpenSSH 交互终端、内置 WebDAV 兜底与 WPF 托盘面板。

## 目录结构
```text
.
├─ server/                      # Express 后端服务（端口 3001）
│  ├─ index.mjs                 # 应用装配与启动入口
│  ├─ routes/                   # DeskCraft 域路由（workspaces / files / remotes / system）
│  ├─ services/files/           # 文件分类、并行扫描与缓存、流媒体与文件操作、整理推演
│  ├─ files.mjs / office.mjs / software.mjs / processes.mjs / remote.mjs / store.mjs
│  └─ curio/                    # Curio 效率与画廊后端模块
│     ├─ routes.js              # Curio 服务初始化与路由总入口
│     ├─ routes/                # 按域拆分的子路由（bookmarks / efficiency / connectorsAndTasks / browserSync / previews / helpers）
│     └─ store.js / workspaceStore.js / todo.js / browserSync.js / browserFolders.js / preview.js / ai.js ...
├─ src/                         # React + TypeScript + Vite 前端（端口 5173）
│  ├─ UnifiedPortal.tsx         # 效率 / 桌面 / 画廊懒加载保活统一门户
│  ├─ App.tsx                   # DeskCraft 桌面工作台主装配
│  ├─ hooks/                    # 数据加载、业务操作、桌面剪贴板、框选多选等复用 Hook
│  ├─ components/
│  │  ├─ layout/                # Sidebar / TopBar / SuiteSwitcher / ToastHost
│  │  ├─ files/                 # 网格、收纳盒、右键菜单、多选操作栏、属性抽屉、深搜、空间分布
│  │  ├─ system/                # 软件中心、系统进程监控
│  │  ├─ workbench/             # 全格式预览与在线编辑工作台
│  │  └─ modals/                # 新建文件、添加目录、整理方案、远程终端、命令面板
│  └─ curio/                    # Curio 前端模块
│     ├─ App.jsx                # Curio 门户主装配
│     ├─ hooks/                 # useCurioData / useCurioFilters / useCurioActions
│     └─ components/{layout,gallery,browser,efficiency,modals}/
├─ remote-agent/                # 零依赖跨机协同节点（端口 3848，平铺 .mjs 以兼容热同步）
├─ extension/                   # 浏览器书签实时同步扩展
├─ tests/                       # Node 内置冒烟测试（node --test）
└─ AGENTS.md                    # 项目命令、目录职责与开发边界
```

## 快速启动与验证
```bash
# 安装依赖
npm install

# 启动前后端开发服务（Web: http://localhost:5173  API: http://127.0.0.1:3001）
npm run dev

# 生产构建校验（TypeScript + Vite）
npm run build

# 运行路由与核心逻辑冒烟测试
node --test tests/smoke.test.mjs
```
