@echo off
setlocal
cd /d "%~dp0"
echo.
echo   Watch Repair Quote - UI PREVIEW (fake data, safe)
echo.
start "watch-quote-preview" /min cmd /c "node scripts\preview.js"
ping -n 3 127.0.0.1 >nul
start "" "http://127.0.0.1:7788"
echo   Browser opened: http://127.0.0.1:7788
echo   The preview server runs in a minimized window (watch-quote-preview).
echo   Close that window to stop the server.
echo.
pause
