@echo off
title BUD-E // PUSH TO GITHUB
color 0A

echo ==============================================================================
echo        BUD-E // PUSH CODEBASE TO GITHUB REPOSITORY
echo ==============================================================================
echo.
echo [*] Entering Bud-E project directory...
cd /d "%~dp0"

echo [*] Target Repository: https://github.com/socialmediumben/bud-e.git
echo [*] Current Branch:    main
echo.
echo [*] Pushing all commits to GitHub...
git push -u origin main

if %ERRORLEVEL% EQU 0 (
    echo.
    echo ==============================================================================
    echo   [SUCCESS] BUD-E IS LIVE ON GITHUB!
    echo   URL: https://github.com/socialmediumben/bud-e
    echo ==============================================================================
) else (
    echo.
    echo [!] Push encountered an issue. If Git Credential Manager asked for sign-in,
    echo     please complete the login in your browser and run this again.
)
echo.
pause
