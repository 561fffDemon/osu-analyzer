@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0"
if exist ".tools\tosu\tosu.exe" powershell.exe -NoProfile -Command "if (-not (Get-Process tosu -ErrorAction SilentlyContinue)) {Start-Process -FilePath (Resolve-Path '.tools/tosu/tosu.exe').Path -WorkingDirectory (Resolve-Path '.tools/tosu').Path -WindowStyle Hidden}"
if not exist "src-tauri\target\debug\osu-analyzer.exe" (
  echo Build the app first. See README.md.
  pause
  exit /b 1
)
start "" "%~dp0src-tauri\target\debug\osu-analyzer.exe"