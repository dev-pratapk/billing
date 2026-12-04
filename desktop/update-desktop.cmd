@echo off
REM Updates the VGR Boutique desktop app on this laptop from the latest code (ADR 0024).
REM Needs Git and Node.js 22 on the laptop, and this repository cloned once. Double-click to run.
setlocal
cd /d "%~dp0.."
echo.
echo [1/4] Getting the latest code...
git pull --ff-only || goto :fail
cd desktop
echo [2/4] Installing parts (first time takes a few minutes)...
call npm ci || goto :fail
echo [3/4] Making the installer...
call npm run dist:win || goto :fail
set "SETUP="
for /f "delims=" %%f in ('dir /b /o-d "release\VGR-Boutique-Setup-*.exe"') do if not defined SETUP set "SETUP=%%f"
if not defined SETUP goto :fail
echo [4/4] Installing %SETUP% (the app closes and opens again)...
taskkill /im "VGR Boutique.exe" /f >nul 2>&1
"release\%SETUP%" /S --force-run || goto :fail
echo.
echo Done. Login, printers and WhatsApp stay as they were.
timeout /t 5 >nul
exit /b 0
:fail
echo.
echo Something went wrong (see the lines above). Nothing was changed on this laptop.
pause
exit /b 1
