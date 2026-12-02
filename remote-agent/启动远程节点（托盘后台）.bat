@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先在当前电脑安装 Node.js 18+ 后再运行。
  pause
  exit /b 1
)
start "" /b powershell.exe -STA -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0tray-host.ps1"
exit /b 0
