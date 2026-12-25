@echo off
cd /d "%~dp0"

where cargo >nul 2>&1
if errorlevel 1 (
  if exist "%USERPROFILE%\.cargo\bin\cargo.exe" (
    set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"
  )
)

where cargo >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Cargo was not found in PATH or %USERPROFILE%\.cargo\bin
  pause
  exit /b 1
)

if not exist "node_modules\@tauri-apps\cli" (
  echo [INFO] Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed!
    pause
    exit /b 1
  )
)

echo [INFO] Starting Mazzi (Tauri dev)...
call npm run tauri dev
if errorlevel 1 (
  echo [ERROR] Tauri dev failed!
  pause
  exit /b 1
)

