# 拾境 DeskCraft + Curio 统一桌面工作台

单入口整合**本地桌面空间管理（DeskCraft）**、**个人效率/画廊中枢（Curio）**与**零依赖跨机远程协同节点（Remote Agent）**的全栈桌面工作台。

## 核心能力
- **原生桌面级文件管理**：鼠标左键框选多选、Ctrl/Shift 多选、`Ctrl+C/X/V/A` 复制剪切粘贴、`Delete` 移入 Windows 回收站、`F2` 重命名、拖拽移入文件夹、四档视图（大图标 / 中图标 / 小图标 / 详细列表）。
- **零改动虚拟整理模式**：在软件内按语义/AI 创建虚拟收纳盒与跨盒拖拽，**不移动磁盘真实文件，保持 Windows 原桌面布局不变**；物理整理支持一键撤回。
- **全格式内置工作台**：左键即时预览、双击在线编辑（文本/代码/Markdown/JSON/HTML、Word `.docx`、Excel `.xlsx/.xls/.csv`、图片 Canvas 标注、竖屏自适应可拖进度条视频播放器）。
- **本地软件与系统进程管理**：已装软件快速启动/卸载/分组管理，运行进程实时 CPU/内存监控与管理。
- **跨机协同节点 (`remote-agent/`)**：基于 Tailscale 的一键部署与热推送自更新、双向剪贴板同步、原生 SMB 3.1.1 极速整盘共享挂载、内置 WebDAV 兜底与 WPF 现代化托盘弹窗。

## 目录结构
```text
.
├─ server/                      # Express 后端服务（端口 3001）
│  ├─ index.mjs                 # 应用装配与启动入口
│  ├─ routes/                   # 按域拆分的 Express 路由（workspaces / files / remotes / system）
│  ├─ services/files/           # 文件分类、并行扫描与缓存、流媒体与文件操作、整理推演
│  ├─ files.mjs                 # 文件服务兼容聚合导出
│  ├─ office.mjs / software.mjs / processes.mjs / remote.mjs / store.mjs
│  └─ curio/                    # Curio 效率与画廊后端模块
├─ src/                         # React + TypeScript + Vite 前端（端口 5173）
│  ├─ UnifiedPortal.tsx         # 效率 / 桌面 / 画廊懒加载保活统一门户
│  ├─ App.tsx                   # DeskCraft 桌面工作台主装配
│  ├─ hooks/                    # 桌面剪贴板与快捷键、框选多选等复用 Hook
│  ├─ components/
│  │  ├─ files/                 # 右键菜单、底部多选操作栏、网格/收纳盒视图
│  │  ├─ workbench/             # 视频播放器、图片标注、表格编辑器、文本/Word 编辑器
│  │  └─ modals/                # 新建文件、添加目录、整理方案、远程终端等弹窗
│  └─ curio/                    # Curio 前端模块
├─ remote-agent/                # 零依赖跨机协同节点（端口 3848，平铺 .mjs 以兼容热同步）
│  ├─ deskcraft-agent.mjs       # 远程节点服务入口
│  ├─ agent-fs.mjs              # 固定盘统计、目录扫描、深搜、分类、流式读取
│  ├─ agent-panel-api.mjs       # /panel-api/* 本地托盘与网页面板接口
│  ├─ agent-remote-api.mjs      # /agent/* 跨机认证协议与自更新接口
│  ├─ smb-mount.mjs / webdav.mjs / deploy-sync.mjs / clipboard-sync.mjs / terminal-engine.mjs
│  └─ tray-host.ps1 / panel-html.mjs / 启动远程节点（托盘后台）.bat / 静默启动（无黑框）.vbs
└─ extension/                   # 浏览器书签同步扩展
```

## 快速启动
```bash
# 安装依赖
npm install

# 启动前后端开发服务（Web: http://localhost:5173  API: http://127.0.0.1:3001）
npm run dev

# 生产构建校验
npm run build
```
