export function renderPanelHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>拾境 DeskCraft · 远程协同节点控制面板</title>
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
      --green-hover: #047857;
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
    .wrap { max-width: 980px; margin: 0 auto; padding: 26px 20px 64px; }
    .header {
      display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap;
      margin-bottom: 18px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo {
      width: 42px; height: 42px; border-radius: 13px; background: var(--blue); color: #fff;
      display: grid; place-items: center; font-weight: 800; font-size: 18px;
      box-shadow: 0 8px 20px -8px rgba(37,99,235,0.55);
    }
    h1 { margin: 0; font-size: 19px; letter-spacing: -0.02em; }
    .sub { font-size: 12px; color: var(--faint); margin-top: 2px; }
    .pill {
      display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; border-radius: 999px;
      background: rgba(5,150,105,0.1); color: var(--green); font-size: 12px; font-weight: 700;
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--green); }
    .grid { display: grid; grid-template-columns: 1.12fr 0.88fr; gap: 16px; }
    @media (max-width: 820px) { .grid { grid-template-columns: 1fr; } }
    .card {
      background: var(--card); border: 1px solid var(--border); border-radius: 16px; padding: 18px 20px;
      box-shadow: 0 1px 2px rgba(15,23,42,0.04), 0 10px 26px -16px rgba(15,23,42,0.12);
      margin-bottom: 16px;
    }
    .card h2 { margin: 0 0 12px; font-size: 14.5px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .field { margin-bottom: 12px; }
    label { display: block; font-size: 12px; font-weight: 600; color: var(--sub); margin-bottom: 5px; }
    input[type="text"], input[type="number"], textarea {
      width: 100%; padding: 9px 12px; border-radius: 10px; border: 1px solid rgba(15,23,42,0.14);
      background: var(--muted-bg); color: var(--ink); font-size: 13px; outline: none;
      font-family: inherit;
    }
    input:focus, textarea:focus { border-color: var(--blue); background: #fff; }
    .mono { font-family: "JetBrains Mono", Consolas, monospace; font-size: 12px; }
    .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .btn {
      border: 1px solid rgba(15,23,42,0.14); background: #fff; color: var(--ink);
      padding: 8px 13px; border-radius: 10px; font-size: 12.5px; font-weight: 600;
      cursor: pointer; white-space: nowrap; transition: all 0.12s;
    }
    .btn:hover { background: var(--muted-bg); }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-primary { background: var(--blue); border-color: var(--blue); color: #fff; }
    .btn-primary:hover { background: var(--blue-hover); }
    .btn-green { background: var(--green); border-color: var(--green); color: #fff; }
    .btn-green:hover { background: var(--green-hover); }
    .btn-dark { background: #0f172a; border-color: #0f172a; color: #fff; }
    .btn-dark:hover { background: #1e293b; }
    .btn-danger { color: var(--rose); border-color: rgba(225,29,72,0.3); background: rgba(225,29,72,0.06); }
    .btn-danger:hover { background: rgba(225,29,72,0.12); }
    .switch-row {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 9px 12px; border-radius: 11px; background: var(--muted-bg); border: 1px solid var(--border);
      margin-bottom: 8px;
    }
    .switch-row .title { font-size: 12.5px; font-weight: 600; }
    .switch-row .desc { font-size: 11.5px; color: var(--faint); }
    .addr-item {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 11px; border-radius: 10px; background: var(--muted-bg); border: 1px solid var(--border);
      margin-bottom: 7px;
    }
    .tag { font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 6px; background: rgba(37,99,235,0.1); color: var(--blue); }
    .tag-ts { background: rgba(5,150,105,0.12); color: var(--green); }
    .conn-box {
      padding: 11px 12px; border-radius: 12px; background: #0f172a; color: #e2e8f0;
      word-break: break-all; margin-bottom: 10px;
    }
    .status-box {
      padding: 10px 12px; border-radius: 11px; background: rgba(37,99,235,0.06);
      border: 1px solid rgba(37,99,235,0.2); font-size: 12px; color: var(--ink);
      margin-top: 10px; display: none; word-break: break-all;
    }
    .logs { max-height: 220px; overflow-y: auto; font-size: 11.5px; }
    .log-row {
      display: flex; justify-content: space-between; gap: 8px; padding: 5px 0;
      border-bottom: 1px solid var(--border);
    }
    .toast {
      position: fixed; right: 20px; bottom: 20px; background: #0f172a; color: #fff;
      padding: 10px 16px; border-radius: 12px; font-size: 13px; font-weight: 600;
      box-shadow: 0 12px 30px rgba(0,0,0,0.22); opacity: 0; transform: translateY(10px);
      transition: all 0.2s; pointer-events: none; z-index: 999;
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
          <h1>拾境 DeskCraft · 远程协同节点面板</h1>
          <div class="sub" id="dirHint">正在读取节点状态...</div>
        </div>
      </div>
      <div class="row">
        <span class="pill"><span class="dot"></span><span id="statusText">运行中</span></span>
        <button class="btn btn-dark" onclick="pushAllUpdates()">一键群推更新</button>
        <button class="btn btn-danger" onclick="shutdownAgent()">停止节点</button>
      </div>
    </div>

    <div class="grid">
      <!-- Left Column -->
      <div>
        <!-- One-Click Tailscale Deploy & SMB High-Speed Mount -->
        <div class="card">
          <h2>
            <span>一键部署 / 推送更新 & SMB 极速挂盘</span>
            <span class="tag tag-ts" id="smbBadge">检测 SMB 状态...</span>
          </h2>
          <div class="field">
            <label>目标电脑 Tailscale IP / 主机名（如 harness 或 100.x.y.z，SSH 可填 用户名@地址）</label>
            <div class="row">
              <input id="deployTarget" type="text" class="mono" style="flex:1" placeholder="例如 100.102.198.8 或 harness" />
              <button class="btn btn-primary" id="btnDeploy" onclick="deployTarget()">一键部署 / 更新</button>
            </div>
          </div>
          <div class="row" style="margin-bottom:8px;">
            <button class="btn btn-green" id="btnMountSmb" onclick="mountPeerSmb()">双向 SMB 极速挂盘（真实容量 · 免代理）</button>
            <button class="btn btn-dark" id="btnEnableSmb" onclick="enableLocalSmb()">开启本机 SMB 整盘共享</button>
            <button class="btn btn-primary" id="btnPairSsh" onclick="pairMutualSsh()">一键双向 SSH 免密直连</button>
            <button class="btn" id="btnOpenSsh" onclick="openSshTerminal()">打开原生交互终端 (SSH)</button>
            <button class="btn" onclick="copyBootstrapCmd()">复制首次安装命令</button>
          </div>
          <div class="sub" id="sshHint">
            SMB 3.1.1 直接在资源管理器按盘映射（如 R:/S:），双向 SSH 开启后双方均可直接敲 ssh 别名秒进完整交互终端。
          </div>
          <div id="deployResult" class="status-box"></div>
        </div>

        <!-- Node Settings -->
        <div class="card">
          <h2>本机节点参数与权限控制</h2>
          <div class="row-2">
            <div class="field">
              <label>设备名称</label>
              <input id="nodeName" type="text" placeholder="例如 DESKTOP-MAIN" />
            </div>
            <div class="field">
              <label>监听端口</label>
              <input id="port" type="number" min="1024" max="65535" />
            </div>
          </div>

          <div class="field">
            <label>监听网卡地址（0.0.0.0 表示 Tailscale 与局域网均可访问）</label>
            <input id="bindHost" type="text" class="mono" placeholder="0.0.0.0" />
          </div>

          <div class="field">
            <label>访问密钥 Token</label>
            <div class="row">
              <input id="token" type="text" class="mono" style="flex:1" />
              <button class="btn" onclick="copyText(document.getElementById('token').value, '已复制访问密钥')">复制</button>
              <button class="btn" onclick="regenToken()">重置</button>
            </div>
          </div>

          <div class="switch-row">
            <div><div class="title">允许远程在线编辑与保存文件</div><div class="desc">关闭后变为只读模式</div></div>
            <input id="allowWrite" type="checkbox" style="width:18px;height:18px;cursor:pointer;" />
          </div>
          <div class="switch-row">
            <div><div class="title">允许远程终端（Remote-SSH 风格）</div><div class="desc">可在主电脑直接执行 PowerShell 命令</div></div>
            <input id="allowTerminal" type="checkbox" style="width:18px;height:18px;cursor:pointer;" />
          </div>
          <div class="switch-row">
            <div><div class="title">允许浏览全部本地盘符与桌面</div><div class="desc">支持访问 C/D/E 全部硬盘</div></div>
            <input id="allowAllDrives" type="checkbox" style="width:18px;height:18px;cursor:pointer;" />
          </div>
          <div class="switch-row">
            <div><div class="title">跨电脑无缝剪贴板双向同步</div><div class="desc">Ctrl+C 文字与截图自动推送至已配对电脑</div></div>
            <input id="clipboardSync" type="checkbox" style="width:18px;height:18px;cursor:pointer;" />
          </div>
          <div class="switch-row">
            <div><div class="title">开启 WebDAV 备用盘符服务</div><div class="desc">无法使用 SMB 445 端口时的兜底方案</div></div>
            <input id="webdavEnabled" type="checkbox" style="width:18px;height:18px;cursor:pointer;" />
          </div>
          <div class="switch-row">
            <div><div class="title">Windows 开机后台静默自启</div><div class="desc">登录 Windows 后自动常驻右下角系统托盘</div></div>
            <button class="btn" id="autoStartBtn" onclick="toggleAutoStart()">检测中...</button>
          </div>

          <div class="row" style="justify-content:space-between;margin-top:12px;">
            <button class="btn" onclick="exportWebDavBat()">生成备用 WebDAV Y盘脚本</button>
            <button class="btn btn-primary" onclick="saveConfig()">保存配置并生效</button>
          </div>
        </div>
      </div>

      <!-- Right Column -->
      <div>
        <div class="card">
          <h2>已配对电脑 & 连接串</h2>
          <div id="peerList" style="margin-bottom:12px;"></div>
          <div class="conn-box mono" id="connString">正在生成连接串...</div>
          <div class="row" style="margin-bottom:14px;">
            <button class="btn btn-primary" style="flex:1" onclick="copyText(document.getElementById('connString').textContent, '已复制一键连接串')">复制本机连接串</button>
            <button class="btn" id="btnPullMaster" style="display:none" onclick="pullFromMaster()">从主电脑同步最新版</button>
          </div>
          <div class="sub" style="margin-bottom:6px;font-weight:600;">检测到的 Tailscale / 局域网地址</div>
          <div id="addrList"></div>
        </div>

        <div class="card">
          <h2>最近访问与协同日志 <button class="btn" style="padding:4px 10px;font-size:11.5px;" onclick="loadStatus()">刷新</button></h2>
          <div class="logs" id="logList"></div>
        </div>
      </div>
    </div>
  </div>

  <div class="toast" id="toast"></div>

  <script>
    let currentAutoStart = false;

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.add('show');
      setTimeout(() => el.classList.remove('show'), 2800);
    }

    async function copyText(text, msg) {
      try {
        await navigator.clipboard.writeText(text);
        showToast(msg || '已复制到剪贴板');
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showToast(msg || '已复制到剪贴板');
      }
    }

    async function api(path, opts = {}) {
      const res = await fetch(path, {
        headers: { 'Content-Type': 'application/json' },
        ...opts,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '请求失败');
      return data;
    }

    async function loadStatus() {
      try {
        const data = await api('/panel-api/status');
        const c = data.config;
        document.getElementById('nodeName').value = c.nodeName || '';
        document.getElementById('port').value = c.port || 3848;
        document.getElementById('bindHost').value = c.bindHost || '0.0.0.0';
        document.getElementById('token').value = c.token || '';
        document.getElementById('allowWrite').checked = !!c.allowWrite;
        document.getElementById('allowTerminal').checked = c.allowTerminal !== false;
        document.getElementById('allowAllDrives').checked = !!c.allowAllDrives;
        document.getElementById('clipboardSync').checked = c.clipboardSync !== false;
        document.getElementById('webdavEnabled').checked = c.webdavEnabled !== false;
        document.getElementById('statusText').textContent = '运行中 · 端口 ' + c.port + ' · v' + (data.bundleVersion || '');
        document.getElementById('dirHint').textContent = '节点目录：' + data.agentDir + ' · PID #' + data.pid;

        currentAutoStart = !!data.autoStart;
        const ab = document.getElementById('autoStartBtn');
        ab.textContent = currentAutoStart ? '已开启自启（点击关闭）' : '点击开启自启';
        ab.className = currentAutoStart ? 'btn btn-primary' : 'btn';

        const smbBadge = document.getElementById('smbBadge');
        const btnEnSmb = document.getElementById('btnEnableSmb');
        if (data.smbStatus && data.smbStatus.ready) {
          const letters = (data.smbStatus.shares || []).map(s => s.letter + ':').join(' / ');
          smbBadge.textContent = '✓ SMB 整盘已开 (' + letters + ')';
          btnEnSmb.textContent = '刷新本机 SMB 共享';
        } else {
          smbBadge.textContent = 'SMB 未开启';
          btnEnSmb.textContent = '开启本机 SMB 整盘共享';
        }

        const sshHint = document.getElementById('sshHint');
        if (sshHint && data.sshStatus && data.sshStatus.ready) {
          const aliasText = (data.sshStatus.aliases || []).map(a => 'ssh ' + a.id).join(' / ');
          sshHint.textContent = '✓ 本机 OpenSSH (22) 已开启' + (aliasText ? ' · 免密直连命令：' + aliasText : '');
        }

        const primaryHost = (data.network.tailscale[0] && data.network.tailscale[0].ip)
          || (data.network.lan[0] && data.network.lan[0].ip)
          || data.network.hostname;
        document.getElementById('connString').textContent = c.nodeName + '@' + primaryHost + ':' + c.port + '|' + c.token;

        // Peers
        const peers = c.peers || [];
        if (peers.length > 0 && !document.getElementById('deployTarget').value) {
          document.getElementById('deployTarget').value = peers[0].host;
        }
        document.getElementById('peerList').innerHTML = peers.length === 0
          ? '<div class="sub">尚未配对其他电脑，在左侧输入对方 Tailscale 地址一键部署即可。</div>'
          : peers.map(p =>
            '<div class="addr-item"><div><span class="tag tag-ts">已配对</span> <b>' + p.name + '</b> <span class="mono">' + p.host + ':' + (p.port || 3848) + '</span></div>' +
            '<button class="btn" style="padding:4px 9px;font-size:11.5px;" onclick="mountPeerSmb(\'' + p.host + '\')">SMB挂盘</button></div>'
          ).join('');

        document.getElementById('btnPullMaster').style.display = (c.updateSource && c.updateSource.host) ? 'inline-block' : 'none';

        const addrs = [];
        addrs.push({ tag: '主机名', cls: 'tag', val: data.network.hostname + ':' + c.port });
        (data.network.tailscale || []).forEach(a => addrs.push({ tag: 'Tailscale', cls: 'tag tag-ts', val: a.ip + ':' + c.port }));
        (data.network.lan || []).forEach(a => addrs.push({ tag: '局域网', cls: 'tag', val: a.ip + ':' + c.port }));
        document.getElementById('addrList').innerHTML = addrs.map(a =>
          '<div class="addr-item"><div><span class="' + a.cls + '">' + a.tag + '</span> <span class="mono" style="margin-left:6px">' + a.val + '</span></div>' +
          '<button class="btn" style="padding:4px 9px;font-size:11.5px;" onclick="copyText(\'' + a.val + '\', \'已复制\')">复制</button></div>'
        ).join('');

        const logs = data.logs || [];
        document.getElementById('logList').innerHTML = logs.length === 0
          ? '<div class="sub" style="padding:14px 0;text-align:center;">暂无日志</div>'
          : logs.map(l => '<div class="log-row"><span class="mono"><b>' + l.method + '</b> ' + l.route + '</span><span class="mono" style="color:var(--faint)">' + l.clientIp + ' · ' + l.time + '</span></div>').join('');
      } catch (err) {
        showToast('读取状态失败：' + err.message);
      }
    }

    async function deployTarget() {
      const target = document.getElementById('deployTarget').value.trim();
      if (!target) return showToast('请输入目标电脑的 Tailscale 地址');
      const btn = document.getElementById('btnDeploy');
      const box = document.getElementById('deployResult');
      btn.disabled = true;
      btn.textContent = '部署/推送中...';
      try {
        const res = await api('/panel-api/deploy-target', {
          method: 'POST',
          body: JSON.stringify({ target, mountDrive: 'Y' }),
        });
        box.style.display = 'block';
        box.innerHTML = '<div><b>' + res.message + '</b></div>' +
          (res.oneLineCmd ? '<div class="mono" style="margin-top:6px;background:#0f172a;color:#e2e8f0;padding:8px;border-radius:8px;">' + res.oneLineCmd + '</div>' : '');
        if (res.oneLineCmd) await copyText(res.oneLineCmd, '已复制首次部署命令');
        else showToast(res.message);
        loadStatus();
      } catch (err) {
        showToast('部署失败：' + err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = '一键部署 / 更新';
      }
    }

    async function pushAllUpdates() {
      try {
        showToast('正在推送更新到全部已配对电脑...');
        const res = await api('/panel-api/push-all-updates', { method: 'POST', body: '{}' });
        showToast(res.message);
        loadStatus();
      } catch (err) {
        showToast(err.message);
      }
    }

    async function copyBootstrapCmd() {
      try {
        const res = await api('/panel-api/bootstrap-command?mountDrive=Y');
        await copyText(res.oneLineCmd, '已复制一行 PowerShell 部署命令（含自动 SMB 挂盘）');
      } catch (err) {
        showToast(err.message);
      }
    }

    async function enableLocalSmb() {
      const btn = document.getElementById('btnEnableSmb');
      btn.disabled = true;
      showToast('请在弹出的管理员窗口中点击「是」开启 SMB 整盘共享...');
      try {
        const res = await api('/panel-api/smb-enable', { method: 'POST', body: '{}' });
        showToast(res.message);
        loadStatus();
      } catch (err) {
        showToast('开启 SMB 失败：' + err.message);
      } finally {
        btn.disabled = false;
      }
    }

    async function mountPeerSmb(host) {
      const btn = document.getElementById('btnMountSmb');
      btn.disabled = true;
      showToast('正在通过 SMB 3.1.1 双向挂载对方全部硬盘...');
      try {
        const res = await api('/panel-api/mount-peer-smb', {
          method: 'POST',
          body: JSON.stringify({ host: host || '', mutual: true, autoEnablePeer: true }),
        });
        showToast(res.message);
        loadStatus();
      } catch (err) {
        showToast(err.message);
      } finally {
        btn.disabled = false;
      }
    }

    async function pairMutualSsh(host) {
      const btn = document.getElementById('btnPairSsh');
      btn.disabled = true;
      showToast('正在配置双向 SSH 免密（如弹出管理员授权请点「是」）...');
      try {
        const res = await api('/panel-api/ssh/pair-mutual', {
          method: 'POST',
          body: JSON.stringify({ host: host || '' }),
        });
        showToast(res.message);
        loadStatus();
      } catch (err) {
        showToast('双向 SSH 配置失败：' + err.message);
      } finally {
        btn.disabled = false;
      }
    }

    async function openSshTerminal(host) {
      try {
        const res = await api('/panel-api/ssh/open-terminal', {
          method: 'POST',
          body: JSON.stringify({ host: host || '' }),
        });
        showToast(res.message || '已打开交互式终端');
      } catch (err) {
        showToast(err.message);
      }
    }

    async function pullFromMaster() {
      try {
        const res = await api('/panel-api/pull-update', { method: 'POST', body: '{}' });
        showToast(res.message || '同步完成');
      } catch (err) {
        showToast(err.message);
      }
    }

    async function exportWebDavBat() {
      try {
        const res = await api('/panel-api/export-mount-bat', { method: 'POST', body: JSON.stringify({ drive: 'Y' }) });
        showToast('已导出 WebDAV 备用脚本到：' + res.filePath);
      } catch (err) {
        showToast(err.message);
      }
    }

    async function saveConfig() {
      try {
        const res = await api('/panel-api/config', {
          method: 'PUT',
          body: JSON.stringify({
            nodeName: document.getElementById('nodeName').value,
            port: Number(document.getElementById('port').value || 3848),
            bindHost: document.getElementById('bindHost').value,
            token: document.getElementById('token').value,
            allowWrite: document.getElementById('allowWrite').checked,
            allowTerminal: document.getElementById('allowTerminal').checked,
            allowAllDrives: document.getElementById('allowAllDrives').checked,
            clipboardSync: document.getElementById('clipboardSync').checked,
            webdavEnabled: document.getElementById('webdavEnabled').checked,
          }),
        });
        showToast(res.restarting ? '配置已保存，监听端口正在热重启...' : '配置已保存并生效');
        setTimeout(loadStatus, 600);
      } catch (err) {
        showToast('保存失败：' + err.message);
      }
    }

    async function regenToken() {
      if (!confirm('重置密钥后需更新已配对电脑的密钥，确定重置？')) return;
      await api('/panel-api/regenerate-token', { method: 'POST' });
      showToast('已生成新的访问密钥');
      loadStatus();
    }

    async function toggleAutoStart() {
      await api('/panel-api/autostart', { method: 'POST', body: JSON.stringify({ enabled: !currentAutoStart }) });
      showToast(!currentAutoStart ? '已开启开机后台静默自启' : '已关闭开机自启');
      loadStatus();
    }

    async function shutdownAgent() {
      if (!confirm('确定停止本机远程协同节点吗？')) return;
      await api('/panel-api/shutdown', { method: 'POST' }).catch(() => {});
      document.getElementById('statusText').textContent = '已停止';
      showToast('远程节点已停止');
    }

    loadStatus();
    setInterval(loadStatus, 6000);
  </script>
</body>
</html>`;
}
