# DeskCraft Remote Agent — Native Windows System Tray Popover Host (100% Portable)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Net.Http

[System.Windows.Forms.Application]::EnableVisualStyles()

$ErrorActionPreference = 'SilentlyContinue'
$agentDir = $PSScriptRoot
$agentScript = Join-Path $agentDir 'deskcraft-agent.mjs'
$configPath = Join-Path $agentDir 'agent-config.json'
$isSilent = ($args -contains '--silent')
$isReplace = ($args -contains '--replace')

# Single instance guard via Mutex (retries silently when hot-restarting via --replace)
$createdNew = $false
$mutex = $null
$maxAttempts = if ($isReplace) { 14 } else { 1 }
for ($attempt = 0; $attempt -lt $maxAttempts; $attempt++) {
  $mutex = New-Object System.Threading.Mutex($true, 'Global\DeskCraftRemoteAgentTrayMutex', [ref]$createdNew)
  if ($createdNew) { break }
  $mutex.Dispose()
  if ($isReplace) { Start-Sleep -Milliseconds 350 }
}

if (-not $createdNew) {
  if (-not $isSilent -and -not $isReplace) {
    [System.Windows.Forms.MessageBox]::Show(
      '拾境远程协同节点已在右下角系统托盘运行中，请直接点击托盘图标打开面板。',
      '拾境 DeskCraft 远程节点',
      [System.Windows.Forms.MessageBoxButtons]::OK,
      [System.Windows.Forms.MessageBoxIcon]::Information
    ) | Out-Null
  }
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
    [hashtable]$Body = $null,
    [int]$TimeoutSec = 10
  )
  $port = Get-AgentPort
  $uri = "http://127.0.0.1:$port$Path"
  try {
    if ($Body -ne $null) {
      $json = $Body | ConvertTo-Json -Depth 6 -Compress
      $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
      return Invoke-RestMethod -Uri $uri -Method $Method -Body $bytes -ContentType 'application/json; charset=utf-8' -TimeoutSec $TimeoutSec
    } else {
      return Invoke-RestMethod -Uri $uri -Method $Method -TimeoutSec $TimeoutSec
    }
  } catch {
    $errMsg = $null
    try {
      if ($_.Exception.Response) {
        $sr = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
        $rawErr = $sr.ReadToEnd()
        $sr.Dispose()
        $parsedErr = $rawErr | ConvertFrom-Json
        if ($parsedErr.error) { $errMsg = [string]$parsedErr.error }
      }
    } catch {}
    if ($errMsg) { return [PSCustomObject]@{ ok = $false; error = $errMsg } }
    return $null
  }
}

function Resolve-NodeExe {
  $cmd = Get-Command node -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -First 1
  if ($cmd -and (Test-Path $cmd)) { return $cmd }
  foreach ($cand in @('C:\Program Files\nodejs\node.exe', 'C:\Program Files (x86)\nodejs\node.exe', "$env:LOCALAPPDATA\Programs\nodejs\node.exe")) {
    if (Test-Path $cand) { return $cand }
  }
  return 'node'
}

function Start-AgentProcess {
  # Clear any stray orphan deskcraft-agent.mjs so port never collides with a zombie!
  try {
    Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object {
      $_.CommandLine -like '*deskcraft-agent.mjs*'
    } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 150
  } catch {}
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = Resolve-NodeExe
  $psi.Arguments = "`"$agentScript`""
  $psi.WorkingDirectory = $agentDir
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
  $psi.EnvironmentVariables['DESKCRAFT_TRAY_PID'] = [string]$PID
  return [System.Diagnostics.Process]::Start($psi)
}

function Test-LocalPortAlive {
  $port = Get-AgentPort
  try {
    $tcp = New-Object System.Net.Sockets.TcpClient
    $ar = $tcp.BeginConnect('127.0.0.1', $port, $null, $null)
    $ok = $ar.AsyncWaitHandle.WaitOne(250, $false)
    if ($ok -and $tcp.Connected) { $tcp.Close(); return $true }
    $tcp.Close()
  } catch {}
  return $false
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
# Native Floating Tray Popover Window (Compact 2-Tab Architecture)
# =========================================================================
$fontBase = New-Object System.Drawing.Font('Microsoft YaHei UI', 9)
$fontBold = New-Object System.Drawing.Font('Microsoft YaHei UI', 9, [System.Drawing.FontStyle]::Bold)
$fontTitle = New-Object System.Drawing.Font('Microsoft YaHei UI', 10.5, [System.Drawing.FontStyle]::Bold)
$fontSmall = New-Object System.Drawing.Font('Microsoft YaHei UI', 8)
$fontMono = New-Object System.Drawing.Font('Consolas', 8.5)

$cBg = [System.Drawing.Color]::FromArgb(246, 247, 249)
$cCard = [System.Drawing.Color]::White
$cInk = [System.Drawing.Color]::FromArgb(15, 23, 42)
$cSub = [System.Drawing.Color]::FromArgb(71, 85, 105)
$cMuted = [System.Drawing.Color]::FromArgb(100, 116, 139)
$cBorder = [System.Drawing.Color]::FromArgb(203, 213, 225)
$cBlue = [System.Drawing.Color]::FromArgb(37, 99, 235)
$cBlueSoft = [System.Drawing.Color]::FromArgb(239, 246, 255)
$cGreen = [System.Drawing.Color]::FromArgb(5, 150, 105)
$cDark = [System.Drawing.Color]::FromArgb(15, 23, 42)
$cRose = [System.Drawing.Color]::FromArgb(225, 29, 72)

$form = New-Object System.Windows.Forms.Form
$form.Text = '拾境 DeskCraft 远程协同节点'
$form.Size = New-Object System.Drawing.Size(436, 628)
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
$form.ShowInTaskbar = $false
$form.TopMost = $true
$form.BackColor = $cBg
$form.Font = $fontBase

$form.Add_Paint({
  param($s, $e)
  $pen = New-Object System.Drawing.Pen($cBorder, 1)
  $e.Graphics.DrawRectangle($pen, 0, 0, $s.Width - 1, $s.Height - 1)
  $pen.Dispose()
})

# Header Bar
$header = New-Object System.Windows.Forms.Panel
$header.Location = New-Object System.Drawing.Point(1, 1)
$header.Size = New-Object System.Drawing.Size(434, 54)
$header.BackColor = $cCard
$form.Controls.Add($header)

$logoLbl = New-Object System.Windows.Forms.Label
$logoLbl.Text = '拾'
$logoLbl.Font = New-Object System.Drawing.Font('Microsoft YaHei UI', 12, [System.Drawing.FontStyle]::Bold)
$logoLbl.ForeColor = [System.Drawing.Color]::White
$logoLbl.BackColor = $cBlue
$logoLbl.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
$logoLbl.Location = New-Object System.Drawing.Point(14, 10)
$logoLbl.Size = New-Object System.Drawing.Size(34, 34)
$header.Controls.Add($logoLbl)

$titleLbl = New-Object System.Windows.Forms.Label
$titleLbl.Text = '拾境 · 远程协同节点'
$titleLbl.Font = $fontTitle
$titleLbl.ForeColor = $cInk
$titleLbl.Location = New-Object System.Drawing.Point(58, 8)
$titleLbl.Size = New-Object System.Drawing.Size(210, 20)
$header.Controls.Add($titleLbl)

$statusLbl = New-Object System.Windows.Forms.Label
$statusLbl.Text = '● 运行中 · 端口 3848'
$statusLbl.Font = $fontSmall
$statusLbl.ForeColor = $cGreen
$statusLbl.Location = New-Object System.Drawing.Point(58, 30)
$statusLbl.Size = New-Object System.Drawing.Size(320, 16)
$header.Controls.Add($statusLbl)

$btnClose = New-Object System.Windows.Forms.Button
$btnClose.Text = '✕'
$btnClose.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnClose.FlatAppearance.BorderSize = 0
$btnClose.ForeColor = $cMuted
$btnClose.BackColor = $cCard
$btnClose.Location = New-Object System.Drawing.Point(392, 11)
$btnClose.Size = New-Object System.Drawing.Size(30, 30)
$btnClose.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnClose.Add_Click({ $form.Hide() })
$header.Controls.Add($btnClose)

# 2-Tab Navigation Bar
$tabBar = New-Object System.Windows.Forms.Panel
$tabBar.Location = New-Object System.Drawing.Point(14, 62)
$tabBar.Size = New-Object System.Drawing.Size(408, 34)
$tabBar.BackColor = [System.Drawing.Color]::FromArgb(226, 232, 240)
$form.Controls.Add($tabBar)

$btnTabDeploy = New-Object System.Windows.Forms.Button
$btnTabDeploy.Text = '一键部署与同步'
$btnTabDeploy.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnTabDeploy.FlatAppearance.BorderSize = 0
$btnTabDeploy.Font = $fontBold
$btnTabDeploy.Location = New-Object System.Drawing.Point(3, 3)
$btnTabDeploy.Size = New-Object System.Drawing.Size(200, 28)
$btnTabDeploy.Cursor = [System.Windows.Forms.Cursors]::Hand
$tabBar.Controls.Add($btnTabDeploy)

$btnTabConfig = New-Object System.Windows.Forms.Button
$btnTabConfig.Text = '本机参数与 Y 盘挂载'
$btnTabConfig.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnTabConfig.FlatAppearance.BorderSize = 0
$btnTabConfig.Font = $fontBold
$btnTabConfig.Location = New-Object System.Drawing.Point(205, 3)
$btnTabConfig.Size = New-Object System.Drawing.Size(200, 28)
$btnTabConfig.Cursor = [System.Windows.Forms.Cursors]::Hand
$tabBar.Controls.Add($btnTabConfig)

# Toast Feedback Strip
$toastLbl = New-Object System.Windows.Forms.Label
$toastLbl.Text = ''
$toastLbl.Font = $fontSmall
$toastLbl.ForeColor = $cBlue
$toastLbl.Location = New-Object System.Drawing.Point(14, 100)
$toastLbl.Size = New-Object System.Drawing.Size(408, 28)
$form.Controls.Add($toastLbl)

function Show-Feedback([string]$msg, [bool]$isError = $false) {
  $toastLbl.ForeColor = if ($isError) { $cRose } else { $cGreen }
  $toastLbl.Text = $msg
  $form.Refresh()
}

# =========================================================================
# TAB 1 PANEL: One-Click Tailscale Deploy / Push Updates + Clipboard Sync
# =========================================================================
$panelDeploy = New-Object System.Windows.Forms.Panel
$panelDeploy.Location = New-Object System.Drawing.Point(14, 130)
$panelDeploy.Size = New-Object System.Drawing.Size(408, 434)
$panelDeploy.BackColor = $cBg
$form.Controls.Add($panelDeploy)

# Card 1A: One-Click Deploy / Push Update to Target Tailscale PC
$cardDeploy = New-Object System.Windows.Forms.Panel
$cardDeploy.Location = New-Object System.Drawing.Point(0, 0)
$cardDeploy.Size = New-Object System.Drawing.Size(408, 224)
$cardDeploy.BackColor = $cCard
$panelDeploy.Controls.Add($cardDeploy)

$lblDepTitle = New-Object System.Windows.Forms.Label
$lblDepTitle.Text = '一键部署 / 推送更新到另一台电脑（装入 Documents）'
$lblDepTitle.Font = $fontBold
$lblDepTitle.ForeColor = $cInk
$lblDepTitle.Location = New-Object System.Drawing.Point(14, 10)
$lblDepTitle.Size = New-Object System.Drawing.Size(380, 20)
$cardDeploy.Controls.Add($lblDepTitle)

$lblDepSub = New-Object System.Windows.Forms.Label
$lblDepSub.Text = '目标 Tailscale IP 或主机名（如 harness 或 100.x.y.z）：'
$lblDepSub.Font = $fontSmall
$lblDepSub.ForeColor = $cMuted
$lblDepSub.Location = New-Object System.Drawing.Point(14, 32)
$lblDepSub.Size = New-Object System.Drawing.Size(380, 18)
$cardDeploy.Controls.Add($lblDepSub)

$txtTarget = New-Object System.Windows.Forms.TextBox
$txtTarget.Font = $fontMono
$txtTarget.Location = New-Object System.Drawing.Point(14, 54)
$txtTarget.Size = New-Object System.Drawing.Size(380, 24)
$cardDeploy.Controls.Add($txtTarget)

$chkMountPeer = New-Object System.Windows.Forms.CheckBox
$chkMountPeer.Text = '部署后自动双向 SMB 极速挂盘（真实容量 + 免代理）'
$chkMountPeer.ForeColor = $cSub
$chkMountPeer.Checked = $true
$chkMountPeer.Location = New-Object System.Drawing.Point(14, 84)
$chkMountPeer.Size = New-Object System.Drawing.Size(380, 20)
$cardDeploy.Controls.Add($chkMountPeer)

$btnDeployOne = New-Object System.Windows.Forms.Button
$btnDeployOne.Text = '一键部署 / 推送更新并建立连接'
$btnDeployOne.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnDeployOne.FlatAppearance.BorderSize = 0
$btnDeployOne.BackColor = $cBlue
$btnDeployOne.ForeColor = [System.Drawing.Color]::White
$btnDeployOne.Font = $fontBold
$btnDeployOne.Location = New-Object System.Drawing.Point(14, 110)
$btnDeployOne.Size = New-Object System.Drawing.Size(380, 34)
$btnDeployOne.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnDeployOne.Add_Click({
  $target = $txtTarget.Text.Trim()
  if (-not $target) {
    Show-Feedback '请先输入目标电脑的 Tailscale 地址（例如 harness 或 100.x.y.z）' $true
    return
  }
  $btnDeployOne.Enabled = $false
  $btnDeployOne.Text = '正在探测并部署 / 推送更新...'
  Show-Feedback "正在连接 $target 并推送最新节点程序..."
  $body = @{ target = $target }
  if ($chkMountPeer.Checked) { $body.mountDrive = 'Y' }
  $res = Invoke-PanelApi -Path '/panel-api/deploy-target' -Method 'POST' -Body $body -TimeoutSec 65
  $btnDeployOne.Enabled = $true
  $btnDeployOne.Text = '一键部署 / 推送更新并建立连接'

  if (-not $res) {
    Show-Feedback '调用本机部署接口超时或失败，请确认本机节点运行正常' $true
    return
  }
  if ($res.mode -eq 'push-update' -or $res.mode -eq 'ssh-install') {
    $lblDeployHint.ForeColor = $cGreen
    $lblDeployHint.Text = "✓ $($res.message)"
    Show-Feedback "✓ $($res.message)"
    if ($chkMountPeer.Checked) {
      $mSmb = Invoke-PanelApi -Path '/panel-api/mount-peer-smb' -Method 'POST' -Body @{ host = $res.host; mutual = $true; autoEnablePeer = $true } -TimeoutSec 60
      if ($mSmb -and $mSmb.ok) {
        Show-Feedback "✓ $($mSmb.message)"
      }
    }
    Refresh-PanelData
  } elseif ($res.mode -eq 'bootstrap-needed') {
    if ($res.oneLineCmd) {
      [System.Windows.Forms.Clipboard]::SetText([string]$res.oneLineCmd)
    }
    $lblDeployHint.ForeColor = $cBlue
    $lblDeployHint.Text = "首次部署命令已自动复制！在对方 PowerShell 粘贴运行一次（或双击桌面脚本）即装入 Documents 并自动回连，以后更新一键直推。"
    Show-Feedback "✓ 已复制首次部署命令并生成桌面脚本！"
    if ($res.batPath -and (Test-Path $res.batPath)) {
      Start-Process explorer.exe -ArgumentList "/select,`"$($res.batPath)`""
    }
  } else {
    Show-Feedback ($res.error -or '部署失败，请检查 Tailscale 连通性') $true
  }
})
$cardDeploy.Controls.Add($btnDeployOne)

$btnPushAll = New-Object System.Windows.Forms.Button
$btnPushAll.Text = '推送更新到全部已配对电脑'
$btnPushAll.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnPushAll.FlatAppearance.BorderSize = 0
$btnPushAll.BackColor = $cDark
$btnPushAll.ForeColor = [System.Drawing.Color]::White
$btnPushAll.Font = $fontBold
$btnPushAll.Location = New-Object System.Drawing.Point(14, 150)
$btnPushAll.Size = New-Object System.Drawing.Size(210, 30)
$btnPushAll.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnPushAll.Add_Click({
  $btnPushAll.Enabled = $false
  Show-Feedback '正在向全部已配对电脑推送最新代码并静默重启...'
  $res = Invoke-PanelApi -Path '/panel-api/push-all-updates' -Method 'POST' -Body @{} -TimeoutSec 35
  $btnPushAll.Enabled = $true
  if ($res -and $res.ok) {
    $lblDeployHint.ForeColor = $cGreen
    $lblDeployHint.Text = "✓ $($res.message)"
    Show-Feedback "✓ $($res.message)"
    Refresh-PanelData
  } else {
    Show-Feedback '暂无可直推的在线已配对电脑，请先填入地址部署一次' $true
  }
})
$cardDeploy.Controls.Add($btnPushAll)

$btnCopyBoot = New-Object System.Windows.Forms.Button
$btnCopyBoot.Text = '复制首次安装命令'
$btnCopyBoot.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnCopyBoot.FlatAppearance.BorderColor = $cBorder
$btnCopyBoot.BackColor = $cCard
$btnCopyBoot.ForeColor = $cSub
$btnCopyBoot.Location = New-Object System.Drawing.Point(232, 150)
$btnCopyBoot.Size = New-Object System.Drawing.Size(162, 30)
$btnCopyBoot.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnCopyBoot.Add_Click({
  $qs = if ($chkMountPeer.Checked) { '?mountDrive=Y' } else { '' }
  $res = Invoke-PanelApi -Path "/panel-api/bootstrap-command$qs" -Method 'GET'
  if ($res -and $res.oneLineCmd) {
    [System.Windows.Forms.Clipboard]::SetText([string]$res.oneLineCmd)
    Show-Feedback '✓ 已复制一行 PowerShell 部署命令，去另一台电脑粘贴运行即可自动安装到 Documents 并配对！'
  } else {
    Show-Feedback '获取安装命令失败' $true
  }
})
$cardDeploy.Controls.Add($btnCopyBoot)

$lblDeployHint = New-Object System.Windows.Forms.Label
$lblDeployHint.Text = '支持直推秒级更新（已装节点）、SSH 全自动部署，以及新电脑一行命令自动装入 Documents 并回连。'
$lblDeployHint.Font = $fontSmall
$lblDeployHint.ForeColor = $cMuted
$lblDeployHint.Location = New-Object System.Drawing.Point(14, 186)
$lblDeployHint.Size = New-Object System.Drawing.Size(380, 32)
$cardDeploy.Controls.Add($lblDeployHint)

# Card 1B: Paired Computers, Seamless Clipboard & Pull Update (on child PC)
$cardClip = New-Object System.Windows.Forms.Panel
$cardClip.Location = New-Object System.Drawing.Point(0, 234)
$cardClip.Size = New-Object System.Drawing.Size(408, 196)
$cardClip.BackColor = $cCard
$panelDeploy.Controls.Add($cardClip)

$lblClipTitle = New-Object System.Windows.Forms.Label
$lblClipTitle.UseMnemonic = $false
$lblClipTitle.Text = '已配对电脑 & 无缝剪贴板同步（Ctrl+C / 截图互通）'
$lblClipTitle.Font = $fontBold
$lblClipTitle.ForeColor = $cInk
$lblClipTitle.Location = New-Object System.Drawing.Point(14, 10)
$lblClipTitle.Size = New-Object System.Drawing.Size(380, 20)
$cardClip.Controls.Add($lblClipTitle)

$chkClip = New-Object System.Windows.Forms.CheckBox
$chkClip.Text = '开启无缝双向剪贴板同步（文字与截图自动推送到配对电脑）'
$chkClip.ForeColor = $cSub
$chkClip.Location = New-Object System.Drawing.Point(14, 34)
$chkClip.Size = New-Object System.Drawing.Size(380, 22)
$chkClip.Add_Click({
  $null = Invoke-PanelApi -Path '/panel-api/config' -Method 'PUT' -Body @{ clipboardSync = $chkClip.Checked }
  Show-Feedback $(if ($chkClip.Checked) { '✓ 已开启无缝双向剪贴板同步' } else { '已暂停剪贴板自动同步' })
})
$cardClip.Controls.Add($chkClip)

$lblPeerStatus = New-Object System.Windows.Forms.Label
$lblPeerStatus.Text = '当前未配对其他电脑（使用上方一键部署，或在下方手动粘贴连接串）'
$lblPeerStatus.Font = $fontSmall
$lblPeerStatus.ForeColor = $cMuted
$lblPeerStatus.Location = New-Object System.Drawing.Point(14, 60)
$lblPeerStatus.Size = New-Object System.Drawing.Size(380, 34)
$cardClip.Controls.Add($lblPeerStatus)

$txtPeer = New-Object System.Windows.Forms.TextBox
$txtPeer.Font = $fontMono
$txtPeer.Location = New-Object System.Drawing.Point(14, 100)
$txtPeer.Size = New-Object System.Drawing.Size(280, 24)
$cardClip.Controls.Add($txtPeer)

$btnPair = New-Object System.Windows.Forms.Button
$btnPair.Text = '手动配对'
$btnPair.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnPair.FlatAppearance.BorderSize = 0
$btnPair.BackColor = $cGreen
$btnPair.ForeColor = [System.Drawing.Color]::White
$btnPair.Font = $fontBold
$btnPair.Location = New-Object System.Drawing.Point(302, 98)
$btnPair.Size = New-Object System.Drawing.Size(92, 28)
$btnPair.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnPair.Add_Click({
  $raw = $txtPeer.Text.Trim()
  if (-not $raw -or -not $raw.Contains('|')) {
    Show-Feedback '手动配对格式：名称@IP:端口|密钥' $true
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
    Show-Feedback "✓ 已与 $pHost 建立双向无缝同步！"
  } else {
    Show-Feedback '配对失败：请确认对方节点已运行且 Tailscale 连通' $true
  }
})
$cardClip.Controls.Add($btnPair)

$btnMountPeerNow = New-Object System.Windows.Forms.Button
$btnMountPeerNow.Text = '双向 SMB 极速挂盘（推荐）'
$btnMountPeerNow.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnMountPeerNow.FlatAppearance.BorderSize = 0
$btnMountPeerNow.BackColor = $cGreen
$btnMountPeerNow.ForeColor = [System.Drawing.Color]::White
$btnMountPeerNow.Font = $fontBold
$btnMountPeerNow.Location = New-Object System.Drawing.Point(14, 140)
$btnMountPeerNow.Size = New-Object System.Drawing.Size(188, 32)
$btnMountPeerNow.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnMountPeerNow.Add_Click({
  $btnMountPeerNow.Enabled = $false
  Show-Feedback '正在通过 SMB 3.1.1 双向挂载对端全部硬盘（真实容量）...'
  $r = Invoke-PanelApi -Path '/panel-api/mount-peer-smb' -Method 'POST' -Body @{ mutual = $true; autoEnablePeer = $true } -TimeoutSec 90
  $btnMountPeerNow.Enabled = $true
  if ($r -and $r.ok) {
    Show-Feedback "✓ $($r.message)"
    Start-Process explorer.exe 'shell:MyComputerFolder'
  } else {
    $msg = if ($r -and $r.error) { [string]$r.error } else { 'SMB 挂载未完成：请确认两边均已开启本机 SMB 共享（点右侧按钮）' }
    Show-Feedback $msg $true
  }
})
$cardClip.Controls.Add($btnMountPeerNow)

$btnEnableSmbQuick = New-Object System.Windows.Forms.Button
$btnEnableSmbQuick.Text = '开启本机 SMB 整盘共享'
$btnEnableSmbQuick.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnEnableSmbQuick.FlatAppearance.BorderColor = $cBorder
$btnEnableSmbQuick.BackColor = $cDark
$btnEnableSmbQuick.ForeColor = [System.Drawing.Color]::White
$btnEnableSmbQuick.Font = $fontBold
$btnEnableSmbQuick.Location = New-Object System.Drawing.Point(210, 140)
$btnEnableSmbQuick.Size = New-Object System.Drawing.Size(184, 32)
$btnEnableSmbQuick.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnEnableSmbQuick.Add_Click({
  $btnEnableSmbQuick.Enabled = $false
  Show-Feedback '正在申请管理员授权开启本机 SMB 极速整盘共享（仅需一次）...'
  $r = Invoke-PanelApi -Path '/panel-api/smb-enable' -Method 'POST' -Body @{} -TimeoutSec 95
  $btnEnableSmbQuick.Enabled = $true
  if ($r -and $r.ok) {
    Refresh-PanelData
    Show-Feedback "✓ $($r.message)"
  } else {
    $msg = if ($r -and $r.error) { [string]$r.error } else { '开启 SMB 共享失败或取消了管理员授权' }
    Show-Feedback $msg $true
  }
})
$cardClip.Controls.Add($btnEnableSmbQuick)

$btnPullMaster = New-Object System.Windows.Forms.Button
$btnPullMaster.Text = '从主电脑同步最新版'
$btnPullMaster.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnPullMaster.FlatAppearance.BorderColor = $cBorder
$btnPullMaster.BackColor = $cBlueSoft
$btnPullMaster.ForeColor = $cBlue
$btnPullMaster.Font = $fontBold
$btnPullMaster.Location = New-Object System.Drawing.Point(210, 140)
$btnPullMaster.Size = New-Object System.Drawing.Size(184, 32)
$btnPullMaster.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnPullMaster.Visible = $false
$btnPullMaster.Add_Click({
  Show-Feedback '正在检查主电脑版本并同步更新...'
  $r = Invoke-PanelApi -Path '/panel-api/pull-update' -Method 'POST' -Body @{} -TimeoutSec 25
  if ($r -and $r.updated) {
    Show-Feedback "✓ $($r.message)"
  } elseif ($r -and $r.checked) {
    Show-Feedback "✓ 当前已是最新版 ($($r.version))，无需更新"
  } else {
    Show-Feedback ($r.reason -or '连接主电脑检查更新失败') $true
  }
})
$cardClip.Controls.Add($btnPullMaster)

# =========================================================================
# TAB 2 PANEL: Local Connection String, Node Params, WebDAV Y: Drive
# =========================================================================
$panelConfig = New-Object System.Windows.Forms.Panel
$panelConfig.Location = New-Object System.Drawing.Point(14, 130)
$panelConfig.Size = New-Object System.Drawing.Size(408, 434)
$panelConfig.BackColor = $cBg
$panelConfig.Visible = $false
$form.Controls.Add($panelConfig)

# Card 2A: One-Click Connection String
$cardConn = New-Object System.Windows.Forms.Panel
$cardConn.Location = New-Object System.Drawing.Point(0, 0)
$cardConn.Size = New-Object System.Drawing.Size(408, 118)
$cardConn.BackColor = $cCard
$panelConfig.Controls.Add($cardConn)

$lblConnTitle = New-Object System.Windows.Forms.Label
$lblConnTitle.Text = '本机一键连接串（粘贴到主前端或其他电脑）'
$lblConnTitle.Font = $fontBold
$lblConnTitle.ForeColor = $cInk
$lblConnTitle.Location = New-Object System.Drawing.Point(14, 10)
$lblConnTitle.Size = New-Object System.Drawing.Size(380, 20)
$cardConn.Controls.Add($lblConnTitle)

$txtConn = New-Object System.Windows.Forms.TextBox
$txtConn.ReadOnly = $true
$txtConn.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
$txtConn.BackColor = $cDark
$txtConn.ForeColor = [System.Drawing.Color]::FromArgb(226, 232, 240)
$txtConn.Font = $fontMono
$txtConn.Location = New-Object System.Drawing.Point(14, 35)
$txtConn.Size = New-Object System.Drawing.Size(380, 24)
$cardConn.Controls.Add($txtConn)

$btnCopyConn = New-Object System.Windows.Forms.Button
$btnCopyConn.Text = '复制连接串'
$btnCopyConn.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnCopyConn.FlatAppearance.BorderSize = 0
$btnCopyConn.BackColor = $cBlue
$btnCopyConn.ForeColor = [System.Drawing.Color]::White
$btnCopyConn.Font = $fontBold
$btnCopyConn.Location = New-Object System.Drawing.Point(14, 70)
$btnCopyConn.Size = New-Object System.Drawing.Size(270, 34)
$btnCopyConn.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnCopyConn.Add_Click({
  if ($txtConn.Text) {
    [System.Windows.Forms.Clipboard]::SetText($txtConn.Text)
    Show-Feedback '✓ 已复制本机连接串'
  }
})
$cardConn.Controls.Add($btnCopyConn)

$btnRegen = New-Object System.Windows.Forms.Button
$btnRegen.Text = '重置密钥'
$btnRegen.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnRegen.FlatAppearance.BorderColor = $cBorder
$btnRegen.BackColor = $cCard
$btnRegen.ForeColor = $cSub
$btnRegen.Location = New-Object System.Drawing.Point(292, 70)
$btnRegen.Size = New-Object System.Drawing.Size(102, 34)
$btnRegen.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnRegen.Add_Click({
  $r = Invoke-PanelApi -Path '/panel-api/regenerate-token' -Method 'POST'
  if ($r -and $r.ok) {
    Refresh-PanelData
    Show-Feedback '✓ 已生成新的访问密钥 Token'
  }
})
$cardConn.Controls.Add($btnRegen)

# Card 2B: Node Parameters, WebDAV Y-Drive & Auto-Start
$cardCfg = New-Object System.Windows.Forms.Panel
$cardCfg.Location = New-Object System.Drawing.Point(0, 128)
$cardCfg.Size = New-Object System.Drawing.Size(408, 296)
$cardCfg.BackColor = $cCard
$panelConfig.Controls.Add($cardCfg)

$lblCfgTitle = New-Object System.Windows.Forms.Label
$lblCfgTitle.Text = '节点参数、WebDAV 盘符与权限控制'
$lblCfgTitle.Font = $fontBold
$lblCfgTitle.ForeColor = $cInk
$lblCfgTitle.Location = New-Object System.Drawing.Point(14, 10)
$lblCfgTitle.Size = New-Object System.Drawing.Size(280, 20)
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
$txtName.Size = New-Object System.Drawing.Size(188, 24)
$cardCfg.Controls.Add($txtName)

$lblPort = New-Object System.Windows.Forms.Label
$lblPort.Text = '端口'
$lblPort.Font = $fontSmall
$lblPort.ForeColor = $cMuted
$lblPort.Location = New-Object System.Drawing.Point(212, 34)
$lblPort.Size = New-Object System.Drawing.Size(75, 16)
$cardCfg.Controls.Add($lblPort)

$txtPort = New-Object System.Windows.Forms.TextBox
$txtPort.Font = $fontMono
$txtPort.Location = New-Object System.Drawing.Point(212, 52)
$txtPort.Size = New-Object System.Drawing.Size(75, 24)
$cardCfg.Controls.Add($txtPort)

$lblBind = New-Object System.Windows.Forms.Label
$lblBind.Text = '监听网卡'
$lblBind.Font = $fontSmall
$lblBind.ForeColor = $cMuted
$lblBind.Location = New-Object System.Drawing.Point(297, 34)
$lblBind.Size = New-Object System.Drawing.Size(97, 16)
$cardCfg.Controls.Add($lblBind)

$txtBind = New-Object System.Windows.Forms.TextBox
$txtBind.Font = $fontMono
$txtBind.Location = New-Object System.Drawing.Point(297, 52)
$txtBind.Size = New-Object System.Drawing.Size(97, 24)
$cardCfg.Controls.Add($txtBind)

$chkWrite = New-Object System.Windows.Forms.CheckBox
$chkWrite.Text = '允许远程在线编辑与保存文件'
$chkWrite.ForeColor = $cSub
$chkWrite.Location = New-Object System.Drawing.Point(14, 86)
$chkWrite.Size = New-Object System.Drawing.Size(380, 22)
$cardCfg.Controls.Add($chkWrite)

$chkTerm = New-Object System.Windows.Forms.CheckBox
$chkTerm.Text = '允许远程终端访问（像 Remote-SSH 一样执行命令）'
$chkTerm.ForeColor = $cSub
$chkTerm.Location = New-Object System.Drawing.Point(14, 110)
$chkTerm.Size = New-Object System.Drawing.Size(380, 22)
$cardCfg.Controls.Add($chkTerm)

$chkDrives = New-Object System.Windows.Forms.CheckBox
$chkDrives.Text = '允许浏览全部本地盘符与桌面'
$chkDrives.ForeColor = $cSub
$chkDrives.Location = New-Object System.Drawing.Point(14, 134)
$chkDrives.Size = New-Object System.Drawing.Size(380, 22)
$cardCfg.Controls.Add($chkDrives)

$chkDav = New-Object System.Windows.Forms.CheckBox
$chkDav.Text = '开启 WebDAV 盘符服务（免 SMB 挂为资源管理器 Y 盘）'
$chkDav.ForeColor = $cSub
$chkDav.Location = New-Object System.Drawing.Point(14, 158)
$chkDav.Size = New-Object System.Drawing.Size(380, 22)
$cardCfg.Controls.Add($chkDav)

$chkAuto = New-Object System.Windows.Forms.CheckBox
$chkAuto.Text = 'Windows 开机后台静默自启（托盘常驻）'
$chkAuto.ForeColor = $cSub
$chkAuto.Location = New-Object System.Drawing.Point(14, 182)
$chkAuto.Size = New-Object System.Drawing.Size(380, 22)
$cardCfg.Controls.Add($chkAuto)

$lblDirPath = New-Object System.Windows.Forms.Label
$lblDirPath.Text = "节点目录：$agentDir"
$lblDirPath.Font = $fontSmall
$lblDirPath.ForeColor = $cMuted
$lblDirPath.Location = New-Object System.Drawing.Point(14, 210)
$lblDirPath.Size = New-Object System.Drawing.Size(380, 20)
$cardCfg.Controls.Add($lblDirPath)

$btnSave = New-Object System.Windows.Forms.Button
$btnSave.Text = '保存配置并生效'
$btnSave.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnSave.FlatAppearance.BorderSize = 0
$btnSave.BackColor = $cBlue
$btnSave.ForeColor = [System.Drawing.Color]::White
$btnSave.Font = $fontBold
$btnSave.Location = New-Object System.Drawing.Point(14, 240)
$btnSave.Size = New-Object System.Drawing.Size(184, 34)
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
$btnExportBat.Location = New-Object System.Drawing.Point(206, 240)
$btnExportBat.Size = New-Object System.Drawing.Size(188, 34)
$btnExportBat.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnExportBat.Add_Click({
  $res = Invoke-PanelApi -Path '/panel-api/export-mount-bat' -Method 'POST' -Body @{ drive = 'Y' }
  if ($res -and $res.ok -and $res.filePath) {
    Show-Feedback '✓ 已生成到桌面，传给另一台电脑双击即可挂载为 Y: 盘！'
    Start-Process explorer.exe -ArgumentList "/select,`"$($res.filePath)`""
  } else {
    Show-Feedback '生成挂载脚本失败，请确认节点正在运行' $true
  }
})
$cardCfg.Controls.Add($btnExportBat)

# Tab Switcher Logic
function Select-Tab([string]$name) {
  if ($name -eq 'deploy') {
    $panelDeploy.Visible = $true
    $panelConfig.Visible = $false
    $btnTabDeploy.BackColor = $cCard
    $btnTabDeploy.ForeColor = $cBlue
    $btnTabConfig.BackColor = [System.Drawing.Color]::FromArgb(226, 232, 240)
    $btnTabConfig.ForeColor = $cSub
  } else {
    $panelDeploy.Visible = $false
    $panelConfig.Visible = $true
    $btnTabConfig.BackColor = $cCard
    $btnTabConfig.ForeColor = $cBlue
    $btnTabDeploy.BackColor = [System.Drawing.Color]::FromArgb(226, 232, 240)
    $btnTabDeploy.ForeColor = $cSub
  }
}
$btnTabDeploy.Add_Click({ Select-Tab 'deploy' })
$btnTabConfig.Add_Click({ Select-Tab 'config' })
Select-Tab 'deploy'

# --- Persistent Bottom Action Footer ---
$btnWebLog = New-Object System.Windows.Forms.Button
$btnWebLog.Text = '完整日志'
$btnWebLog.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
$btnWebLog.FlatAppearance.BorderColor = $cBorder
$btnWebLog.BackColor = $cCard
$btnWebLog.ForeColor = $cSub
$btnWebLog.Location = New-Object System.Drawing.Point(14, 574)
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
$btnRestart.FlatAppearance.BorderColor = $cBorder
$btnRestart.BackColor = $cCard
$btnRestart.ForeColor = $cSub
$btnRestart.Location = New-Object System.Drawing.Point(150, 574)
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
$btnQuit.Location = New-Object System.Drawing.Point(286, 574)
$btnQuit.Size = New-Object System.Drawing.Size(136, 34)
$btnQuit.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnQuit.Add_Click({ Exit-TrayApp })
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
  $verTag = if ($st.bundleVersion) { " · v$($st.bundleVersion)" } else { '' }
  $statusLbl.Text = "● 运行中 · 端口 $($c.port)$verTag · PID #$($st.pid)"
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
    $lastHint = if ($st.lastClipboard) { " · 剪贴板: $($st.lastClipboard.preview)" } else { '' }
    $lblPeerStatus.ForeColor = $cGreen
    $lblPeerStatus.Text = "✓ 已配对 ($($c.peers.Count))：$peerNames$lastHint"
    if (-not $txtTarget.Text.Trim()) {
      $txtTarget.Text = [string]$c.peers[0].host
    }
  } else {
    $lblPeerStatus.ForeColor = $cMuted
    $lblPeerStatus.Text = '尚未配对电脑：在上方输入目标 Tailscale 地址点一键部署即可自动配对'
  }

  if ($st.smbStatus -and $st.smbStatus.ready) {
    $shStr = ($st.smbStatus.shares | ForEach-Object { $_.letter }) -join '/'
    $btnEnableSmbQuick.Text = "✓ SMB 整盘已开 ($shStr)"
    $btnEnableSmbQuick.BackColor = $cBlueSoft
    $btnEnableSmbQuick.ForeColor = $cBlue
  } else {
    $btnEnableSmbQuick.Text = '开启本机 SMB 整盘共享'
    $btnEnableSmbQuick.BackColor = $cDark
    $btnEnableSmbQuick.ForeColor = [System.Drawing.Color]::White
  }

  if ($c.updateSource -and $c.updateSource.host) {
    $btnPullMaster.Text = '从主电脑同步最新版'
    $btnPullMaster.Visible = $true
    $btnEnableSmbQuick.Visible = $false
  } else {
    $btnPullMaster.Visible = $false
    $btnEnableSmbQuick.Visible = $true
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
$notifyIcon.Text = 'DeskCraft 协同节点'
$notifyIcon.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$mToggle = $menu.Items.Add('显示 / 隐藏托盘面板')
$mToggle.Font = New-Object System.Drawing.Font($mToggle.Font, [System.Drawing.FontStyle]::Bold)
$mToggle.Add_Click({ Toggle-TrayPanel })

$mPushAll = $menu.Items.Add('一键推送更新到全部已配对电脑')
$mPushAll.Add_Click({
  $r = Invoke-PanelApi -Path '/panel-api/push-all-updates' -Method 'POST' -Body @{} -TimeoutSec 35
  if ($r -and $r.ok) {
    $notifyIcon.ShowBalloonTip(2500, '推送更新完成', [string]$r.message, [System.Windows.Forms.ToolTipIcon]::Info)
  } else {
    $notifyIcon.ShowBalloonTip(2500, '推送更新提示', '暂无在线已配对电脑，请打开托盘面板先部署目标电脑', [System.Windows.Forms.ToolTipIcon]::Warning)
  }
})

$mMountSmb = $menu.Items.Add('双向 SMB 极速挂盘（真实容量 · 免代理）')
$mMountSmb.Add_Click({
  $r = Invoke-PanelApi -Path '/panel-api/mount-peer-smb' -Method 'POST' -Body @{ mutual = $true; autoEnablePeer = $true } -TimeoutSec 90
  if ($r -and $r.ok) {
    $notifyIcon.ShowBalloonTip(3000, 'SMB 极速挂盘成功', [string]$r.message, [System.Windows.Forms.ToolTipIcon]::Info)
    Start-Process explorer.exe 'shell:MyComputerFolder'
  } else {
    $notifyIcon.ShowBalloonTip(3000, 'SMB 挂盘提示', '请先在托盘面板开启两边本机 SMB 整盘共享', [System.Windows.Forms.ToolTipIcon]::Warning)
  }
})

$mCopy = $menu.Items.Add('复制本机一键连接串')
$mCopy.Add_Click({
  Refresh-PanelData
  if ($txtConn.Text) {
    [System.Windows.Forms.Clipboard]::SetText($txtConn.Text)
    $notifyIcon.ShowBalloonTip(2000, '已复制连接串', '直接粘贴到另一台电脑即可配对', [System.Windows.Forms.ToolTipIcon]::Info)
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

# Auto-heal Watchdog: checks BOTH process existence AND local port reachability!
$script:unhealthyTicks = 0
$watchdog = New-Object System.Windows.Forms.Timer
$watchdog.Interval = 4000
$watchdog.Add_Tick({
  $alive = ($script:nodeProc -and -not $script:nodeProc.HasExited -and (Test-LocalPortAlive))
  if ($alive) {
    $script:unhealthyTicks = 0
    return
  }
  $script:unhealthyTicks++
  if (-not $script:nodeProc -or $script:nodeProc.HasExited -or $script:unhealthyTicks -ge 2) {
    $script:unhealthyTicks = 0
    try { if ($script:nodeProc -and -not $script:nodeProc.HasExited) { $script:nodeProc.Kill() } } catch {}
    try { $script:nodeProc = Start-AgentProcess } catch {}
    Start-Sleep -Milliseconds 600
    if ($form.Visible) { Refresh-PanelData }
  }
})
$watchdog.Start()

Refresh-PanelData

# Show native tray popover directly on manual start (NEVER opens a browser tab!)
if (-not $isSilent) {
  Position-NearTray
  $form.Show()
  $form.Activate()
}

[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex()
$mutex.Dispose()
