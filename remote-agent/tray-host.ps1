# DeskCraft Remote Agent — Native Windows System Tray Popover Host (100% Portable)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Net.Http

[System.Windows.Forms.Application]::EnableVisualStyles()

$ErrorActionPreference = 'SilentlyContinue'
$agentDir = $PSScriptRoot
$agentScript = Join-Path $agentDir 'deskcraft-agent.mjs'
$configPath = Join-Path $agentDir 'agent-config.json'

# Single instance guard via Mutex
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, 'Global\DeskCraftRemoteAgentTrayMutex', [ref]$createdNew)
if (-not $createdNew) {
  [System.Windows.Forms.MessageBox]::Show(
    '拾境远程协同节点已在右下角系统托盘运行中，请直接点击托盘图标打开面板。',
    '拾境 DeskCraft 远程节点',
    [System.Windows.Forms.MessageBoxButtons]::OK,
    [System.Windows.Forms.MessageBoxIcon]::Information
  ) | Out-Null
  exit 0
}

function Get-AgentPort {
  if (Test-Path $configPath) {
    try {
      $c = Get-Content $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($c.port) { return [int]$c.port }
    } catch {}
  }
  return 3848
}

function Invoke-PanelApi {
  param(
    [string]$Path,
    [string]$Method = 'GET',
    [hashtable]$Body = $null
  )
  $port = Get-AgentPort
  $uri = "http://127.0.0.1:$port$Path"
  try {
    if ($Body -ne $null) {
      $json = $Body | ConvertTo-Json -Depth 5 -Compress
      $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
      return Invoke-RestMethod -Uri $uri -Method $Method -Body $bytes -ContentType 'application/json; charset=utf-8' -TimeoutSec 6
    } else {
      return Invoke-RestMethod -Uri $uri -Method $Method -TimeoutSec 6
    }
  } catch {
    return $null
  }
}

function Start-AgentProcess {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = 'node'
  $psi.Arguments = "`"$agentScript`""
  $psi.WorkingDirectory = $agentDir
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
  return [System.Diagnostics.Process]::Start($psi)
}

function New-TrayIcon {
  $bmp = New-Object System.Drawing.Bitmap(32, 32)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::Transparent)
  $bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(37, 99, 235))
  $g.FillEllipse($bgBrush, 1, 1, 30, 30)
  $whitePen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 2.3)
  $g.DrawRectangle($whitePen, 8, 9, 6, 6)
  $g.DrawRectangle($whitePen, 18, 9, 6, 6)
  $g.DrawRectangle($whitePen, 8, 18, 6, 6)
  $greenBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(52, 211, 153))
  $g.FillEllipse($greenBrush, 18, 18, 7, 7)
  $g.Dispose()
  $hIcon = $bmp.GetHicon()
  return [System.Drawing.Icon]::FromHandle($hIcon)
}

# Start Node Agent background engine
$script:nodeProc = Start-AgentProcess
Start-Sleep -Milliseconds 850

# =========================================================================
# Native Floating Tray Popover Window (Right above bottom-right taskbar!)
# =========================================================================
$fontBase = New-Object System.Drawing.Font('Microsoft YaHei UI', 9)
$fontBold = New-Object System.Drawing.Font('Microsoft YaHei UI', 9.5, [System.Drawing.FontStyle]::Bold)
$fontTitle = New-Object System.Drawing.Font('Microsoft YaHei UI', 11, [System.Drawing.FontStyle]::Bold)
$fontSmall = New-Object System.Drawing.Font('Microsoft YaHei UI', 8)
$fontMono = New-Object System.Drawing.Font('Consolas', 8.5)

$cBg = [System.Drawing.Color]::FromArgb(246, 247, 249)
$cCard = [System.Drawing.Color]::White
$cInk = [System.Drawing.Color]::FromArgb(15, 23, 42)
$cSub = [System.Drawing.Color]::FromArgb(71, 85, 105)
$cMuted = [System.Drawing.Color]::FromArgb(100, 116, 139)
$cBlue = [System.Drawing.Color]::FromArgb(37, 99, 235)
$cGreen = [System.Drawing.Color]::FromArgb(5, 150, 105)
$cDark = [System.Drawing.Color]::FromArgb(15, 23, 42)
$cRose = [System.Drawing.Color]::FromArgb(225, 29, 72)

$form = New-Object System.Windows.Forms.Form
$form.Text = '拾境 DeskCraft 远程协同节点'
$form.Size = New-Object System.Drawing.Size(432, 696)
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
$form.ShowInTaskbar = $false
$form.TopMost = $true
$form.BackColor = $cBg
$form.Font = $fontBase

# Subtle 1px outer architectural border
$form.Add_Paint({
  param($s, $e)
  $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(203, 213, 225), 1)
  $e.Graphics.DrawRectangle($pen, 0, 0, $s.Width - 1, $s.Height - 1)
  $pen.Dispose()
})

# Header Bar
$header = New-Object System.Windows.Forms.Panel
$header.Location = New-Object System.Drawing.Point(1, 1)
$header.Size = New-Object System.Drawing.Size(430, 56)
$header.BackColor = $cCard
$form.Controls.Add($header)

$logoLbl = New-Object System.Windows.Forms.Label
$logoLbl.Text = '拾'
$logoLbl.Font = New-Object System.Drawing.Font('Microsoft YaHei UI', 12, [System.Drawing.FontStyle]::Bold)
$logoLbl.ForeColor = [System.Drawing.Color]::White
$logoLbl.BackColor = $cBlue
$logoLbl.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
$logoLbl.Location = New-Object System.Drawing.Point(16, 11)
$logoLbl.Size = New-Object System.Drawing.Size(34, 34)
$header.Controls.Add($logoLbl)

$titleLbl = New-Object System.Windows.Forms.Label
$titleLbl.Text = '拾境 · 远程协同节点'
$titleLbl.Font = $fontTitle
$titleLbl.ForeColor = $cInk
$titleLbl.Location = New-Object System.Drawing.Point(60, 9)
$titleLbl.Size = New-Object System.Drawing.Size(210, 22)
$header.Controls.Add($titleLbl)

$statusLbl = New-Object System.Windows.Forms.Label
$statusLbl.Text = '● 运行中 · 端口 3848'
$statusLbl.Font = $fontSmall
$statusLbl.ForeColor = $cGreen
$statusLbl.Location = New-Object System.Drawing.Point(60, 31)
$statusLbl.Size = New-Object System.Drawing.Size(240, 18)
$header.Controls.Add($statusLbl)

$btnClose = New-Object System.Windows.Forms.Button
$btnClose.Text = '✕'
$btnClose.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnClose.FlatAppearance.BorderSize = 0
$btnClose.ForeColor = $cMuted
$btnClose.BackColor = $cCard
$btnClose.Location = New-Object System.Drawing.Point(388, 12)
$btnClose.Size = New-Object System.Drawing.Size(30, 30)
$btnClose.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnClose.Add_Click({ $form.Hide() })
$header.Controls.Add($btnClose)

# Toast Feedback Strip
$toastLbl = New-Object System.Windows.Forms.Label
$toastLbl.Text = ''
$toastLbl.Font = $fontSmall
$toastLbl.ForeColor = $cBlue
$toastLbl.Location = New-Object System.Drawing.Point(16, 60)
$toastLbl.Size = New-Object System.Drawing.Size(400, 18)
$form.Controls.Add($toastLbl)

function Show-Feedback([string]$msg, [bool]$isError = $false) {
  $toastLbl.ForeColor = if ($isError) { $cRose } else { $cGreen }
  $toastLbl.Text = $msg
}

# --- Card 1: One-Click Connection String ---
$cardConn = New-Object System.Windows.Forms.Panel
$cardConn.Location = New-Object System.Drawing.Point(14, 80)
$cardConn.Size = New-Object System.Drawing.Size(404, 118)
$cardConn.BackColor = $cCard
$form.Controls.Add($cardConn)

$lblConnTitle = New-Object System.Windows.Forms.Label
$lblConnTitle.Text = '本机一键连接串（粘贴到主前端或另一台电脑）'
$lblConnTitle.Font = $fontBold
$lblConnTitle.ForeColor = $cInk
$lblConnTitle.Location = New-Object System.Drawing.Point(14, 10)
$lblConnTitle.Size = New-Object System.Drawing.Size(376, 20)
$cardConn.Controls.Add($lblConnTitle)

$txtConn = New-Object System.Windows.Forms.TextBox
$txtConn.ReadOnly = $true
$txtConn.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
$txtConn.BackColor = $cDark
$txtConn.ForeColor = [System.Drawing.Color]::FromArgb(226, 232, 240)
$txtConn.Font = $fontMono
$txtConn.Location = New-Object System.Drawing.Point(14, 35)
$txtConn.Size = New-Object System.Drawing.Size(376, 24)
$cardConn.Controls.Add($txtConn)

$btnCopyConn = New-Object System.Windows.Forms.Button
$btnCopyConn.Text = '复制连接串'
$btnCopyConn.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnCopyConn.FlatAppearance.BorderSize = 0
$btnCopyConn.BackColor = $cBlue
$btnCopyConn.ForeColor = [System.Drawing.Color]::White
$btnCopyConn.Font = $fontBold
$btnCopyConn.Location = New-Object System.Drawing.Point(14, 70)
$btnCopyConn.Size = New-Object System.Drawing.Size(268, 34)
$btnCopyConn.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnCopyConn.Add_Click({
  if ($txtConn.Text) {
    [System.Windows.Forms.Clipboard]::SetText($txtConn.Text)
    Show-Feedback '✓ 已复制本机连接串，直接粘贴到另一台电脑即可配对'
  }
})
$cardConn.Controls.Add($btnCopyConn)

$btnRegen = New-Object System.Windows.Forms.Button
$btnRegen.Text = '重置密钥'
$btnRegen.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnRegen.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(203, 213, 225)
$btnRegen.BackColor = $cCard
$btnRegen.ForeColor = $cSub
$btnRegen.Location = New-Object System.Drawing.Point(290, 70)
$btnRegen.Size = New-Object System.Drawing.Size(100, 34)
$btnRegen.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnRegen.Add_Click({
  $r = Invoke-PanelApi -Path '/panel-api/regenerate-token' -Method 'POST'
  if ($r.ok) {
    Refresh-PanelData
    Show-Feedback '✓ 已生成新的访问密钥 Token'
  }
})
$cardConn.Controls.Add($btnRegen)

# --- Card 2: Seamless Bidirectional Clipboard Sync ---
$cardClip = New-Object System.Windows.Forms.Panel
$cardClip.Location = New-Object System.Drawing.Point(14, 208)
$cardClip.Size = New-Object System.Drawing.Size(404, 140)
$cardClip.BackColor = $cCard
$form.Controls.Add($cardClip)

$lblClipTitle = New-Object System.Windows.Forms.Label
$lblClipTitle.Text = '跨电脑无缝剪贴板同步（Ctrl+C / 截图双向互通）'
$lblClipTitle.Font = $fontBold
$lblClipTitle.ForeColor = $cInk
$lblClipTitle.Location = New-Object System.Drawing.Point(14, 10)
$lblClipTitle.Size = New-Object System.Drawing.Size(376, 20)
$cardClip.Controls.Add($lblClipTitle)

$chkClip = New-Object System.Windows.Forms.CheckBox
$chkClip.Text = '开启无缝双向同步（文字与截图自动推送到配对电脑）'
$chkClip.ForeColor = $cSub
$chkClip.Location = New-Object System.Drawing.Point(14, 34)
$chkClip.Size = New-Object System.Drawing.Size(376, 22)
$cardClip.Controls.Add($chkClip)

$txtPeer = New-Object System.Windows.Forms.TextBox
$txtPeer.Font = $fontMono
$txtPeer.Location = New-Object System.Drawing.Point(14, 64)
$txtPeer.Size = New-Object System.Drawing.Size(276, 24)
$cardClip.Controls.Add($txtPeer)

$btnPair = New-Object System.Windows.Forms.Button
$btnPair.Text = '双向配对'
$btnPair.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnPair.FlatAppearance.BorderSize = 0
$btnPair.BackColor = $cGreen
$btnPair.ForeColor = [System.Drawing.Color]::White
$btnPair.Font = $fontBold
$btnPair.Location = New-Object System.Drawing.Point(298, 62)
$btnPair.Size = New-Object System.Drawing.Size(92, 28)
$btnPair.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnPair.Add_Click({
  $raw = $txtPeer.Text.Trim()
  if (-not $raw -or -not $raw.Contains('|')) {
    Show-Feedback '请粘贴另一台电脑的完整连接串（格式：名称@IP:端口|密钥）' $true
    return
  }
  $parts = $raw.Split('|', 2)
  $left = $parts[0].Trim()
  $tok = $parts[1].Trim()
  $pName = ''
  $hp = $left
  if ($left.Contains('@')) {
    $at = $left.Split('@', 2)
    $pName = $at[0].Trim()
    $hp = $at[1].Trim()
  }
  $pHost = $hp
  $pPort = 3848
  if ($hp.Contains(':')) {
    $c = $hp.LastIndexOf(':')
    $pHost = $hp.Substring(0, $c).Trim()
    $pPort = [int]($hp.Substring($c + 1).Trim())
  }
  Show-Feedback '正在连接对端并建立双向同步...'
  $res = Invoke-PanelApi -Path '/panel-api/peers' -Method 'POST' -Body @{
    name = $pName
    host = $pHost
    port = $pPort
    token = $tok
    mutual = $true
  }
  if ($res -and $res.ok) {
    $txtPeer.Text = ''
    Refresh-PanelData
    Show-Feedback "✓ 已与 $pHost 建立剪贴板双向无缝同步！"
  } else {
    Show-Feedback '配对失败：请确认对方电脑已运行远程节点且 Tailscale 连通' $true
  }
})
$cardClip.Controls.Add($btnPair)

$lblPeerStatus = New-Object System.Windows.Forms.Label
$lblPeerStatus.Text = '当前未配对其他电脑（在上方粘贴另一台电脑的连接串即可配对）'
$lblPeerStatus.Font = $fontSmall
$lblPeerStatus.ForeColor = $cMuted
$lblPeerStatus.Location = New-Object System.Drawing.Point(14, 98)
$lblPeerStatus.Size = New-Object System.Drawing.Size(376, 34)
$cardClip.Controls.Add($lblPeerStatus)

# --- Card 3: Node Parameters & Permissions ---
$cardCfg = New-Object System.Windows.Forms.Panel
$cardCfg.Location = New-Object System.Drawing.Point(14, 358)
$cardCfg.Size = New-Object System.Drawing.Size(404, 270)
$cardCfg.BackColor = $cCard
$form.Controls.Add($cardCfg)

$lblCfgTitle = New-Object System.Windows.Forms.Label
$lblCfgTitle.Text = '节点参数与权限控制'
$lblCfgTitle.Font = $fontBold
$lblCfgTitle.ForeColor = $cInk
$lblCfgTitle.Location = New-Object System.Drawing.Point(14, 10)
$lblCfgTitle.Size = New-Object System.Drawing.Size(200, 20)
$cardCfg.Controls.Add($lblCfgTitle)

$lblName = New-Object System.Windows.Forms.Label
$lblName.Text = '设备名称'
$lblName.Font = $fontSmall
$lblName.ForeColor = $cMuted
$lblName.Location = New-Object System.Drawing.Point(14, 34)
$lblName.Size = New-Object System.Drawing.Size(170, 16)
$cardCfg.Controls.Add($lblName)

$txtName = New-Object System.Windows.Forms.TextBox
$txtName.Location = New-Object System.Drawing.Point(14, 52)
$txtName.Size = New-Object System.Drawing.Size(185, 24)
$cardCfg.Controls.Add($txtName)

$lblPort = New-Object System.Windows.Forms.Label
$lblPort.Text = '端口'
$lblPort.Font = $fontSmall
$lblPort.ForeColor = $cMuted
$lblPort.Location = New-Object System.Drawing.Point(210, 34)
$lblPort.Size = New-Object System.Drawing.Size(75, 16)
$cardCfg.Controls.Add($lblPort)

$txtPort = New-Object System.Windows.Forms.TextBox
$txtPort.Font = $fontMono
$txtPort.Location = New-Object System.Drawing.Point(210, 52)
$txtPort.Size = New-Object System.Drawing.Size(75, 24)
$cardCfg.Controls.Add($txtPort)

$lblBind = New-Object System.Windows.Forms.Label
$lblBind.Text = '监听网卡'
$lblBind.Font = $fontSmall
$lblBind.ForeColor = $cMuted
$lblBind.Location = New-Object System.Drawing.Point(295, 34)
$lblBind.Size = New-Object System.Drawing.Size(95, 16)
$cardCfg.Controls.Add($lblBind)

$txtBind = New-Object System.Windows.Forms.TextBox
$txtBind.Font = $fontMono
$txtBind.Location = New-Object System.Drawing.Point(295, 52)
$txtBind.Size = New-Object System.Drawing.Size(95, 24)
$cardCfg.Controls.Add($txtBind)

$chkWrite = New-Object System.Windows.Forms.CheckBox
$chkWrite.Text = '允许远程在线编辑与保存文件'
$chkWrite.ForeColor = $cSub
$chkWrite.Location = New-Object System.Drawing.Point(14, 86)
$chkWrite.Size = New-Object System.Drawing.Size(376, 22)
$cardCfg.Controls.Add($chkWrite)

$chkTerm = New-Object System.Windows.Forms.CheckBox
$chkTerm.Text = '允许远程终端访问（像 Remote-SSH 一样执行命令）'
$chkTerm.ForeColor = $cSub
$chkTerm.Location = New-Object System.Drawing.Point(14, 110)
$chkTerm.Size = New-Object System.Drawing.Size(376, 22)
$cardCfg.Controls.Add($chkTerm)

$chkDrives = New-Object System.Windows.Forms.CheckBox
$chkDrives.Text = '允许浏览全部本地盘符与桌面'
$chkDrives.ForeColor = $cSub
$chkDrives.Location = New-Object System.Drawing.Point(14, 134)
$chkDrives.Size = New-Object System.Drawing.Size(376, 22)
$cardCfg.Controls.Add($chkDrives)

$chkDav = New-Object System.Windows.Forms.CheckBox
$chkDav.Text = '开启 WebDAV 盘符服务（免 SMB 挂为资源管理器 Y 盘）'
$chkDav.ForeColor = $cSub
$chkDav.Location = New-Object System.Drawing.Point(14, 158)
$chkDav.Size = New-Object System.Drawing.Size(376, 22)
$cardCfg.Controls.Add($chkDav)

$chkAuto = New-Object System.Windows.Forms.CheckBox
$chkAuto.Text = 'Windows 开机后台静默自启（托盘常驻）'
$chkAuto.ForeColor = $cSub
$chkAuto.Location = New-Object System.Drawing.Point(14, 182)
$chkAuto.Size = New-Object System.Drawing.Size(376, 22)
$cardCfg.Controls.Add($chkAuto)

$btnSave = New-Object System.Windows.Forms.Button
$btnSave.Text = '保存配置并生效'
$btnSave.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnSave.FlatAppearance.BorderSize = 0
$btnSave.BackColor = $cBlue
$btnSave.ForeColor = [System.Drawing.Color]::White
$btnSave.Font = $fontBold
$btnSave.Location = New-Object System.Drawing.Point(14, 214)
$btnSave.Size = New-Object System.Drawing.Size(182, 34)
$btnSave.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnSave.Add_Click({
  $r1 = Invoke-PanelApi -Path '/panel-api/config' -Method 'PUT' -Body @{
    nodeName = $txtName.Text.Trim()
    port = [int]($txtPort.Text.Trim())
    bindHost = $txtBind.Text.Trim()
    allowWrite = $chkWrite.Checked
    allowTerminal = $chkTerm.Checked
    allowAllDrives = $chkDrives.Checked
    webdavEnabled = $chkDav.Checked
    clipboardSync = $chkClip.Checked
  }
  $null = Invoke-PanelApi -Path '/panel-api/autostart' -Method 'POST' -Body @{
    enabled = $chkAuto.Checked
  }
  if ($r1 -and $r1.ok) {
    Start-Sleep -Milliseconds 350
    Refresh-PanelData
    Show-Feedback '✓ 节点参数与 WebDAV / 自启配置已保存并生效'
  } else {
    Show-Feedback '保存失败，请检查端口是否被占用' $true
  }
})
$cardCfg.Controls.Add($btnSave)

$btnExportBat = New-Object System.Windows.Forms.Button
$btnExportBat.Text = '生成「映射为Y盘.bat」'
$btnExportBat.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnExportBat.FlatAppearance.BorderSize = 0
$btnExportBat.BackColor = $cDark
$btnExportBat.ForeColor = [System.Drawing.Color]::White
$btnExportBat.Font = $fontBold
$btnExportBat.Location = New-Object System.Drawing.Point(204, 214)
$btnExportBat.Size = New-Object System.Drawing.Size(186, 34)
$btnExportBat.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnExportBat.Add_Click({
  $res = Invoke-PanelApi -Path '/panel-api/export-mount-bat' -Method 'POST' -Body @{ drive = 'Y' }
  if ($res -and $res.ok -and $res.filePath) {
    Show-Feedback "✓ 已生成到桌面，传给另一台电脑双击即可挂载为 Y: 盘！"
    Start-Process explorer.exe -ArgumentList "/select,`"$($res.filePath)`""
  } else {
    Show-Feedback '生成挂载脚本失败，请确认节点正在运行' $true
  }
})
$cardCfg.Controls.Add($btnExportBat)

# --- Bottom Action Footer ---
$btnWebLog = New-Object System.Windows.Forms.Button
$btnWebLog.Text = '完整日志'
$btnWebLog.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnWebLog.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(203, 213, 225)
$btnWebLog.BackColor = $cCard
$btnWebLog.ForeColor = $cSub
$btnWebLog.Location = New-Object System.Drawing.Point(14, 640)
$btnWebLog.Size = New-Object System.Drawing.Size(124, 34)
$btnWebLog.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnWebLog.Add_Click({
  $p = Get-AgentPort
  Start-Process "http://127.0.0.1:$p/panel"
})
$form.Controls.Add($btnWebLog)

$btnRestart = New-Object System.Windows.Forms.Button
$btnRestart.Text = '重启节点'
$btnRestart.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnRestart.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(203, 213, 225)
$btnRestart.BackColor = $cCard
$btnRestart.ForeColor = $cSub
$btnRestart.Location = New-Object System.Drawing.Point(150, 640)
$btnRestart.Size = New-Object System.Drawing.Size(124, 34)
$btnRestart.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnRestart.Add_Click({
  if ($script:nodeProc -and -not $script:nodeProc.HasExited) {
    try { $script:nodeProc.Kill() } catch {}
  }
  $script:nodeProc = Start-AgentProcess
  Start-Sleep -Milliseconds 700
  Refresh-PanelData
  Show-Feedback '✓ 远程节点后台进程已重启'
})
$form.Controls.Add($btnRestart)

$btnQuit = New-Object System.Windows.Forms.Button
$btnQuit.Text = '退出并停止'
$btnQuit.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnQuit.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(253, 164, 175)
$btnQuit.BackColor = [System.Drawing.Color]::FromArgb(255, 241, 242)
$btnQuit.ForeColor = $cRose
$btnQuit.Font = $fontBold
$btnQuit.Location = New-Object System.Drawing.Point(286, 640)
$btnQuit.Size = New-Object System.Drawing.Size(132, 34)
$btnQuit.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnQuit.Add_Click({
  Exit-TrayApp
})
$form.Controls.Add($btnQuit)

function Position-NearTray {
  $wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
  $form.Location = New-Object System.Drawing.Point(($wa.Right - $form.Width - 12), ($wa.Bottom - $form.Height - 12))
}

function Refresh-PanelData {
  $st = Invoke-PanelApi -Path '/panel-api/status' -Method 'GET'
  if (-not $st) {
    $statusLbl.Text = '● 正在连接本地节点引擎...'
    $statusLbl.ForeColor = $cMuted
    return
  }
  $c = $st.config
  $statusLbl.Text = "● 运行中 · 端口 $($c.port) · PID #$($st.pid)"
  $statusLbl.ForeColor = $cGreen
  $notifyIcon.Text = "DeskCraft 协同节点 ($($c.nodeName):$($c.port))"

  $primaryHost = $st.network.hostname
  if ($st.network.tailscale -and $st.network.tailscale.Count -gt 0) {
    $primaryHost = $st.network.tailscale[0].ip
  } elseif ($st.network.lan -and $st.network.lan.Count -gt 0) {
    $primaryHost = $st.network.lan[0].ip
  }
  $txtConn.Text = "$($c.nodeName)@${primaryHost}:$($c.port)|$($c.token)"

  $txtName.Text = $c.nodeName
  $txtPort.Text = [string]$c.port
  $txtBind.Text = $c.bindHost
  $chkWrite.Checked = [bool]$c.allowWrite
  $chkTerm.Checked = [bool]$c.allowTerminal
  $chkDrives.Checked = [bool]$c.allowAllDrives
  $chkDav.Checked = if ($null -ne $c.webdavEnabled) { [bool]$c.webdavEnabled } else { $true }
  $chkClip.Checked = [bool]$c.clipboardSync
  $chkAuto.Checked = [bool]$st.autoStart

  if ($c.peers -and $c.peers.Count -gt 0) {
    $peerNames = ($c.peers | ForEach-Object { "$($_.name) ($($_.host))" }) -join '、'
    $lastHint = if ($st.lastClipboard) { " · 最近同步: $($st.lastClipboard.preview)" } else { '' }
    $lblPeerStatus.ForeColor = $cGreen
    $lblPeerStatus.Text = "✓ 已配对 ($($c.peers.Count))：$peerNames$lastHint"
  } else {
    $lblPeerStatus.ForeColor = $cMuted
    $lblPeerStatus.Text = '未配对：在上方粘贴另一台电脑的连接串点「双向配对」即可无缝复制粘贴'
  }
}

function Toggle-TrayPanel {
  if ($form.Visible) {
    $form.Hide()
  } else {
    Position-NearTray
    Refresh-PanelData
    $form.Show()
    $form.Activate()
  }
}

function Exit-TrayApp {
  if ($script:nodeProc -and -not $script:nodeProc.HasExited) {
    try { $script:nodeProc.Kill() } catch {}
  }
  $notifyIcon.Visible = $false
  $notifyIcon.Dispose()
  $form.Close()
  [System.Windows.Forms.Application]::Exit()
}

# Click outside popover -> gracefully hide back to system tray
$form.Add_Deactivate({
  if ($form.Visible) { $form.Hide() }
})

# System Tray Icon & Right-Click Quick Menu
$notifyIcon = New-Object System.Windows.Forms.NotifyIcon
$notifyIcon.Icon = New-TrayIcon
$notifyIcon.Text = "DeskCraft 协同节点"
$notifyIcon.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$mToggle = $menu.Items.Add('显示 / 隐藏托盘设置面板')
$mToggle.Font = New-Object System.Drawing.Font($mToggle.Font, [System.Drawing.FontStyle]::Bold)
$mToggle.Add_Click({ Toggle-TrayPanel })

$mCopy = $menu.Items.Add('复制本机一键连接串')
$mCopy.Add_Click({
  Refresh-PanelData
  if ($txtConn.Text) {
    [System.Windows.Forms.Clipboard]::SetText($txtConn.Text)
    $notifyIcon.ShowBalloonTip(2000, '已复制连接串', '直接粘贴到另一台电脑即可配对文件/剪贴板/终端', [System.Windows.Forms.ToolTipIcon]::Info)
  }
})

$menu.Items.Add('-') | Out-Null

$mRestart = $menu.Items.Add('重启后台节点')
$mRestart.Add_Click({
  if ($script:nodeProc -and -not $script:nodeProc.HasExited) {
    try { $script:nodeProc.Kill() } catch {}
  }
  $script:nodeProc = Start-AgentProcess
})

$mExit = $menu.Items.Add('退出并停止节点')
$mExit.Add_Click({ Exit-TrayApp })

$notifyIcon.ContextMenuStrip = $menu

# Left click on tray icon directly pops up the native panel!
$notifyIcon.Add_MouseClick({
  param($s, $e)
  if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) {
    Toggle-TrayPanel
  }
})

Refresh-PanelData

# Show native tray popover directly on manual start (NEVER opens a browser tab!)
if ($args -notcontains '--silent') {
  Position-NearTray
  $form.Show()
  $form.Activate()
}

[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex()
$mutex.Dispose()
