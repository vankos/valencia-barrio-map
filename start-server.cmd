@echo off
setlocal
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python was not found. Install Python or just open index.html directly.
  pause
  exit /b 1
)
start "Valencia map server" cmd /k python -m http.server 8765 --bind 127.0.0.1
timeout /t 2 >nul
start "" http://127.0.0.1:8765/
endlocal
