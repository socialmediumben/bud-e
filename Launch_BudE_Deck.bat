@echo off
setlocal enabledelayedexpansion
title BUD-E CYBERNETIC WORKSHOP LAUNCHER [v2.0.0]
echo ========================================================
echo      BUD-E // CYBERNETIC WORKSHOP LAUNCHER [v2.0.0]
echo ========================================================
echo.

:: 1. Resolve Bud-E Project Root
set "PROJECT_DIR=%~dp0"
if "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR:~0,-1%"
if not exist "%PROJECT_DIR%\services\backend\server.py" (
    set "PROJECT_DIR=C:\Projects\bud-e"
)

if not exist "%PROJECT_DIR%\services\backend\server.py" (
    echo [ERROR] Could not locate Bud-E server.py at:
    echo         %PROJECT_DIR%\services\backend\server.py
    pause
    exit /b 1
)
set "SERVER_PY=%PROJECT_DIR%\services\backend\server.py"

:: 2. Resolve Python Executable Dynamically
set "PYTHON_EXE="
for /d %%i in ("%ProgramFiles%\Autodesk\webdeploy\production\*") do (
    if exist "%%i\Python\python.exe" set "PYTHON_EXE=%%i\Python\python.exe"
)
if not defined PYTHON_EXE (
    for /d %%i in ("%LocalAppData%\Autodesk\webdeploy\production\*") do (
        if exist "%%i\Python\python.exe" set "PYTHON_EXE=%%i\Python\python.exe"
    )
)
if not defined PYTHON_EXE (
    for /f "tokens=*" %%p in ('where python 2^>nul') do (
        if not defined PYTHON_EXE set "PYTHON_EXE=%%p"
    )
)
if not defined PYTHON_EXE (
    for /f "tokens=*" %%p in ('where py 2^>nul') do (
        if not defined PYTHON_EXE set "PYTHON_EXE=%%p"
    )
)

:: 3. Define App Paths
set "ANTIGRAVITY_EXE=%LocalAppData%\Programs\antigravity\Antigravity.exe"
set "ICUE_EXE=%ProgramFiles%\Corsair\Corsair iCUE5 Software\iCUE.exe"
set "STREAMDECK_EXE=%ProgramFiles%\Elgato\StreamDeck\StreamDeck.exe"

:: --------------------------------------------------------
:: CHECK 1: Bud-E Local Backend Server (:8080 / :8443)
:: --------------------------------------------------------
powershell -NoProfile -Command "try { $c = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 8080); $c.Close(); exit 0 } catch { exit 1 }" >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    if defined PYTHON_EXE (
        echo [*] Starting Bud-E Backend Server in background...
        powershell -NoProfile -Command "Start-Process -FilePath $env:PYTHON_EXE -ArgumentList ([char]34 + $env:SERVER_PY + [char]34) -WorkingDirectory $env:PROJECT_DIR -WindowStyle Hidden"
        ping -n 3 127.0.0.1 >nul
        echo [v] Bud-E Backend Server started at http://127.0.0.1:8080
    ) else (
        echo [!] Python 3 not found - could not start Bud-E Backend Server.
    )
) else (
    echo [v] Bud-E Backend Server is already running.
)

:: --------------------------------------------------------
:: CHECK 2: Google Antigravity
:: --------------------------------------------------------
tasklist /FI "IMAGENAME eq Antigravity.exe" /NH 2>nul | find /I "Antigravity.exe" >nul
if %ERRORLEVEL% NEQ 0 (
    if exist "%ANTIGRAVITY_EXE%" (
        echo [*] Launching Antigravity...
        start "" "%ANTIGRAVITY_EXE%"
    ) else (
        echo [!] Antigravity executable not found at "%ANTIGRAVITY_EXE%".
    )
) else (
    echo [v] Antigravity is already running.
)

:: --------------------------------------------------------
:: CHECK 3: Corsair iCUE
:: --------------------------------------------------------
tasklist /FI "IMAGENAME eq iCUE.exe" /NH 2>nul | find /I "iCUE.exe" >nul
if %ERRORLEVEL% NEQ 0 (
    if exist "%ICUE_EXE%" (
        echo [*] Launching Corsair iCUE...
        start "" "%ICUE_EXE%"
    ) else (
        echo [!] Corsair iCUE executable not found at "%ICUE_EXE%".
    )
) else (
    echo [v] Corsair iCUE is already running.
)

:: --------------------------------------------------------
:: CHECK 4: Elgato Stream Deck
:: --------------------------------------------------------
tasklist /FI "IMAGENAME eq StreamDeck.exe" /NH 2>nul | find /I "StreamDeck.exe" >nul
if %ERRORLEVEL% NEQ 0 (
    if exist "%STREAMDECK_EXE%" (
        echo [*] Launching Elgato Stream Deck...
        start "" "%STREAMDECK_EXE%"
    ) else (
        echo [!] Elgato Stream Deck executable not found at "%STREAMDECK_EXE%".
    )
) else (
    echo [v] Elgato Stream Deck is already running.
)

echo.
echo ========================================================
echo [v] All Bud-E Workshop systems checked and online!
echo ========================================================
ping -n 4 127.0.0.1 >nul
