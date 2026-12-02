# DeskCraft Remote Agent — Modern Rounded WPF Floating Tray Popover (100% Zero-Dep Portable)
Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'SilentlyContinue'
$agentDir = $PSScriptRoot
$agentScript = Join-Path $agentDir 'deskcraft-agent.mjs'
$configPath = Join-Path $agentDir 'agent-config.json'
$isSilent = ($args -contains '--silent')
$isReplace = ($args -contains '--replace')

# Single instance guard via Mutex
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
  # Signal the already-running tray instance to pop open its panel immediately!
  try {
    $showEv = [System.Threading.EventWaitHandle]::OpenExisting('Global\DeskCraftRemoteAgentShowPanel')
    $showEv.Set() | Out-Null
    $showEv.Dispose()
  } catch {
    if (-not $isSilent -and -not $isReplace) {
      [System.Windows.Forms.MessageBox]::Show(
        '拾境远程协同节点已在右下角系统托盘运行中，请直接点击托盘图标打开面板。',
        '拾境 DeskCraft 远程节点',
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Information
      ) | Out-Null
    }
  }
  exit 0
}

$script:showPanelEvent = New-Object System.Threading.EventWaitHandle($false, [System.Threading.EventResetMode]::AutoReset, 'Global\DeskCraftRemoteAgentShowPanel')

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
    [int]$TimeoutSec = 12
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
# Modern Rounded WPF Floating Card UI (Inspired by clean pill-card design)
# =========================================================================
[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="拾境 DeskCraft 远程协同节点"
        Width="448" Height="556"
        WindowStyle="None" AllowsTransparency="True" Background="Transparent"
        ResizeMode="NoResize" ShowInTaskbar="False" Topmost="True"
        FontFamily="Microsoft YaHei UI">
  <Window.Resources>
    <Style x:Key="PillTabBtn" TargetType="Button">
      <Setter Property="Background" Value="Transparent"/>
      <Setter Property="Foreground" Value="#475569"/>
      <Setter Property="BorderThickness" Value="0"/>
      <Setter Property="Padding" Value="10,5"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="bd" Background="{TemplateBinding Background}" CornerRadius="9" Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="bd" Property="Opacity" Value="0.88"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="IconBtn" TargetType="Button">
      <Setter Property="Background" Value="Transparent"/>
      <Setter Property="Foreground" Value="#64748B"/>
      <Setter Property="BorderThickness" Value="0"/>
      <Setter Property="Width" Value="28"/>
      <Setter Property="Height" Value="28"/>
      <Setter Property="FontSize" Value="13"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="bd" Background="{TemplateBinding Background}" CornerRadius="8">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="bd" Property="Background" Value="#E2E8F0"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="SoftBlueBtn" TargetType="Button">
      <Setter Property="Background" Value="#EDF4FF"/>
      <Setter Property="Foreground" Value="#2563EB"/>
      <Setter Property="BorderBrush" Value="#BFDBFE"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="12,6"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="bd" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}" CornerRadius="10" Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="bd" Property="Background" Value="#DBEAFE"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False">
                <Setter TargetName="bd" Property="Opacity" Value="0.5"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="MiniPillBtn" TargetType="Button">
      <Setter Property="Background" Value="#F1F5F9"/>
      <Setter Property="Foreground" Value="#1E293B"/>
      <Setter Property="BorderBrush" Value="#E2E8F0"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="9,3.5"/>
      <Setter Property="FontSize" Value="11.5"/>
      <Setter Property="FontWeight" Value="SemiBold"/>
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="Button">
            <Border x:Name="bd" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}" CornerRadius="8" Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsMouseOver" Value="True">
                <Setter TargetName="bd" Property="Background" Value="#E2E8F0"/>
              </Trigger>
              <Trigger Property="IsEnabled" Value="False">
                <Setter TargetName="bd" Property="Opacity" Value="0.5"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="PillToggle" TargetType="CheckBox">
      <Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="CheckBox">
            <Border x:Name="track" Width="36" Height="20" CornerRadius="10" Background="#CBD5E1" Padding="2">
              <Ellipse x:Name="knob" Width="16" Height="16" Fill="White" HorizontalAlignment="Left">
                <Ellipse.Effect>
                  <DropShadowEffect BlurRadius="3" ShadowDepth="1" Opacity="0.2"/>
                </Ellipse.Effect>
              </Ellipse>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsChecked" Value="True">
                <Setter TargetName="track" Property="Background" Value="#2563EB"/>
                <Setter TargetName="knob" Property="HorizontalAlignment" Value="Right"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>

    <Style x:Key="RoundedTextBox" TargetType="TextBox">
      <Setter Property="Background" Value="White"/>
      <Setter Property="Foreground" Value="#0F172A"/>
      <Setter Property="BorderBrush" Value="#E2E8F0"/>
      <Setter Property="BorderThickness" Value="1"/>
      <Setter Property="Padding" Value="10,6"/>
      <Setter Property="FontSize" Value="12"/>
      <Setter Property="VerticalContentAlignment" Value="Center"/>
      <Setter Property="Template">
        <Setter.Value>
          <ControlTemplate TargetType="TextBox">
            <Border x:Name="bd" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}" CornerRadius="10">
              <ScrollViewer x:Name="PART_ContentHost" Margin="2,0"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="IsFocused" Value="True">
                <Setter TargetName="bd" Property="BorderBrush" Value="#3B82F6"/>
              </Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate>
        </Setter.Value>
      </Setter>
    </Style>
  </Window.Resources>

  <!-- Outer Shadow Wrapper -->
  <Grid Margin="12">
    <Border Background="#F5F6F8" BorderBrush="#E2E8F0" BorderThickness="1" CornerRadius="18">
      <Border.Effect>
        <DropShadowEffect Color="#0F172A" BlurRadius="22" ShadowDepth="4" Opacity="0.16"/>
      </Border.Effect>
      <Grid>
        <Grid.RowDefinitions>
          <RowDefinition Height="Auto"/>
          <RowDefinition Height="*"/>
          <RowDefinition Height="Auto"/>
        </Grid.RowDefinitions>

        <!-- TOP HEADER: Segmented Pill Tabs + Refresh / Pin / Close -->
        <Border Grid.Row="0" Background="#FAFBFD" CornerRadius="18,18,0,0" Padding="12,10,10,10" BorderBrush="#ECEFF4" BorderThickness="0,0,0,1">
          <Grid>
            <Grid.ColumnDefinitions>
              <ColumnDefinition Width="*"/>
              <ColumnDefinition Width="Auto"/>
            </Grid.ColumnDefinitions>

            <Border Grid.Column="0" Background="#EAECEF" CornerRadius="11" Padding="3" HorizontalAlignment="Left">
              <StackPanel Orientation="Horizontal">
                <Button x:Name="btnTabSync" Style="{StaticResource PillTabBtn}" Background="White" Foreground="#2563EB">
                  <StackPanel Orientation="Horizontal">
                    <TextBlock Text="协同" VerticalAlignment="Center"/>
                    <Ellipse x:Name="dotLive" Width="6" Height="6" Fill="#22C55E" Margin="5,0,0,0" VerticalAlignment="Center"/>
                  </StackPanel>
                </Button>
                <Button x:Name="btnTabDisk" Style="{StaticResource PillTabBtn}">
                  <StackPanel Orientation="Horizontal">
                    <TextBlock Text="磁盘" VerticalAlignment="Center"/>
                    <Ellipse x:Name="dotSmb" Width="6" Height="6" Fill="#CBD5E1" Margin="5,0,0,0" VerticalAlignment="Center"/>
                  </StackPanel>
                </Button>
                <Button x:Name="btnTabCfg" Style="{StaticResource PillTabBtn}">
                  <TextBlock Text="设置" VerticalAlignment="Center"/>
                </Button>
                <Button x:Name="btnTabLog" Style="{StaticResource PillTabBtn}">
                  <TextBlock Text="日志" VerticalAlignment="Center"/>
                </Button>
              </StackPanel>
            </Border>

            <StackPanel Grid.Column="1" Orientation="Horizontal" VerticalAlignment="Center">
              <Button x:Name="btnRefresh" Style="{StaticResource IconBtn}" ToolTip="刷新状态" Content="↻"/>
              <Button x:Name="btnPin" Style="{StaticResource IconBtn}" ToolTip="固定窗口（点击外部不隐藏）" Content="📌"/>
              <Button x:Name="btnClose" Style="{StaticResource IconBtn}" ToolTip="收起到托盘" Content="✕"/>
            </StackPanel>
          </Grid>
        </Border>

        <!-- MAIN BODY -->
        <Grid Grid.Row="1" Margin="14,10,14,10">
          <Grid.RowDefinitions>
            <RowDefinition Height="Auto"/>
            <RowDefinition Height="*"/>
          </Grid.RowDefinitions>

          <!-- Compact Feedback Banner (hidden when empty) -->
          <Border x:Name="toastBanner" Grid.Row="0" Visibility="Collapsed" Background="#ECFDF5" BorderBrush="#A7F3D0" BorderThickness="1" CornerRadius="9" Padding="10,5" Margin="0,0,0,8">
            <TextBlock x:Name="txtToast" FontSize="11.5" Foreground="#047857" TextWrapping="Wrap"/>
          </Border>

          <!-- TAB 1: 协同 (Hero Card + Clean Progress Rows matching Image 2) -->
          <StackPanel x:Name="viewSync" Grid.Row="1">
            <!-- Hero Device & Target Deploy Card -->
            <Border Background="#ECEFF3" BorderBrush="#E2E8F0" BorderThickness="1" CornerRadius="14" Padding="13,12,13,12" Margin="0,0,0,10">
              <StackPanel>
                <Grid Margin="0,0,0,10">
                  <Grid.ColumnDefinitions>
                    <ColumnDefinition Width="*"/>
                    <ColumnDefinition Width="Auto"/>
                  </Grid.ColumnDefinitions>
                  <StackPanel Grid.Column="0" Orientation="Horizontal" VerticalAlignment="Center">
                    <TextBlock Text="🖥" FontSize="14" Margin="0,0,7,0" VerticalAlignment="Center" Foreground="#475569"/>
                    <TextBlock x:Name="txtHeroTitle" Text="正在连接本地节点..." FontSize="13.5" FontWeight="Bold" Foreground="#1E293B" VerticalAlignment="Center" TextTrimming="CharacterEllipsis"/>
                  </StackPanel>
                  <Border x:Name="badgePill" Grid.Column="1" CornerRadius="10" Padding="9,3.5" VerticalAlignment="Center">
                    <Border.Background>
                      <LinearGradientBrush StartPoint="0,0" EndPoint="1,0">
                        <GradientStop Color="#3B82F6" Offset="0"/>
                        <GradientStop Color="#6366F1" Offset="1"/>
                      </LinearGradientBrush>
                    </Border.Background>
                    <TextBlock x:Name="txtBadge" Text="◆ 在线" FontSize="11" FontWeight="Bold" Foreground="White"/>
                  </Border>
                </Grid>

                <Grid>
                  <Grid.ColumnDefinitions>
                    <ColumnDefinition Width="*"/>
                    <ColumnDefinition Width="8"/>
                    <ColumnDefinition Width="Auto"/>
                  </Grid.ColumnDefinitions>
                  <TextBox x:Name="txtTarget" Grid.Column="0" Style="{StaticResource RoundedTextBox}" FontFamily="Consolas" Height="34" ToolTip="填入目标电脑 Tailscale IP 或主机名（如 harness 或 100.x.y.z）"/>
                  <Button x:Name="btnDeploy" Grid.Column="2" Style="{StaticResource SoftBlueBtn}" Height="34" Content="⇄ 部署 / 更新"/>
                </Grid>
              </StackPanel>
            </Border>

            <!-- Row 1: SMB Full-Disk Share Status -->
            <Border Background="White" BorderBrush="#E9EDF2" BorderThickness="1" CornerRadius="11" Margin="0,0,0,7" ClipToBounds="True">
              <Grid>
                <Grid.RowDefinitions>
                  <RowDefinition Height="*"/>
                  <RowDefinition Height="3"/>
                </Grid.RowDefinitions>
                <Grid Grid.Row="0" Margin="12,9,10,8">
                  <Grid.ColumnDefinitions>
                    <ColumnDefinition Width="*"/>
                    <ColumnDefinition Width="Auto"/>
                    <ColumnDefinition Width="Auto"/>
                  </Grid.ColumnDefinitions>
                  <StackPanel Grid.Column="0" Orientation="Horizontal" VerticalAlignment="Center">
                    <TextBlock Text="✦" Foreground="#3B82F6" FontSize="13" Margin="0,0,7,0" VerticalAlignment="Center"/>
                    <TextBlock Text="本机 SMB 整盘共享" FontSize="12.5" FontWeight="SemiBold" Foreground="#1E293B" VerticalAlignment="Center"/>
                  </StackPanel>
                  <TextBlock x:Name="txtSmbState" Grid.Column="1" Text="未开启" FontSize="11.5" Foreground="#D97706" VerticalAlignment="Center" Margin="0,0,10,0"/>
                  <Button x:Name="btnEnableSmb" Grid.Column="2" Style="{StaticResource MiniPillBtn}" Content="开启共享"/>
                </Grid>
                <Border Grid.Row="1" Background="#F1F5F9">
                  <Border x:Name="barSmb" Background="#22C55E" HorizontalAlignment="Left" Width="0"/>
                </Border>
              </Grid>
            </Border>

            <!-- Row 2: Bidirectional SMB High-Speed Mount -->
            <Border Background="White" BorderBrush="#E9EDF2" BorderThickness="1" CornerRadius="11" Margin="0,0,0,7" ClipToBounds="True">
              <Grid>
                <Grid.RowDefinitions>
                  <RowDefinition Height="*"/>
                  <RowDefinition Height="3"/>
                </Grid.RowDefinitions>
                <Grid Grid.Row="0" Margin="12,9,10,8">
                  <Grid.ColumnDefinitions>
                    <ColumnDefinition Width="*"/>
                    <ColumnDefinition Width="Auto"/>
                    <ColumnDefinition Width="Auto"/>
                  </Grid.ColumnDefinitions>
                  <StackPanel Grid.Column="0" Orientation="Horizontal" VerticalAlignment="Center">
                    <TextBlock Text="✦" Foreground="#10B981" FontSize="13" Margin="0,0,7,0" VerticalAlignment="Center"/>
                    <TextBlock Text="双向 SMB 极速挂盘" FontSize="12.5" FontWeight="SemiBold" Foreground="#1E293B" VerticalAlignment="Center"/>
                  </StackPanel>
                  <TextBlock x:Name="txtMountHint" Grid.Column="1" Text="真实容量 · 免代理" FontSize="11.5" Foreground="#64748B" VerticalAlignment="Center" Margin="0,0,10,0"/>
                  <Button x:Name="btnMountSmb" Grid.Column="2" Style="{StaticResource SoftBlueBtn}" Padding="10,3.5" FontSize="11.5" Content="立即挂盘"/>
                </Grid>
                <Border Grid.Row="1" Background="#F1F5F9">
                  <Border x:Name="barMount" Background="#22C55E" HorizontalAlignment="Left" Width="396"/>
                </Border>
              </Grid>
            </Border>

            <!-- Row 3: Bidirectional Passwordless Interactive SSH Terminal -->
            <Border Background="White" BorderBrush="#E9EDF2" BorderThickness="1" CornerRadius="11" Margin="0,0,0,7" ClipToBounds="True">
              <Grid>
                <Grid.RowDefinitions>
                  <RowDefinition Height="*"/>
                  <RowDefinition Height="3"/>
                </Grid.RowDefinitions>
                <Grid Grid.Row="0" Margin="12,9,10,8">
                  <Grid.ColumnDefinitions>
                    <ColumnDefinition Width="*"/>
                    <ColumnDefinition Width="Auto"/>
                    <ColumnDefinition Width="Auto"/>
                    <ColumnDefinition Width="Auto"/>
                  </Grid.ColumnDefinitions>
                  <StackPanel Grid.Column="0" Orientation="Horizontal" VerticalAlignment="Center">
                    <TextBlock Text="✦" Foreground="#0284C7" FontSize="13" Margin="0,0,7,0" VerticalAlignment="Center"/>
                    <TextBlock Text="双向 SSH 交互终端" FontSize="12.5" FontWeight="SemiBold" Foreground="#1E293B" VerticalAlignment="Center"/>
                  </StackPanel>
                  <TextBlock x:Name="txtSshState" Grid.Column="1" Text="未开启" FontSize="11" Foreground="#64748B" VerticalAlignment="Center" Margin="0,0,8,0"/>
                  <Button x:Name="btnPairSsh" Grid.Column="2" Style="{StaticResource SoftBlueBtn}" Padding="8,3.5" FontSize="11" Content="双向免密" Margin="0,0,5,0"/>
                  <Button x:Name="btnOpenSsh" Grid.Column="3" Style="{StaticResource MiniPillBtn}" Padding="8,3.5" FontSize="11" Content="开终端"/>
                </Grid>
                <Border Grid.Row="1" Background="#F1F5F9">
                  <Border x:Name="barSsh" Background="#22C55E" HorizontalAlignment="Left" Width="0"/>
                </Border>
              </Grid>
            </Border>

            <!-- Row 4: Seamless Bidirectional Clipboard -->
            <Border Background="White" BorderBrush="#E9EDF2" BorderThickness="1" CornerRadius="11" Margin="0,0,0,7" ClipToBounds="True">
              <Grid>
                <Grid.RowDefinitions>
                  <RowDefinition Height="*"/>
                  <RowDefinition Height="3"/>
                </Grid.RowDefinitions>
                <Grid Grid.Row="0" Margin="12,9,10,8">
                  <Grid.ColumnDefinitions>
                    <ColumnDefinition Width="*"/>
                    <ColumnDefinition Width="Auto"/>
                    <ColumnDefinition Width="Auto"/>
                  </Grid.ColumnDefinitions>
                  <StackPanel Grid.Column="0" Orientation="Horizontal" VerticalAlignment="Center">
                    <TextBlock Text="✦" Foreground="#6366F1" FontSize="13" Margin="0,0,7,0" VerticalAlignment="Center"/>
                    <TextBlock Text="无缝双向剪贴板" FontSize="12.5" FontWeight="SemiBold" Foreground="#1E293B" VerticalAlignment="Center"/>
                  </StackPanel>
                  <TextBlock x:Name="txtPeerSummary" Grid.Column="1" Text="未配对" FontSize="11.5" Foreground="#059669" VerticalAlignment="Center" Margin="0,0,10,0" MaxWidth="145" TextTrimming="CharacterEllipsis"/>
                  <CheckBox x:Name="chkClip" Grid.Column="2" Style="{StaticResource PillToggle}" VerticalAlignment="Center"/>
                </Grid>
                <Border Grid.Row="1" Background="#F1F5F9">
                  <Border x:Name="barClip" Background="#22C55E" HorizontalAlignment="Left" Width="396"/>
                </Border>
              </Grid>
            </Border>

            <!-- Row 4: Sync & Update Controls -->
            <Border Background="White" BorderBrush="#E9EDF2" BorderThickness="1" CornerRadius="11" ClipToBounds="True">
              <Grid>
                <Grid.RowDefinitions>
                  <RowDefinition Height="*"/>
                  <RowDefinition Height="3"/>
                </Grid.RowDefinitions>
                <Grid Grid.Row="0" Margin="12,9,10,8">
                  <Grid.ColumnDefinitions>
                    <ColumnDefinition Width="*"/>
                    <ColumnDefinition Width="Auto"/>
                    <ColumnDefinition Width="Auto"/>
                  </Grid.ColumnDefinitions>
                  <StackPanel Grid.Column="0" Orientation="Horizontal" VerticalAlignment="Center">
                    <TextBlock Text="✦" Foreground="#0EA5E9" FontSize="13" Margin="0,0,7,0" VerticalAlignment="Center"/>
                    <TextBlock x:Name="txtVerRow" Text="版本热更新同步" FontSize="12.5" FontWeight="SemiBold" Foreground="#1E293B" VerticalAlignment="Center"/>
                  </StackPanel>
                  <Button x:Name="btnPushAll" Grid.Column="1" Style="{StaticResource MiniPillBtn}" Content="群推更新" Margin="0,0,6,0"/>
                  <Button x:Name="btnCopyBoot" Grid.Column="2" Style="{StaticResource MiniPillBtn}" Content="复制安装命令"/>
                </Grid>
                <Border Grid.Row="1" Background="#F1F5F9">
                  <Border Background="#3B82F6" HorizontalAlignment="Left" Width="396"/>
                </Border>
              </Grid>
            </Border>
          </StackPanel>

          <!-- TAB 2: 磁盘 (Real Disk Capacity Progress Bars + Fallback WebDAV Mount) -->
          <ScrollViewer x:Name="viewDisk" Grid.Row="1" Visibility="Collapsed" VerticalScrollBarVisibility="Auto">
            <StackPanel>
              <TextBlock Text="本机硬盘空间与 SMB 共享状态" FontSize="12" FontWeight="Bold" Foreground="#475569" Margin="2,0,0,8"/>
              <StackPanel x:Name="diskListPanel"/>
              <Border Background="White" BorderBrush="#E9EDF2" BorderThickness="1" CornerRadius="12" Padding="12" Margin="0,6,0,0">
                <StackPanel>
                  <TextBlock Text="远程挂载操作（纯后台执行，不在桌面生成任何脚本）" FontSize="11.5" Foreground="#64748B" Margin="0,0,0,8"/>
                  <WrapPanel>
                    <Button x:Name="btnDiskMountSmb" Style="{StaticResource SoftBlueBtn}" Content="双向 SMB 极速挂盘" Margin="0,0,8,6"/>
                    <Button x:Name="btnDiskEnableSmb" Style="{StaticResource MiniPillBtn}" Padding="10,6" Content="刷新本机 SMB 共享" Margin="0,0,8,6"/>
                    <Button x:Name="btnDiskWebDav" Style="{StaticResource MiniPillBtn}" Padding="10,6" Content="备用 WebDAV 挂 Y 盘" Margin="0,0,0,6"/>
                  </WrapPanel>
                </StackPanel>
              </Border>
            </StackPanel>
          </ScrollViewer>

          <!-- TAB 3: 设置 (Clean Rounded Settings Card) -->
          <ScrollViewer x:Name="viewCfg" Grid.Row="1" Visibility="Collapsed" VerticalScrollBarVisibility="Auto">
            <StackPanel>
              <Border Background="White" BorderBrush="#E9EDF2" BorderThickness="1" CornerRadius="12" Padding="12" Margin="0,0,0,8">
                <StackPanel>
                  <TextBlock Text="本机连接串（复制给其他电脑手动配对）" FontSize="11.5" FontWeight="SemiBold" Foreground="#475569" Margin="0,0,0,6"/>
                  <Grid>
                    <Grid.ColumnDefinitions>
                      <ColumnDefinition Width="*"/>
                      <ColumnDefinition Width="6"/>
                      <ColumnDefinition Width="Auto"/>
                    </Grid.ColumnDefinitions>
                    <TextBox x:Name="txtConn" Grid.Column="0" IsReadOnly="True" Style="{StaticResource RoundedTextBox}" FontFamily="Consolas" FontSize="11" Background="#F8FAFC"/>
                    <Button x:Name="btnCopyConn" Grid.Column="2" Style="{StaticResource SoftBlueBtn}" Padding="10,5" Content="复制"/>
                  </Grid>
                </StackPanel>
              </Border>

              <Border Background="White" BorderBrush="#E9EDF2" BorderThickness="1" CornerRadius="12" Padding="12" Margin="0,0,0,8">
                <StackPanel>
                  <Grid Margin="0,0,0,8">
                    <Grid.ColumnDefinitions>
                      <ColumnDefinition Width="1.5*"/>
                      <ColumnDefinition Width="8"/>
                      <ColumnDefinition Width="0.7*"/>
                      <ColumnDefinition Width="8"/>
                      <ColumnDefinition Width="1*"/>
                    </Grid.ColumnDefinitions>
                    <StackPanel Grid.Column="0">
                      <TextBlock Text="设备名" FontSize="11" Foreground="#64748B" Margin="0,0,0,3"/>
                      <TextBox x:Name="txtName" Style="{StaticResource RoundedTextBox}" Height="30"/>
                    </StackPanel>
                    <StackPanel Grid.Column="2">
                      <TextBlock Text="端口" FontSize="11" Foreground="#64748B" Margin="0,0,0,3"/>
                      <TextBox x:Name="txtPort" Style="{StaticResource RoundedTextBox}" FontFamily="Consolas" Height="30"/>
                    </StackPanel>
                    <StackPanel Grid.Column="4">
                      <TextBlock Text="监听网卡" FontSize="11" Foreground="#64748B" Margin="0,0,0,3"/>
                      <TextBox x:Name="txtBind" Style="{StaticResource RoundedTextBox}" FontFamily="Consolas" Height="30"/>
                    </StackPanel>
                  </Grid>

                  <CheckBox x:Name="chkWrite" Content="允许远程在线编辑与保存文件" Margin="0,3" Foreground="#334155" FontSize="12"/>
                  <CheckBox x:Name="chkTerm" Content="允许远程终端访问（Remote-SSH 风格）" Margin="0,3" Foreground="#334155" FontSize="12"/>
                  <CheckBox x:Name="chkDrives" Content="允许浏览全部本地盘符" Margin="0,3" Foreground="#334155" FontSize="12"/>
                  <CheckBox x:Name="chkDav" Content="开启 WebDAV 备用服务" Margin="0,3" Foreground="#334155" FontSize="12"/>

                  <StackPanel Orientation="Horizontal" HorizontalAlignment="Right" Margin="0,10,0,0">
                    <Button x:Name="btnRegen" Style="{StaticResource MiniPillBtn}" Padding="10,6" Content="重置密钥" Margin="0,0,8,0"/>
                    <Button x:Name="btnSaveCfg" Style="{StaticResource SoftBlueBtn}" Content="保存配置并生效"/>
                  </StackPanel>
                </StackPanel>
              </Border>
            </StackPanel>
          </ScrollViewer>

          <!-- TAB 4: 日志 -->
          <Grid x:Name="viewLog" Grid.Row="1" Visibility="Collapsed">
            <Grid.RowDefinitions>
              <RowDefinition Height="*"/>
              <RowDefinition Height="Auto"/>
            </Grid.RowDefinitions>
            <Border Grid.Row="0" Background="White" BorderBrush="#E9EDF2" BorderThickness="1" CornerRadius="12" Padding="10">
              <ScrollViewer VerticalScrollBarVisibility="Auto">
                <StackPanel x:Name="logListPanel"/>
              </ScrollViewer>
            </Border>
            <StackPanel Grid.Row="1" Orientation="Horizontal" HorizontalAlignment="Right" Margin="0,8,0,0">
              <Button x:Name="btnOpenWebPanel" Style="{StaticResource MiniPillBtn}" Padding="10,5" Content="节点网页后台" Margin="0,0,8,0"/>
              <Button x:Name="btnRestartNode" Style="{StaticResource MiniPillBtn}" Padding="10,5" Content="重启节点引擎"/>
            </StackPanel>
          </Grid>
        </Grid>

        <!-- BOTTOM FOOTER BAR (Exact Image 2 Style: Auto-Start Toggle + Open Main Console Pill + Power Icon) -->
        <Border Grid.Row="2" Background="White" CornerRadius="0,0,18,18" Padding="14,10" BorderBrush="#ECEFF4" BorderThickness="0,1,0,0">
          <Grid>
            <Grid.ColumnDefinitions>
              <ColumnDefinition Width="*"/>
              <ColumnDefinition Width="Auto"/>
              <ColumnDefinition Width="Auto"/>
            </Grid.ColumnDefinitions>

            <StackPanel Grid.Column="0" Orientation="Horizontal" VerticalAlignment="Center">
              <TextBlock Text="⚡ 开机静默自启" FontSize="12" Foreground="#64748B" VerticalAlignment="Center" Margin="0,0,8,0"/>
              <CheckBox x:Name="chkAuto" Style="{StaticResource PillToggle}" VerticalAlignment="Center"/>
            </StackPanel>

            <Button x:Name="btnOpenConsole" Grid.Column="1" Cursor="Hand" Margin="0,0,8,0">
              <Button.Template>
                <ControlTemplate TargetType="Button">
                  <Border x:Name="bd" Background="White" BorderBrush="#CBD5E1" BorderThickness="1" CornerRadius="12" Padding="14,6">
                    <StackPanel Orientation="Horizontal">
                      <TextBlock Text="↗" Foreground="#2563EB" FontWeight="Bold" FontSize="12.5" Margin="0,0,5,0" VerticalAlignment="Center"/>
                      <TextBlock Text="打开主控制台" Foreground="#0F172A" FontWeight="Bold" FontSize="12.5" VerticalAlignment="Center"/>
                    </StackPanel>
                  </Border>
                  <ControlTemplate.Triggers>
                    <Trigger Property="IsMouseOver" Value="True">
                      <Setter TargetName="bd" Property="Background" Value="#F8FAFC"/>
                      <Setter TargetName="bd" Property="BorderBrush" Value="#94A3B8"/>
                    </Trigger>
                  </ControlTemplate.Triggers>
                </ControlTemplate>
              </Button.Template>
            </Button>

            <Button x:Name="btnPower" Grid.Column="2" Style="{StaticResource IconBtn}" Width="32" Height="32" ToolTip="退出并停止后台节点" FontSize="14" Content="⏻"/>
          </Grid>
        </Border>
      </Grid>
    </Border>
  </Grid>
</Window>
'@

$reader = New-Object System.Xml.XmlNodeReader $xaml
$win = [Windows.Markup.XamlReader]::Load($reader)

# Bind Controls
$btnTabSync = $win.FindName('btnTabSync')
$btnTabDisk = $win.FindName('btnTabDisk')
$btnTabCfg  = $win.FindName('btnTabCfg')
$btnTabLog  = $win.FindName('btnTabLog')
$dotLive    = $win.FindName('dotLive')
$dotSmb     = $win.FindName('dotSmb')
$btnRefresh = $win.FindName('btnRefresh')
$btnPin     = $win.FindName('btnPin')
$btnClose   = $win.FindName('btnClose')

$toastBanner = $win.FindName('toastBanner')
$txtToast    = $win.FindName('txtToast')

$viewSync = $win.FindName('viewSync')
$viewDisk = $win.FindName('viewDisk')
$viewCfg  = $win.FindName('viewCfg')
$viewLog  = $win.FindName('viewLog')

$txtHeroTitle   = $win.FindName('txtHeroTitle')
$txtBadge       = $win.FindName('txtBadge')
$txtTarget      = $win.FindName('txtTarget')
$btnDeploy      = $win.FindName('btnDeploy')
$txtSmbState    = $win.FindName('txtSmbState')
$btnEnableSmb   = $win.FindName('btnEnableSmb')
$barSmb         = $win.FindName('barSmb')
$txtMountHint   = $win.FindName('txtMountHint')
$btnMountSmb    = $win.FindName('btnMountSmb')
$txtSshState    = $win.FindName('txtSshState')
$btnPairSsh     = $win.FindName('btnPairSsh')
$btnOpenSsh     = $win.FindName('btnOpenSsh')
$barSsh         = $win.FindName('barSsh')
$txtPeerSummary = $win.FindName('txtPeerSummary')
$chkClip        = $win.FindName('chkClip')
$barClip        = $win.FindName('barClip')
$txtVerRow      = $win.FindName('txtVerRow')
$btnPushAll     = $win.FindName('btnPushAll')
$btnCopyBoot    = $win.FindName('btnCopyBoot')

$diskListPanel   = $win.FindName('diskListPanel')
$btnDiskMountSmb = $win.FindName('btnDiskMountSmb')
$btnDiskEnableSmb = $win.FindName('btnDiskEnableSmb')
$btnDiskWebDav   = $win.FindName('btnDiskWebDav')

$txtConn    = $win.FindName('txtConn')
$btnCopyConn = $win.FindName('btnCopyConn')
$txtName    = $win.FindName('txtName')
$txtPort    = $win.FindName('txtPort')
$txtBind    = $win.FindName('txtBind')
$chkWrite   = $win.FindName('chkWrite')
$chkTerm    = $win.FindName('chkTerm')
$chkDrives  = $win.FindName('chkDrives')
$chkDav     = $win.FindName('chkDav')
$btnRegen   = $win.FindName('btnRegen')
$btnSaveCfg = $win.FindName('btnSaveCfg')

$logListPanel    = $win.FindName('logListPanel')
$btnOpenWebPanel = $win.FindName('btnOpenWebPanel')
$btnRestartNode  = $win.FindName('btnRestartNode')

$chkAuto        = $win.FindName('chkAuto')
$btnOpenConsole = $win.FindName('btnOpenConsole')
$btnPower       = $win.FindName('btnPower')

$script:isPinned = $false
$script:suppressToggleEvents = $false

$bc = New-Object System.Windows.Media.BrushConverter

function Show-Feedback([string]$msg, [bool]$isError = $false) {
  if (-not $msg) {
    $toastBanner.Visibility = 'Collapsed'
    return
  }
  $toastBanner.Visibility = 'Visible'
  if ($isError) {
    $toastBanner.Background = $bc.ConvertFrom('#FFF1F2')
    $toastBanner.BorderBrush = $bc.ConvertFrom('#FECDD3')
    $txtToast.Foreground = $bc.ConvertFrom('#E11D48')
  } else {
    $toastBanner.Background = $bc.ConvertFrom('#ECFDF5')
    $toastBanner.BorderBrush = $bc.ConvertFrom('#A7F3D0')
    $txtToast.Foreground = $bc.ConvertFrom('#047857')
  }
  $txtToast.Text = $msg
}

function Select-Tab([string]$tab) {
  $viewSync.Visibility = if ($tab -eq 'sync') { 'Visible' } else { 'Collapsed' }
  $viewDisk.Visibility = if ($tab -eq 'disk') { 'Visible' } else { 'Collapsed' }
  $viewCfg.Visibility  = if ($tab -eq 'cfg')  { 'Visible' } else { 'Collapsed' }
  $viewLog.Visibility  = if ($tab -eq 'log')  { 'Visible' } else { 'Collapsed' }

  $tabs = @{ sync = $btnTabSync; disk = $btnTabDisk; cfg = $btnTabCfg; log = $btnTabLog }
  foreach ($k in $tabs.Keys) {
    $b = $tabs[$k]
    if ($k -eq $tab) {
      $b.Background = $bc.ConvertFrom('#FFFFFF')
      $b.Foreground = $bc.ConvertFrom('#2563EB')
    } else {
      $b.Background = [System.Windows.Media.Brushes]::Transparent
      $b.Foreground = $bc.ConvertFrom('#475569')
    }
  }
}

$btnTabSync.Add_Click({ Select-Tab 'sync' })
$btnTabDisk.Add_Click({ Select-Tab 'disk'; Refresh-PanelData })
$btnTabCfg.Add_Click({ Select-Tab 'cfg'; Refresh-PanelData })
$btnTabLog.Add_Click({ Select-Tab 'log'; Refresh-PanelData })

$btnRefresh.Add_Click({ Refresh-PanelData; Show-Feedback '✓ 已刷新节点实时状态' })
$btnPin.Add_Click({
  $script:isPinned = -not $script:isPinned
  $btnPin.Background = if ($script:isPinned) { $bc.ConvertFrom('#DBEAFE') } else { [System.Windows.Media.Brushes]::Transparent }
  $btnPin.Foreground = if ($script:isPinned) { $bc.ConvertFrom('#2563EB') } else { $bc.ConvertFrom('#64748B') }
})
$btnClose.Add_Click({ $win.Hide() })

function Position-NearTray {
  $wa = [System.Windows.SystemParameters]::WorkArea
  $win.Left = $wa.Right - $win.Width + 2
  $win.Top  = $wa.Bottom - $win.Height + 2
}

function Build-DiskRow($letter, $freeGB, $totalGB, $freePct, $shared) {
  $border = New-Object System.Windows.Controls.Border
  $border.Background = [System.Windows.Media.Brushes]::White
  $border.BorderBrush = $bc.ConvertFrom('#E9EDF2')
  $border.BorderThickness = New-Object System.Windows.Thickness(1)
  $border.CornerRadius = New-Object System.Windows.CornerRadius(10)
  $border.Margin = New-Object System.Windows.Thickness(0,0,0,7)
  $border.ClipToBounds = $true

  $grid = New-Object System.Windows.Controls.Grid
  $r1 = New-Object System.Windows.Controls.RowDefinition; $r1.Height = [System.Windows.GridLength]::Auto
  $r2 = New-Object System.Windows.Controls.RowDefinition; $r2.Height = New-Object System.Windows.GridLength(3)
  $grid.RowDefinitions.Add($r1); $grid.RowDefinitions.Add($r2)

  $top = New-Object System.Windows.Controls.Grid
  $top.Margin = New-Object System.Windows.Thickness(12,8,12,8)
  $c1 = New-Object System.Windows.Controls.ColumnDefinition; $c1.Width = New-Object System.Windows.GridLength(1, [System.Windows.GridUnitType]::Star)
  $c2 = New-Object System.Windows.Controls.ColumnDefinition; $c2.Width = [System.Windows.GridLength]::Auto
  $c3 = New-Object System.Windows.Controls.ColumnDefinition; $c3.Width = [System.Windows.GridLength]::Auto
  $top.ColumnDefinitions.Add($c1); $top.ColumnDefinitions.Add($c2); $top.ColumnDefinitions.Add($c3)

  $t1 = New-Object System.Windows.Controls.TextBlock
  $t1.Text = "💾 本地磁盘 ($($letter):)"
  $t1.FontSize = 12.5; $t1.FontWeight = 'SemiBold'; $t1.Foreground = $bc.ConvertFrom('#1E293B')
  [System.Windows.Controls.Grid]::SetColumn($t1, 0)

  $t2 = New-Object System.Windows.Controls.TextBlock
  $t2.Text = "$freeGB GB 可用 / $totalGB GB"
  $t2.FontSize = 11.5; $t2.Foreground = $bc.ConvertFrom('#64748B'); $t2.Margin = New-Object System.Windows.Thickness(0,0,10,0)
  [System.Windows.Controls.Grid]::SetColumn($t2, 1)

  $t3 = New-Object System.Windows.Controls.TextBlock
  $t3.Text = if ($shared) { "SMB $freePct%" } else { "$freePct%" }
  $t3.FontSize = 11.5; $t3.FontWeight = 'Bold'
  $t3.Foreground = if ($freePct -lt 15) { $bc.ConvertFrom('#D97706') } else { $bc.ConvertFrom('#059669') }
  [System.Windows.Controls.Grid]::SetColumn($t3, 2)

  $top.Children.Add($t1) | Out-Null; $top.Children.Add($t2) | Out-Null; $top.Children.Add($t3) | Out-Null
  [System.Windows.Controls.Grid]::SetRow($top, 0)

  $track = New-Object System.Windows.Controls.Border
  $track.Background = $bc.ConvertFrom('#F1F5F9')
  $fill = New-Object System.Windows.Controls.Border
  $fill.HorizontalAlignment = 'Left'
  $fill.Width = [Math]::Max(8, [Math]::Round(396 * ($freePct / 100.0)))
  $fill.Background = if ($freePct -lt 15) { $bc.ConvertFrom('#F59E0B') } else { $bc.ConvertFrom('#22C55E') }
  $track.Child = $fill
  [System.Windows.Controls.Grid]::SetRow($track, 1)

  $grid.Children.Add($top) | Out-Null; $grid.Children.Add($track) | Out-Null
  $border.Child = $grid
  return $border
}

function Refresh-PanelData {
  $st = Invoke-PanelApi -Path '/panel-api/status' -Method 'GET'
  if (-not $st -or -not $st.config) {
    $txtHeroTitle.Text = '正在连接本地节点引擎...'
    $txtBadge.Text = '● 启动中'
    $dotLive.Fill = $bc.ConvertFrom('#F59E0B')
    return
  }

  $c = $st.config
  $dotLive.Fill = $bc.ConvertFrom('#22C55E')

  $primaryHost = $st.network.hostname
  if ($st.network.tailscale -and $st.network.tailscale.Count -gt 0) {
    $primaryHost = $st.network.tailscale[0].ip
  } elseif ($st.network.lan -and $st.network.lan.Count -gt 0) {
    $primaryHost = $st.network.lan[0].ip
  }

  $txtHeroTitle.Text = "$($c.nodeName) · $primaryHost"
  $notifyIcon.Text = "拾境协同节点 ($($c.nodeName):$($c.port))"
  $txtConn.Text = "$($c.nodeName)@${primaryHost}:$($c.port)|$($c.token)"

  $smbReady = ($st.smbStatus -and $st.smbStatus.ready)
  if ($smbReady) {
    $shStr = ($st.smbStatus.shares | ForEach-Object { "$($_.letter):" }) -join ' '
    $txtBadge.Text = '◆ 在线 · SMB'
    $dotSmb.Fill = $bc.ConvertFrom('#22C55E')
    $txtSmbState.Text = "$shStr 已共享"
    $txtSmbState.Foreground = $bc.ConvertFrom('#059669')
    $btnEnableSmb.Content = '刷新共享'
    $barSmb.Width = 396
  } else {
    $txtBadge.Text = "◆ 端口 $($c.port)"
    $dotSmb.Fill = $bc.ConvertFrom('#CBD5E1')
    $txtSmbState.Text = '未开启（建议开启）'
    $txtSmbState.Foreground = $bc.ConvertFrom('#D97706')
    $btnEnableSmb.Content = '一键开启'
    $barSmb.Width = 48
  }

  $sshReady = ($st.sshStatus -and $st.sshStatus.ready)
  if ($sshReady) {
    $aliasLabel = if ($st.sshStatus.aliases -and $st.sshStatus.aliases.Count -gt 0) { "ssh $($st.sshStatus.aliases[0].id)" } else { '22 已开' }
    $txtSshState.Text = $aliasLabel
    $txtSshState.Foreground = $bc.ConvertFrom('#059669')
    $btnPairSsh.Content = '重配免密'
    $barSsh.Width = 396
  } else {
    $txtSshState.Text = '未开启'
    $txtSshState.Foreground = $bc.ConvertFrom('#D97706')
    $btnPairSsh.Content = '双向免密'
    $barSsh.Width = 48
  }

  $verStr = if ($st.bundleVersion) { "v$($st.bundleVersion)" } else { '已就绪' }
  $txtVerRow.Text = "节点版本同步 ($verStr)"

  $script:suppressToggleEvents = $true
  $chkClip.IsChecked = [bool]$c.clipboardSync
  $chkAuto.IsChecked = [bool]$st.autoStart
  $txtName.Text = [string]$c.nodeName
  $txtPort.Text = [string]$c.port
  $txtBind.Text = [string]$c.bindHost
  $chkWrite.IsChecked = [bool]$c.allowWrite
  $chkTerm.IsChecked = [bool]$c.allowTerminal
  $chkDrives.IsChecked = [bool]$c.allowAllDrives
  $chkDav.IsChecked = if ($null -ne $c.webdavEnabled) { [bool]$c.webdavEnabled } else { $true }
  $script:suppressToggleEvents = $false

  $barClip.Width = if ($c.clipboardSync) { 396 } else { 0 }

  if ($c.peers -and $c.peers.Count -gt 0) {
    $p0 = $c.peers[0]
    $txtPeerSummary.Text = "已配对 $($p0.name) ($($p0.host))"
    $txtPeerSummary.Foreground = $bc.ConvertFrom('#059669')
    if (-not $txtTarget.Text.Trim()) { $txtTarget.Text = [string]$p0.host }
  } else {
    $txtPeerSummary.Text = '尚未配对电脑'
    $txtPeerSummary.Foreground = $bc.ConvertFrom('#94A3B8')
  }

  # Render Disk Progress Rows
  $diskListPanel.Children.Clear()
  $sharedSet = @{}
  if ($smbReady) { foreach ($s in $st.smbStatus.shares) { $sharedSet[$s.letter] = $true } }
  foreach ($d in ($st.driveStats | ForEach-Object { $_ })) {
    $row = Build-DiskRow $d.letter $d.freeGB $d.totalGB $d.freePct ($sharedSet.ContainsKey($d.letter))
    $diskListPanel.Children.Add($row) | Out-Null
  }

  # Render Logs
  $logListPanel.Children.Clear()
  $logs = @($st.logs)
  if ($logs.Count -eq 0) {
    $empty = New-Object System.Windows.Controls.TextBlock
    $empty.Text = '暂无访问与同步日志'
    $empty.Foreground = $bc.ConvertFrom('#94A3B8'); $empty.FontSize = 12; $empty.Margin = New-Object System.Windows.Thickness(4,12,4,12)
    $logListPanel.Children.Add($empty) | Out-Null
  } else {
    foreach ($l in ($logs | Select-Object -First 25)) {
      $tb = New-Object System.Windows.Controls.TextBlock
      $tb.Text = "[$($l.time)] $($l.method) $($l.route)  ($($l.clientIp))"
      $tb.FontFamily = New-Object System.Windows.Media.FontFamily('Consolas')
      $tb.FontSize = 11; $tb.Foreground = $bc.ConvertFrom('#334155')
      $tb.Margin = New-Object System.Windows.Thickness(2,3,2,3)
      $logListPanel.Children.Add($tb) | Out-Null
    }
  }
}

# Action Handlers
function Invoke-EnableSmbAction {
  $btnEnableSmb.IsEnabled = $false
  Show-Feedback '请在弹出的管理员窗口点「是」开启本机 SMB 整盘共享（仅需一次）...'
  $win.Dispatcher.Invoke([Action]{}, [System.Windows.Threading.DispatcherPriority]::Render)
  $r = Invoke-PanelApi -Path '/panel-api/smb-enable' -Method 'POST' -Body @{} -TimeoutSec 95
  $btnEnableSmb.IsEnabled = $true
  if ($r -and $r.ok) {
    Refresh-PanelData
    Show-Feedback "✓ $($r.message)"
  } else {
    $msg = if ($r -and $r.error) { [string]$r.error } else { '开启 SMB 共享失败或取消了管理员授权' }
    Show-Feedback $msg $true
  }
}

function Invoke-MountSmbAction {
  $btnMountSmb.IsEnabled = $false
  Show-Feedback '正在通过 SMB 3.1.1 双向挂载对端全部硬盘（真实容量 · 免代理）...'
  $win.Dispatcher.Invoke([Action]{}, [System.Windows.Threading.DispatcherPriority]::Render)
  $r = Invoke-PanelApi -Path '/panel-api/mount-peer-smb' -Method 'POST' -Body @{ mutual = $true; autoEnablePeer = $true } -TimeoutSec 95
  $btnMountSmb.IsEnabled = $true
  if ($r -and $r.ok) {
    Show-Feedback "✓ $($r.message)"
    Start-Process explorer.exe 'shell:MyComputerFolder'
  } else {
    $msg = if ($r -and $r.error) { [string]$r.error } else { 'SMB 挂载失败：请先确保目标电脑在线并开启 SMB 共享' }
    Show-Feedback $msg $true
  }
}

$btnEnableSmb.Add_Click({ Invoke-EnableSmbAction })
$btnDiskEnableSmb.Add_Click({ Invoke-EnableSmbAction })
$btnMountSmb.Add_Click({ Invoke-MountSmbAction })
$btnDiskMountSmb.Add_Click({ Invoke-MountSmbAction })

$btnPairSsh.Add_Click({
  $btnPairSsh.IsEnabled = $false
  $btnPairSsh.Content = '配置中...'
  Show-Feedback '正在急速配置双向 OpenSSH 免密直连（约 5 秒；如弹出管理员窗口请点「是」）...'
  $port = Get-AgentPort
  $uri = [Uri]"http://127.0.0.1:$port/panel-api/ssh/pair-mutual"
  $wc = New-Object System.Net.WebClient
  $wc.Encoding = [System.Text.Encoding]::UTF8
  $wc.Headers.Add('Content-Type', 'application/json; charset=utf-8')
  $wc.Add_UploadStringCompleted({
    param($sender, $ev)
    $win.Dispatcher.BeginInvoke([Action]{
      $btnPairSsh.IsEnabled = $true
      if ($ev.Error) {
        $errText = $ev.Error.Message
        try {
          if ($ev.Error.InnerException -and $ev.Error.InnerException.Response) {
            $sr = New-Object System.IO.StreamReader($ev.Error.InnerException.Response.GetResponseStream())
            $raw = $sr.ReadToEnd(); $sr.Dispose()
            $j = $raw | ConvertFrom-Json
            if ($j.error) { $errText = [string]$j.error }
          }
        } catch {}
        $btnPairSsh.Content = '双向免密'
        Show-Feedback $errText $true
      } else {
        try {
          $r = $ev.Result | ConvertFrom-Json
          Refresh-PanelData
          if ($r -and $r.ok) { Show-Feedback "✓ $($r.message)" }
          else { Show-Feedback $(if ($r -and $r.error) { [string]$r.error } else { '双向 SSH 配置失败' }) $true }
        } catch {
          Refresh-PanelData
          Show-Feedback '✓ 双向 SSH 配置已完成'
        }
      }
      try { $sender.Dispose() } catch {}
    }) | Out-Null
  })
  $wc.UploadStringAsync($uri, 'POST', '{}')
})

$btnOpenSsh.Add_Click({
  $r = Invoke-PanelApi -Path '/panel-api/ssh/open-terminal' -Method 'POST' -Body @{} -TimeoutSec 15
  if ($r -and $r.ok) {
    Show-Feedback "✓ $($r.message)"
  } else {
    $msg = if ($r -and $r.error) { [string]$r.error } else { '打开交互终端失败，请先点击「双向免密」' }
    Show-Feedback $msg $true
  }
})

$btnDiskWebDav.Add_Click({
  Show-Feedback '正在后台挂载 WebDAV 备用盘符 Y:\（不在桌面生成脚本）...'
  $r = Invoke-PanelApi -Path '/panel-api/mount-peer' -Method 'POST' -Body @{ drive = 'Y'; runNow = $true } -TimeoutSec 20
  if ($r -and $r.ok) { Show-Feedback "✓ $($r.message)" }
  else { Show-Feedback $(if ($r -and $r.error) { $r.error } else { 'WebDAV 挂载失败' }) $true }
})

$btnDeploy.Add_Click({
  $target = $txtTarget.Text.Trim()
  if (-not $target) { Show-Feedback '请先填入目标电脑的 Tailscale IP 或主机名' $true; return }
  $btnDeploy.IsEnabled = $false
  $btnDeploy.Content = '部署中...'
  Show-Feedback "正在连接 $target 并推送最新节点程序..."
  $win.Dispatcher.Invoke([Action]{}, [System.Windows.Threading.DispatcherPriority]::Render)
  $res = Invoke-PanelApi -Path '/panel-api/deploy-target' -Method 'POST' -Body @{ target = $target; mountDrive = 'Y' } -TimeoutSec 65
  $btnDeploy.IsEnabled = $true
  $btnDeploy.Content = '⇄ 部署 / 更新'

  if (-not $res) { Show-Feedback '连接本机部署接口超时，请点刷新或重启引擎' $true; return }
  if ($res.mode -eq 'push-update' -or $res.mode -eq 'ssh-install') {
    Show-Feedback "✓ $($res.message)"
    Refresh-PanelData
  } elseif ($res.mode -eq 'bootstrap-needed') {
    if ($res.oneLineCmd) { [System.Windows.Clipboard]::SetText([string]$res.oneLineCmd) }
    Show-Feedback "✓ 已复制一行 PowerShell 安装命令（无桌面脚本），在目标电脑运行一次即自动装入 Documents 并回连！"
  } else {
    Show-Feedback $(if ($res.error) { [string]$res.error } else { '部署失败，请检查 Tailscale 连通性' }) $true
  }
})

$btnPushAll.Add_Click({
  $btnPushAll.IsEnabled = $false
  Show-Feedback '正在向全部已配对电脑推送最新代码并热重启...'
  $win.Dispatcher.Invoke([Action]{}, [System.Windows.Threading.DispatcherPriority]::Render)
  $r = Invoke-PanelApi -Path '/panel-api/push-all-updates' -Method 'POST' -Body @{} -TimeoutSec 35
  $btnPushAll.IsEnabled = $true
  if ($r -and $r.ok) { Show-Feedback "✓ $($r.message)"; Refresh-PanelData }
  else { Show-Feedback $(if ($r -and $r.error) { [string]$r.error } else { '暂无在线已配对电脑' }) $true }
})

$btnCopyBoot.Add_Click({
  $r = Invoke-PanelApi -Path '/panel-api/bootstrap-command?mountDrive=Y' -Method 'GET'
  if ($r -and $r.oneLineCmd) {
    [System.Windows.Clipboard]::SetText([string]$r.oneLineCmd)
    Show-Feedback '✓ 已复制首次安装命令，粘贴到新电脑 PowerShell 运行一次即可自动装入 Documents 并配对！'
  } else { Show-Feedback '获取安装命令失败' $true }
})

$chkClip.Add_Click({
  if ($script:suppressToggleEvents) { return }
  $on = [bool]$chkClip.IsChecked
  $null = Invoke-PanelApi -Path '/panel-api/config' -Method 'PUT' -Body @{ clipboardSync = $on }
  $barClip.Width = if ($on) { 396 } else { 0 }
  Show-Feedback $(if ($on) { '✓ 已开启跨电脑无缝双向剪贴板' } else { '已暂停剪贴板自动同步' })
})

$chkAuto.Add_Click({
  if ($script:suppressToggleEvents) { return }
  $on = [bool]$chkAuto.IsChecked
  $r = Invoke-PanelApi -Path '/panel-api/autostart' -Method 'POST' -Body @{ enabled = $on }
  if ($r -and $r.ok) { Show-Feedback $(if ($on) { '✓ 已开启 Windows 开机后台静默自启' } else { '已关闭开机自启' }) }
})

$btnCopyConn.Add_Click({
  if ($txtConn.Text) { [System.Windows.Clipboard]::SetText($txtConn.Text); Show-Feedback '✓ 已复制本机连接串' }
})

$btnRegen.Add_Click({
  $r = Invoke-PanelApi -Path '/panel-api/regenerate-token' -Method 'POST'
  if ($r -and $r.ok) { Refresh-PanelData; Show-Feedback '✓ 已重置访问密钥 Token' }
})

$btnSaveCfg.Add_Click({
  $r = Invoke-PanelApi -Path '/panel-api/config' -Method 'PUT' -Body @{
    nodeName = $txtName.Text.Trim()
    port = [int]($txtPort.Text.Trim())
    bindHost = $txtBind.Text.Trim()
    allowWrite = [bool]$chkWrite.IsChecked
    allowTerminal = [bool]$chkTerm.IsChecked
    allowAllDrives = [bool]$chkDrives.IsChecked
    webdavEnabled = [bool]$chkDav.IsChecked
  }
  if ($r -and $r.ok) { Start-Sleep -Milliseconds 300; Refresh-PanelData; Show-Feedback '✓ 配置已保存并生效' }
  else { Show-Feedback '保存失败，请检查端口' $true }
})

$btnOpenWebPanel.Add_Click({
  $p = Get-AgentPort
  Start-Process "http://127.0.0.1:$p/panel"
})

$btnOpenConsole.Add_Click({
  # Prefer main DeskCraft Web Studio if running, otherwise open local agent panel
  $webUp = $false
  try {
    $tcp = New-Object System.Net.Sockets.TcpClient
    $ar = $tcp.BeginConnect('127.0.0.1', 5173, $null, $null)
    if ($ar.AsyncWaitHandle.WaitOne(180, $false) -and $tcp.Connected) { $webUp = $true }
    $tcp.Close()
  } catch {}
  if ($webUp) { Start-Process 'http://localhost:5173/' }
  else { Start-Process "http://127.0.0.1:$(Get-AgentPort)/panel" }
})

$btnRestartNode.Add_Click({
  if ($script:nodeProc -and -not $script:nodeProc.HasExited) { try { $script:nodeProc.Kill() } catch {} }
  $script:nodeProc = Start-AgentProcess
  Start-Sleep -Milliseconds 700
  Refresh-PanelData
  Show-Feedback '✓ 后台节点引擎已重启'
})

function Exit-TrayApp {
  try { $watchdog.Stop() } catch {}
  try { $wakeTimer.Stop() } catch {}
  if ($script:nodeProc -and -not $script:nodeProc.HasExited) { try { $script:nodeProc.Kill() } catch {} }
  try { $notifyIcon.Visible = $false; $notifyIcon.Dispose() } catch {}
  try { $win.Close() } catch {}
  [System.Windows.Threading.Dispatcher]::CurrentDispatcher.InvokeShutdown()
}

$btnPower.Add_Click({ Exit-TrayApp })

$script:lastShownAt = [DateTime]::MinValue

function Show-TrayPanel {
  $script:lastShownAt = [DateTime]::UtcNow
  Position-NearTray
  Refresh-PanelData
  $win.Topmost = $false
  $win.Show()
  $win.Topmost = $true
  [void]$win.Activate()
  [void]$win.Focus()
}

# Auto-hide when clicking outside (unless user pinned it or within 1.2s show grace period!)
$win.Add_Deactivated({
  $elapsedMs = ([DateTime]::UtcNow - $script:lastShownAt).TotalMilliseconds
  if (-not $script:isPinned -and $win.IsVisible -and $elapsedMs -gt 1200) { $win.Hide() }
})

# Allow dragging window from top bar
$win.Add_MouseLeftButtonDown({
  try { $win.DragMove() } catch {}
})

function Toggle-TrayPanel {
  if ($win.IsVisible) {
    $win.Hide()
  } else {
    Show-TrayPanel
  }
}

# System Tray Icon & Right-Click Quick Menu
$notifyIcon = New-Object System.Windows.Forms.NotifyIcon
$notifyIcon.Icon = New-TrayIcon
$notifyIcon.Text = '拾境 DeskCraft 协同节点'
$notifyIcon.Visible = $true
# Promote icon on Windows 11 taskbar so it stays directly visible instead of hidden in overflow
try {
  Get-ChildItem 'HKCU:\Control Panel\NotifyIconSettings' -ErrorAction SilentlyContinue | ForEach-Object {
    $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
    if ($p -and ($p.ExecutablePath -match 'powershell\.exe$' -or $p.InitialTooltip -match '拾境|DeskCraft')) {
      Set-ItemProperty -Path $_.PSPath -Name 'IsPromoted' -Value 1 -Type DWord -ErrorAction SilentlyContinue
    }
  }
} catch {}

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$mToggle = $menu.Items.Add('显示 / 隐藏托管面板')
$mToggle.Font = New-Object System.Drawing.Font($mToggle.Font, [System.Drawing.FontStyle]::Bold)
$mToggle.Add_Click({ Toggle-TrayPanel })

$mMountSmb = $menu.Items.Add('双向 SMB 极速挂盘（真实容量）')
$mMountSmb.Add_Click({ Invoke-MountSmbAction })

$mOpenSsh = $menu.Items.Add('打开双向 SSH 交互终端')
$mOpenSsh.Add_Click({
  $r = Invoke-PanelApi -Path '/panel-api/ssh/open-terminal' -Method 'POST' -Body @{} -TimeoutSec 15
  if (-not ($r -and $r.ok)) {
    Toggle-TrayPanel
    Show-Feedback $(if ($r -and $r.error) { [string]$r.error } else { '请先点击面板中的「双向免密」' }) $true
  }
})

$mPushAll = $menu.Items.Add('一键推送更新到全部电脑')
$mPushAll.Add_Click({
  $r = Invoke-PanelApi -Path '/panel-api/push-all-updates' -Method 'POST' -Body @{} -TimeoutSec 35
  if ($r -and $r.ok) { $notifyIcon.ShowBalloonTip(2500, '推送更新完成', [string]$r.message, [System.Windows.Forms.ToolTipIcon]::Info) }
})

$menu.Items.Add('-') | Out-Null
$mExit = $menu.Items.Add('退出并停止节点')
$mExit.Add_Click({ Exit-TrayApp })
$notifyIcon.ContextMenuStrip = $menu

$notifyIcon.Add_MouseClick({
  param($s, $e)
  if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) { Toggle-TrayPanel }
})

# Port-Health Auto-Heal Watchdog (every 4s)
$script:unhealthyTicks = 0
$watchdog = New-Object System.Windows.Threading.DispatcherTimer
$watchdog.Interval = [TimeSpan]::FromSeconds(4)
$watchdog.Add_Tick({
  $alive = ($script:nodeProc -and -not $script:nodeProc.HasExited -and (Test-LocalPortAlive))
  if ($alive) { $script:unhealthyTicks = 0; return }
  $script:unhealthyTicks++
  if (-not $script:nodeProc -or $script:nodeProc.HasExited -or $script:unhealthyTicks -ge 2) {
    $script:unhealthyTicks = 0
    try { if ($script:nodeProc -and -not $script:nodeProc.HasExited) { $script:nodeProc.Kill() } } catch {}
    try { $script:nodeProc = Start-AgentProcess } catch {}
    Start-Sleep -Milliseconds 600
    if ($win.IsVisible) { Refresh-PanelData }
  }
})
$watchdog.Start()

# Lightweight 350ms signal poller so double-clicking VBS/BAT wakes up the existing tray panel immediately
$wakeTimer = New-Object System.Windows.Threading.DispatcherTimer
$wakeTimer.Interval = [TimeSpan]::FromMilliseconds(350)
$wakeTimer.Add_Tick({
  try {
    if ($script:showPanelEvent -and $script:showPanelEvent.WaitOne(0)) {
      Show-TrayPanel
    }
  } catch {}
})
$wakeTimer.Start()

Refresh-PanelData
if (-not $isSilent) {
  Show-TrayPanel
}

# Use WPF Dispatcher.Run() directly — unlike Application.Run() in PowerShell 5.1, it NEVER exits prematurely on ms 0
# and reliably pumps BOTH WPF Window events and WinForms NotifyIcon clicks/menus!
[System.Windows.Threading.Dispatcher]::Run()
try { if ($script:showPanelEvent) { $script:showPanelEvent.Dispose() } } catch {}
try { $mutex.ReleaseMutex() } catch {}
$mutex.Dispose()
