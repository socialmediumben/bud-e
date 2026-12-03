@echo off
title Install Bud-E Localhost SSL Certificate
echo ========================================================
echo   Bud-E // Trusted Localhost SSL Certificate Installer
echo ========================================================
echo.
echo Installing certificate to Current User Trusted Root store...
echo Windows will show a Security Warning dialog:
echo "You are about to install a certificate... Do you want to install this certificate?"
echo.
echo Please click [ YES ] on that dialog to trust Bud-E on your PC.
echo.
certutil -addstore -user "Root" "%~dp0services\backend\certs\server.crt"
echo.
if %ERRORLEVEL% EQU 0 (
    echo [v] SUCCESS: Bud-E SSL Certificate is now trusted by Windows and iCUE!
) else (
    echo [!] Installation failed or was cancelled.
)
echo.
pause
