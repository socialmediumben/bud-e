@echo off
setlocal enabledelayedexpansion
title BUD-E DUAL DECK LAUNCHER [v1.5.0]
echo ========================================================
echo        BUD-E // WORKSHOP DUAL-DECK INITIALIZER [v1.5.0]
echo ========================================================
echo.

:: 1. Resolve Project Root Directory Dynamically
set "PROJECT_DIR=%~dp0"
if "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR:~0,-1%"

:: 2. Resolve Python Executable Dynamically
set "PYTHON_EXE="

:: A. Check for Autodesk Fusion 360 Embedded Python (User & Admin paths)
for /d %%i in ("%LocalAppData%\Autodesk\webdeploy\production\*") do (
    if exist "%%i\Python\python.exe" set "PYTHON_EXE=%%i\Python\python.exe"
)
if not defined PYTHON_EXE (
    for /d %%i in ("%ProgramFiles%\Autodesk\webdeploy\production\*") do (
        if exist "%%i\Python\python.exe" set "PYTHON_EXE=%%i\Python\python.exe"
    )
)

:: B. Check for System Python if Autodesk not found
if not defined PYTHON_EXE (
    for /f "tokens=*" %%p in ('where python 2^>nul') do (
        if not defined PYTHON_EXE set "PYTHON_EXE=%%p"
    )
)

:: C. Check for Python Launcher py.exe
if not defined PYTHON_EXE (
    for /f "tokens=*" %%p in ('where py 2^>nul') do (
        if not defined PYTHON_EXE set "PYTHON_EXE=%%p"
    )
)

if not defined PYTHON_EXE (
    echo [ERROR] No Python 3 executable found! Please install Python 3.
    pause
    exit /b 1
)
echo [*] Using Python: %PYTHON_EXE%

:: 3. Resolve Browser Executable (Chrome or Edge)
set "BROWSER_EXE="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    set "BROWSER_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
) else if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
    set "BROWSER_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
) else if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
    set "BROWSER_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"
) else if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
    set "BROWSER_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
) else if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
    set "BROWSER_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
)

if not defined BROWSER_EXE (
    echo [ERROR] Neither Google Chrome nor Microsoft Edge was found.
    pause
    exit /b 1
)
echo [*] Using Browser: %BROWSER_EXE%

:: 4. Ensure Bud-E backend server is active on port 8080
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8080/api/status' -TimeoutSec 1; exit 0 } catch { exit 1 }"
if %ERRORLEVEL% NEQ 0 (
    echo [*] Starting Bud-E Backend Server on port 8080...
    start /B "" "%PYTHON_EXE%" "%PROJECT_DIR%\services\backend\server.py"
    timeout /t 2 /nobreak >nul
) else (
    echo [v] Bud-E Backend Server is active on port 8080.
)

:: 5. Launch Bud-E HUD (with auto-dock trigger) and Antigravity in Clean App Mode
echo [*] Launching Bud-E HUD in clean App frame...
start "" "%BROWSER_EXE%" --app="http://127.0.0.1:8080/?dock=1"

echo [*] Launching Antigravity Remote in clean App frame...
start "" "%BROWSER_EXE%" --app="https://antigravity.google.com"

:: 6. Give Browser 3 seconds to open and register the windows
echo [*] Initializing windows...
timeout /t 3 /nobreak >nul

:: 7. Trigger the Backend Dock Endpoint
echo [*] Snapping windows into 2/3 top + 1/3 bottom and pinning across all virtual desktops...
curl -s -X POST http://127.0.0.1:8080/api/deck/dock >nul

echo.
echo ========================================================
echo [v] Bud-E Workshop Deck is snapped and ready!
echo ========================================================
timeout /t 3
