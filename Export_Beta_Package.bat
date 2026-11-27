@echo off
setlocal enabledelayedexpansion
title BUD-E // EXPORT CLEAN BETA PACKAGE
color 0B

echo ==============================================================================
echo        BUD-E // EXPORT CLEAN BETA TESTER PACKAGE
echo ==============================================================================
echo.
echo [*] Packaging a sanitized, ready-to-share ZIP for beta testers...

set "PROJECT_DIR=%~dp0"
if "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR:~0,-1%"

:: Discover Python 3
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

if not defined PYTHON_EXE (
    echo [ERROR] Python 3 not found.
    pause
    exit /b 1
)

"%PYTHON_EXE%" "%PROJECT_DIR%\scripts\package_beta.py"
echo.
pause
