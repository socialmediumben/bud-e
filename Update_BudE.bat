@echo off
setlocal enabledelayedexpansion
title BUD-E // APP UPDATER
color 0B

echo ==============================================================================
echo        BUD-E // CYBERNETIC WORKSHOP ASSISTANT - UPDATER
echo ==============================================================================
echo.

set "PROJECT_DIR=%~dp0"
if "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR:~0,-1%"

:: 1. Check if this is a Git repository
if exist "%PROJECT_DIR%\.git" (
    echo [*] Git repository detected. Fetching latest updates from GitHub...
    git pull origin main
    if %ERRORLEVEL% EQU 0 (
        echo [v] Codebase updated successfully from GitHub!
    ) else (
        echo [!] Git pull encountered a notice or needs remote setup.
    )
) else (
    echo [*] Standalone package detected.
    echo If you downloaded a new Bud-E_Beta_Package.zip, extract it here to update.
    echo Your personal API keys and settings in "config.json" will remain safe.
)

:: 2. Re-deploy Fusion 360 Add-In to ensure latest bridge features are active
echo.
echo [*] Synchronizing Fusion 360 Add-In bridge...
set "PYTHON_EXE="
for /d %%i in ("%ProgramFiles%\Autodesk\webdeploy\production\*") do (
    if exist "%%i\Python\python.exe" set "PYTHON_EXE=%%i\Python\python.exe"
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

if defined PYTHON_EXE (
    "%PYTHON_EXE%" "%PROJECT_DIR%\deploy_addin.py"
) else (
    echo [!] Python not found to update Fusion Add-In.
)

echo.
echo ==============================================================================
echo   [SUCCESS] BUD-E UPDATE CHECK COMPLETE!
echo ==============================================================================
echo.
pause
