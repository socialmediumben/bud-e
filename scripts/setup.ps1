param(
    [string]$ProjectDir = (Join-Path $PSScriptRoot "..")
)

$Host.UI.RawUI.WindowTitle = "BUD-E // WORKSHOP INSTALLER [v1.4.1]"

Write-Host "==============================================================================" -ForegroundColor Cyan
Write-Host "       BUD-E // CYBERNETIC WORKSHOP ASSISTANT - ONE-CLICK SETUP [v1.4.1]" -ForegroundColor Cyan
Write-Host "==============================================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "[*] Analyzing system environment..." -ForegroundColor Yellow

$resolvedDir = (Resolve-Path $ProjectDir).Path

# 1. Discover Python 3
$pythonCandidates = @()

# A. User-level Autodesk Fusion 360 Embedded Python (Standard install)
if ($env:LocalAppData) {
    $userAutodesk = Resolve-Path "$env:LocalAppData\Autodesk\webdeploy\production\*\Python\python.exe" -ErrorAction SilentlyContinue
    if ($userAutodesk) { $pythonCandidates += ($userAutodesk | Select-Object -ExpandProperty Path) }
}

# B. System-level Autodesk Fusion 360 Embedded Python (Admin install)
if ($env:ProgramFiles) {
    $sysAutodesk = Resolve-Path "$env:ProgramFiles\Autodesk\webdeploy\production\*\Python\python.exe" -ErrorAction SilentlyContinue
    if ($sysAutodesk) { $pythonCandidates += ($sysAutodesk | Select-Object -ExpandProperty Path) }
}

# C. User-level Python (e.g. from python.org)
if ($env:LocalAppData) {
    $userPy = Resolve-Path "$env:LocalAppData\Programs\Python\Python3*\python.exe" -ErrorAction SilentlyContinue
    if ($userPy) { $pythonCandidates += ($userPy | Select-Object -ExpandProperty Path) }
}

# D. Program Files Python
if ($env:ProgramFiles) {
    $pfPy = Resolve-Path "$env:ProgramFiles\Python3*\python.exe" -ErrorAction SilentlyContinue
    if ($pfPy) { $pythonCandidates += ($pfPy | Select-Object -ExpandProperty Path) }
}

# E. System PATH Python (filter out empty Microsoft Store 0KB app execution alias)
$pathPy = (Get-Command python -ErrorAction SilentlyContinue).Source
if ($pathPy -and $pathPy -notmatch "WindowsApps") {
    $pythonCandidates += $pathPy
}

# F. Python Launcher (py.exe)
$pyLauncher = (Get-Command py -ErrorAction SilentlyContinue).Source
if ($pyLauncher) {
    $pythonCandidates += $pyLauncher
}

$selectedPython = $null
foreach ($cand in $pythonCandidates) {
    if ($cand -and (Test-Path $cand)) {
        $selectedPython = $cand
        break
    }
}

if (-not $selectedPython) {
    Write-Host ""
    Write-Host "[!] Python 3 was not detected on this machine." -ForegroundColor Red
    Write-Host ""
    Write-Host "Bud-E requires Python 3.10+ (or Autodesk Fusion 360) to run its backend bridge." -ForegroundColor White
    Write-Host "Opening the official Python installer download page..." -ForegroundColor Yellow
    Start-Process "https://www.python.org/downloads/"
    Write-Host ""
    Write-Host "Please install Python (remember to check 'Add Python to PATH'), then re-run this setup!" -ForegroundColor Yellow
    Write-Host ""
    Read-Host "Press Enter to exit"
    exit 1
}

Write-Host "[v] Python 3 detected: $selectedPython" -ForegroundColor Green

# 2. Deploy Autodesk Fusion 360 Add-In
Write-Host ""
Write-Host "[*] Checking Autodesk Fusion 360 Add-Ins directory..." -ForegroundColor Yellow
$deployScript = Join-Path $resolvedDir "deploy_addin.py"
& $selectedPython $deployScript

# 3. Create Desktop Shortcut
Write-Host ""
Write-Host "[*] Creating 'Bud-E Cybernetic Deck' shortcut on your Desktop..." -ForegroundColor Yellow
$shortcutScript = Join-Path $resolvedDir "scripts\create_shortcut.ps1"
& $shortcutScript -ProjectDir $resolvedDir

Write-Host ""
Write-Host "==============================================================================" -ForegroundColor Green
Write-Host "  [SUCCESS] BUD-E SETUP IS COMPLETE ON THIS MACHINE!" -ForegroundColor Green
Write-Host "==============================================================================" -ForegroundColor Green
Write-Host ""
Write-Host "  To launch Bud-E:" -ForegroundColor White
Write-Host "  - Double-click the 'Bud-E Cybernetic Deck' shortcut on your Desktop." -ForegroundColor Cyan
Write-Host ""
Read-Host "Press Enter to close"
