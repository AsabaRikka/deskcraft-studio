# DeskCraft Remote Agent — Windows System Tray Host (100% Portable)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'SilentlyContinue'
$agentDir = $PSScriptRoot
$agentScript = Join-Path $agentDir 'deskcraft-agent.mjs'
$configPath = Join-Path $agentDir 'agent-config.json'

# Single instance guard via Mutex
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, 'Global\DeskCraftRemoteAgentTrayMutex', [ref]$createdNew)
if (-not $createdNew) {
  # Already running -> just open control panel in browser
  $port = 3848
  if (Test-Path $configPath) {
    try { $port = (Get-Content $configPath -Raw | ConvertFrom-Json).port } catch {}
  }
  Start-Process "http://127.0.0.1:$port/panel"
  exit 0
}

function Get-AgentConfig {
  if (Test-Path $configPath) {
    try { return (Get-Content $configPath -Raw -Encoding UTF8 | ConvertFrom-Json) } catch {}
  }
  return [PSCustomObject]@{ nodeName = $env:COMPUTERNAME; port = 3848; token = '' }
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
  $whitePen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 2.4)
  $g.DrawRectangle($whitePen, 8, 9, 6, 6)
  $g.DrawRectangle($whitePen, 18, 9, 6, 6)
  $g.DrawRectangle($whitePen, 8, 18, 6, 6)
  $greenBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(52, 211, 153))
  $g.FillEllipse($greenBrush, 18, 18, 7, 7)
  $g.Dispose()
  $hIcon = $bmp.GetHicon()
  return [System.Drawing.Icon]::FromHandle($hIcon)
}

$script:nodeProc = Start-AgentProcess
Start-Sleep -Milliseconds 700
$cfg = Get-AgentConfig

$notifyIcon = New-Object System.Windows.Forms.NotifyIcon
$notifyIcon.Icon = New-TrayIcon
$notifyIcon.Text = "DeskCraft 远程节点 ($($cfg.nodeName):$($cfg.port))"
$notifyIcon.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$itemPanel = $menu.Items.Add('打开可视化控制面板')
$itemPanel.Font = New-Object System.Drawing.Font($itemPanel.Font, [System.Drawing.FontStyle]::Bold)
$itemPanel.Add_Click({
  $c = Get-AgentConfig
  Start-Process "http://127.0.0.1:$($c.port)/panel"
})

$itemCopy = $menu.Items.Add('复制连接信息到剪贴板')
$itemCopy.Add_Click({
  $c = Get-AgentConfig
  $tsIp = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -match '^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.' } | Select-Object -First 1).IPAddress
  $hostAddr = if ($tsIp) { $tsIp } else { $env:COMPUTERNAME }
  $conn = "$($c.nodeName)@${hostAddr}:$($c.port)|$($c.token)"
  [System.Windows.Forms.Clipboard]::SetText($conn)
  $notifyIcon.ShowBalloonTip(2500, '已复制远程连接串', '直接粘贴到主电脑的拾境前端「远程电脑」即可挂载', [System.Windows.Forms.ToolTipIcon]::Info)
})

$menu.Items.Add('-') | Out-Null

$itemRestart = $menu.Items.Add('重启远程节点服务')
$itemRestart.Add_Click({
  if ($script:nodeProc -and -not $script:nodeProc.HasExited) {
    try { $script:nodeProc.Kill() } catch {}
  }
  $script:nodeProc = Start-AgentProcess
  $notifyIcon.ShowBalloonTip(2000, '拾境远程节点', '节点服务已重新启动', [System.Windows.Forms.ToolTipIcon]::Info)
})

$itemExit = $menu.Items.Add('退出并停止服务')
$itemExit.Add_Click({
  if ($script:nodeProc -and -not $script:nodeProc.HasExited) {
    try { $script:nodeProc.Kill() } catch {}
  }
  $notifyIcon.Visible = $false
  $notifyIcon.Dispose()
  [System.Windows.Forms.Application]::Exit()
})

$notifyIcon.ContextMenuStrip = $menu
$notifyIcon.Add_DoubleClick({
  $c = Get-AgentConfig
  Start-Process "http://127.0.0.1:$($c.port)/panel"
})

$notifyIcon.ShowBalloonTip(3000, "拾境远程节点已启动 ($($cfg.nodeName))", "双击右下角托盘图标打开可视化设置面板", [System.Windows.Forms.ToolTipIcon]::Info)

# Auto-open panel on first launch unless --silent flag is passed
if ($args -notcontains '--silent') {
  Start-Process "http://127.0.0.1:$($cfg.port)/panel"
}

[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex()
$mutex.Dispose()
