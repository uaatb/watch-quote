@echo off
setlocal
cd /d "%~dp0"
title Watch Repair Quote - dev
echo.
echo   Watch Repair Quote - DEV APP
echo   Folder: %CD%
echo.
where node >nul 2>&1
if errorlevel 1 goto nonode
node scripts\dev-launch.js
set "CODE=%errorlevel%"
echo.
if "%CODE%"=="0" (
  echo   App closed normally.
) else (
  echo   Exit code: %CODE%
  echo   If no window appeared, copy the lines above and send them over.
)
echo.
pause
exit /b 0

:nonode
echo   [ERROR] Node.js not found in PATH.
echo   Install Node.js, then run: npm install
echo.
pause
exit /b 1
