export function renderPanelHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>拾境 DeskCraft · 远程文件节点控制面板</title>
  <style>
    :root {
      --bg: #f4f5f7;
      --card: #ffffff;
      --muted-bg: #f8f9fb;
      --border: rgba(15,23,42,0.09);
      --ink: #0f172a;
      --sub: #475569;
      --faint: #64748b;
      --blue: #2563eb;
      --blue-hover: #1d4ed8;
      --green: #059669;
      --rose: #e11d48;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Microsoft YaHei UI", "PingFang SC", -apple-system, BlinkMacSystemFont, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.5;
    }
    .wrap { max-width: 920px; margin: 0 auto; padding: 28px 20px 60px; }
    .header {
      display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
      margin-bottom: 20px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo {
      width: 42px; height: 42px; border-radius: 13px; background: var(--blue); color: #fff;
      display: grid; place-items: center; font-weight: 800; font-size: 18px;
      box-shadow: 0 8px 20px -8px rgba(37,99,235,0.55);
    }
    h1 { margin: 0; font-size: 19px; letter-spacing: -0.02em; }
    .sub { font-size: 12.5px; color: var(--faint); margin-top: 2px; }
    .pill {
      display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; border-radius: 999px;
      background: rgba(5,150,105,0.1); color: var(--green); font-size: 12px; font-weight: 700;
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--green); }
    .grid { display: grid; grid-template-columns: 1.15fr 0.85fr; gap: 16px; }
    @media (max-width: 780px) { .grid { grid-template-columns: 1fr; } }
    .card {
      background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 20px;
      box-shadow: 0 1px 2px rgba(15,23,42,0.04), 0 10px 26px -16px rgba(15,23,42,0.12);
    }
    .card h2 { margin: 0 0 14px; font-size: 14.5px; display: flex; align-items: center; justify-content: space-between; }
    .field { margin-bottom: 13px; }
    label { display: block; font-size: 12px; font-weight: 600; color: var(--sub); margin-bottom: 5px; }
    input[type="text"], input[type="number"], textarea {
      width: 100%; padding: 9px 12px; border-radius: 10px; border: 1px solid rgba(15,23,42,0.14);
      background: var(--muted-bg); color: var(--ink); font-size: 13px; outline: none;
      font-family: inherit;
    }
    input:focus, textarea:focus { border-color: var(--blue); background: #fff; }
    .mono { font-family: "JetBrains Mono", Consolas, monospace; font-size: 12px; }
    .row { display: flex; gap: 8px; align-items: center; }
    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .btn {
      border: 1px solid rgba(15,23,42,0.14); background: #fff; color: var(--ink);
      padding: 8px 14px; border-radius: 10px; font-size: 12.5px; font-weight: 600;
      cursor: pointer; white-space: nowrap; transition: all 0.12s;
    }
    .btn:hover { background: var(--muted-bg); }
    .btn-primary { background: var(--blue); border-color: var(--blue); color: #fff; }
    .btn-primary:hover { background: var(--blue-hover); }
    .btn-danger { color: var(--rose); border-color: rgba(225,29,72,0.3); background: rgba(225,29,72,0.06); }
    .btn-danger:hover { background: rgba(225,29,72,0.12); }
    .switch-row {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 10px 12px; border-radius: 11px; background: var(--muted-bg); border: 1px solid var(--border);
      margin-bottom: 10px;
    }
    .switch-row .title { font-size: 13px; font-weight: 600; }
    .switch-row .desc { font-size: 11.5px; color: var(--faint); }
    .addr-item {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 9px 11px; border-radius: 10px; background: var(--muted-bg); border: 1px solid var(--border);
      margin-bottom: 8px;
    }
    .tag { font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 6px; background: rgba(37,99,235,0.1); color: var(--blue); }
    .tag-ts { background: rgba(5,150,105,0.12); color: var(--green); }
    .conn-box {
      padding: 12px; border-radius: 12px; background: #0f172a; color: #e2e8f0;
      word-break: break-all; margin-bottom: 10px;
    }
    .logs { max-height: 210px; overflow-y: auto; font-size: 11.5px; }
    .log-row {
      display: flex; justify-content: space-between; gap: 8px; padding: 5px 0;
      border-bottom: 1px solid var(--border);
    }
    .toast {
      position: fixed; right: 20px; bottom: 20px; background: #0f172a; color: #fff;
      padding: 10px 16px; border-radius: 12px; font-size: 13px; font-weight: 600;
      box-shadow: 0 12px 30px rgba(0,0,0,0.22); opacity: 0; transform: translateY(10px);
      transition: all 0.2s; pointer-events: none;
    }
    .toast.show { opacity: 1; transform: translateY(0); }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="header">
      <div class="brand">
        <div class="logo">拾</div>
        <div>
          <h1>拾境 DeskCraft · 远程文件节点面板</h1>
          <div class="sub" id="dirHint">正在读取节点状态...</div>
        </div>
      </div>
      <div class="row">
        <span class="pill"><span class="dot"></span><span id="statusText">运行中</span></span>
        <button class="btn btn-danger" onclick="shutdownAgent()">停止节点</button>
      </div>
    </div>

    <div class="grid">
      <!-- Left: Settings Form -->
      <div class="card">
        <h2>节点参数设置</h2>
        <div class="row-2">
          <div class="field">
            <label>设备名称（显示在主前端侧栏）</label>
            <input id="nodeName" type="text" placeholder="例如 harness" />
          </div>
          <div class="field">
            <label>监听端口</label>
            <input id="port" type="number" min="1024" max="65535" />
          </div>
        </div>

        <div class="field">
          <label>监听网卡地址（0.0.0.0 表示局域网与 Tailscale 均可访问）</label>
          <input id="bindHost" type="text" class="mono" placeholder="0.0.0.0" />
        </div>

        <div class="field">
          <label>访问密钥 Token（防未授权访问）</label>
          <div class="row">
            <input id="token" type="text" class="mono" />
            <button class="btn" onclick="copyText(document.getElementById('token').value, '已复制访问密钥')">复制</button>
            <button class="btn" onclick="regenToken()">重置</button>
          </div>
        </div>

        <div class="switch-row">
          <div>
            <div class="title">允许远程在线编辑与保存文件</div>
            <div class="desc">关闭后变为严格只读模式，仅允许浏览、搜索与预览播放</div>
          </div>
          <input id="allowWrite" type="checkbox" style="width:18px;height:18px;cursor:pointer;" />
        </div>

        <div class="switch-row">
          <div>
            <div class="title">允许访问全部本地盘符与桌面</div>
            <div class="desc">关闭后仅允许访问下方指定的白名单文件夹路径</div>
          </div>
          <input id="allowAllDrives" type="checkbox" style="width:18px;height:18px;cursor:pointer;" onchange="toggleRootsBox()" />
        </div>

        <div class="field" id="rootsBox" style="display:none;">
          <label>白名单目录（每行一个绝对路径）</label>
          <textarea id="allowedRoots" rows="3" class="mono" placeholder="D:\\Projects&#10;C:\\Users\\xxx\\Desktop"></textarea>
        </div>

        <div class="switch-row">
          <div>
            <div class="title">开机后台静默自启（托盘常驻）</div>
            <div class="desc">Windows 登录时自动无黑框启动并在右下角托盘显示</div>
          </div>
          <button id="autoStartBtn" class="btn" onclick="toggleAutoStart()">检测中...</button>
        </div>

        <div class="row" style="justify-content:flex-end;margin-top:14px;">
          <button class="btn btn-primary" onclick="saveSettings()">保存配置并生效</button>
        </div>
      </div>

      <!-- Right: Quick Connect & Logs -->
      <div style="display:flex;flex-direction:column;gap:16px;">
        <div class="card">
          <h2>一键连接信息（粘贴到主前端）</h2>
          <div class="sub" style="margin-bottom:10px;">
            在主电脑的拾境前端点击「添加文件夹 → 远程电脑」，粘贴下方连接串即可秒连：
          </div>
          <div class="conn-box mono" id="connString">加载中...</div>
          <button class="btn btn-primary" style="width:100%;margin-bottom:14px;" onclick="copyConn()">
            复制一键连接串（推荐）
          </button>

          <label>检测到的本机 Tailscale / 局域网地址</label>
          <div id="addrList"></div>
        </div>

        <div class="card">
          <h2>
            <span>最近访问日志</span>
            <button class="btn" style="padding:4px 10px;font-size:11.5px;" onclick="loadStatus()">刷新</button>
          </h2>
          <div class="logs mono" id="logList">暂无外部请求</div>
        </div>
      </div>
    </div>
  </div>

  <div class="toast" id="toast"></div>

  <script>
    let currentState = null;

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.add('show');
      setTimeout(() => el.classList.remove('show'), 2600);
    }

    function copyText(text, msg) {
      navigator.clipboard.writeText(text).then(() => showToast(msg || '已复制到剪贴板'));
    }

    function toggleRootsBox() {
      const all = document.getElementById('allowAllDrives').checked;
      document.getElementById('rootsBox').style.display = all ? 'none' : 'block';
    }

    function buildPrimaryHost(st) {
      if (st.network.tailscale && st.network.tailscale.length > 0) return st.network.tailscale[0].ip;
      if (st.network.lan && st.network.lan.length > 0) return st.network.lan[0].ip;
      return st.network.hostname || '127.0.0.1';
    }

    function copyConn() {
      const text = document.getElementById('connString').textContent;
      copyText(text, '已复制连接串，直接粘贴到主前端即可连接');
    }

    async function loadStatus() {
      const res = await fetch('/panel-api/status');
      const st = await res.json();
      currentState = st;

      document.getElementById('dirHint').textContent = '当前绿色便携目录：' + st.agentDir + ' · PID #' + st.pid;
      document.getElementById('statusText').textContent = '运行中 · 端口 ' + st.config.port;
      document.getElementById('nodeName').value = st.config.nodeName;
      document.getElementById('port').value = st.config.port;
      document.getElementById('bindHost').value = st.config.bindHost;
      document.getElementById('token').value = st.config.token;
      document.getElementById('allowWrite').checked = st.config.allowWrite;
      document.getElementById('allowAllDrives').checked = st.config.allowAllDrives;
      document.getElementById('allowedRoots').value = (st.config.allowedRoots || []).join('\\n');
      toggleRootsBox();

      const autoBtn = document.getElementById('autoStartBtn');
      autoBtn.textContent = st.autoStart ? '已开启开机自启' : '点击开启自启';
      autoBtn.className = st.autoStart ? 'btn btn-primary' : 'btn';

      const primaryHost = buildPrimaryHost(st);
      document.getElementById('connString').textContent =
        st.config.nodeName + '@' + primaryHost + ':' + st.config.port + '|' + st.config.token;

      const addrs = [];
      addrs.push({ tag: '主机名 / MagicDNS', isTs: true, val: st.network.hostname + ':' + st.config.port });
      for (const t of st.network.tailscale || []) {
        addrs.push({ tag: 'Tailscale', isTs: true, val: t.ip + ':' + st.config.port });
      }
      for (const l of st.network.lan || []) {
        addrs.push({ tag: '局域网 ' + l.iface, isTs: false, val: l.ip + ':' + st.config.port });
      }
      document.getElementById('addrList').innerHTML = addrs.map(a =>
        '<div class="addr-item"><div style="min-width:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span class="tag ' + (a.isTs ? 'tag-ts' : '') + '">' + a.tag + '</span><span class="mono" style="white-space:nowrap;">' + a.val + '</span></div>' +
        '<button class="btn" style="padding:4px 9px;font-size:11.5px;flex-shrink:0;" onclick="copyText(\\'' + a.val + '\\', \\'已复制地址\\')">复制</button></div>'
      ).join('');

      const logs = st.logs || [];
      document.getElementById('logList').innerHTML = logs.length === 0
        ? '<div style="color:#64748b;padding:12px 0;text-align:center;">等待主前端连接...</div>'
        : logs.slice(0, 20).map(l =>
            '<div class="log-row"><span>' + l.time + ' · ' + l.method + ' ' + l.route + '</span><span>' + l.clientIp + ' [' + l.status + ']</span></div>'
          ).join('');
    }

    async function saveSettings() {
      const payload = {
        nodeName: document.getElementById('nodeName').value,
        port: Number(document.getElementById('port').value),
        bindHost: document.getElementById('bindHost').value,
        token: document.getElementById('token').value,
        allowWrite: document.getElementById('allowWrite').checked,
        allowAllDrives: document.getElementById('allowAllDrives').checked,
        allowedRoots: document.getElementById('allowedRoots').value.split(/\\r?\\n/).map(s => s.trim()).filter(Boolean),
      };
      const oldPort = currentState?.config?.port;
      const res = await fetch('/panel-api/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) return showToast(data.error || '保存失败');
      showToast('配置已保存！');
      if (data.restarting && payload.port !== oldPort) {
        setTimeout(() => { location.href = 'http://127.0.0.1:' + payload.port + '/panel'; }, 700);
      } else {
        loadStatus();
      }
    }

    async function regenToken() {
      const res = await fetch('/panel-api/regenerate-token', { method: 'POST' });
      const data = await res.json();
      if (data.ok) {
        showToast('已生成新的访问密钥');
        loadStatus();
      }
    }

    async function toggleAutoStart() {
      const next = !(currentState && currentState.autoStart);
      const res = await fetch('/panel-api/autostart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      });
      const data = await res.json();
      if (data.ok) {
        showToast(data.autoStart ? '已开启开机静默托盘自启' : '已关闭开机自启');
        loadStatus();
      }
    }

    async function shutdownAgent() {
      if (!confirm('确定要停止本地远程文件节点服务吗？')) return;
      await fetch('/panel-api/shutdown', { method: 'POST' }).catch(() => {});
      document.getElementById('statusText').textContent = '已停止';
      showToast('节点服务已停止');
    }

    loadStatus();
  </script>
</body>
</html>`;
}
