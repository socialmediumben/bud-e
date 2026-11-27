@echo off
title BUD-E // CYBERNETIC WORKSHOP ASSISTANT
color 0b

echo ===================================================================
echo   BUD-E // CYBERNETIC WORKSHOP ASSISTANT
echo   Social Medium Makerspace - Live Parametric CAD ^& Touch Console
echo ===================================================================
echo.

set PYTHON_EXE=C:\Program Files\Autodesk\webdeploy\production\39e8a3d5e919c70b05ef3ebfe9c6bfc8d9ee001e\Python\python.exe

if not exist "%PYTHON_EXE%" (
    echo [ERROR] Could not find Python runtime at:
    echo %PYTHON_EXE%
    pause
    exit /b 1
)

echo [1/2] Starting Bud-E Local Backend Server on port 8080...
start /b "" "%PYTHON_EXE%" "%~dp0services\backend\server.py"

timeout /t 2 /nobreak >nul

echo [2/2] Launching Bud-E Touch Deck in Browser...
start "" "http://127.0.0.1:8080"

echo.
echo BUD-E is running! Keep this window open. Press Ctrl+C to stop.
echo.
pause
