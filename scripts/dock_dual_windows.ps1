<#
.SYNOPSIS
    Docks Bud-E HUD (top) and Google Antigravity (bottom) onto the secondary monitor (Display 1)
    in standalone Chrome App mode without browser headers, dynamically scales to any screen resolution,
    and pins both windows across all Windows 11 Virtual Desktops.
#>

param(
    [double]$Ratio = 0.67,       # Proportional split: 0.67 (2/3), 0.50 (1/2), 0.75 (3/4)
    [switch]$NativeSnap = $false,
    [switch]$NoPin = $false,
    [switch]$ForceRelaunch = $false
)

Add-Type -AssemblyName System.Windows.Forms

# 1. Determine Target Monitor Dynamically (Any monitor, scaling to actual dimensions)
$screens = [System.Windows.Forms.Screen]::AllScreens
$secScreen = $screens | Where-Object { -not $_.Primary } | Select-Object -First 1

if (-not $secScreen) {
    Write-Warning "Secondary screen not found; defaulting to primary screen for docking."
    $secScreen = [System.Windows.Forms.Screen]::PrimaryScreen
}

$x = $secScreen.WorkingArea.X
$y = $secScreen.WorkingArea.Y
$w = $secScreen.WorkingArea.Width
$totalH = $secScreen.WorkingArea.Height

# Dynamically calculate heights based on ratio (never hardcoded pixels)
if ($Ratio -lt 0.1 -or $Ratio -gt 0.9) { $Ratio = 0.67 }
$topH = [math]::Round($totalH * $Ratio)
$botH = $totalH - $topH

# Windows shadow border compensation (-7px left/right margins)
$winX = $x - 7
$winW = $w + 14

Write-Host "Target Screen: $($secScreen.DeviceName)"
Write-Host "Screen Working Area: Width=$w px, Height=$totalH px"
Write-Host "Split Ratio: $([math]::Round($Ratio * 100))% Top / $([math]::Round((1 - $Ratio) * 100))% Bottom"
Write-Host "Top Slot: X=$winX, Y=$y, W=$winW, H=$topH"
Write-Host "Bottom Slot: X=$winX, Y=$($y + $topH), W=$winW, H=$botH"

# 2. Compile Win32 Desktop & Window Manager
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public class DeckWindowManager {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern IntPtr OpenDesktop(string lpszDesktop, uint dwFlags, bool fInherit, uint dwDesiredAccess);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SetThreadDesktop(IntPtr hDesktop);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool CloseDesktop(IntPtr hDesktop);

    [DllImport("user32.dll")]
    public static extern bool EnumDesktopWindows(IntPtr hDesktop, EnumWindowsProc lpfn, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    public const uint SWP_NOZORDER = 0x0004;
    public const uint SWP_SHOWWINDOW = 0x0040;
    public const int SW_RESTORE = 9;
    public const uint GENERIC_ALL = 0x10000000;

    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    public struct WindowEntry {
        public IntPtr Handle;
        public string Title;
        public string ClassName;
    }

    public static List<WindowEntry> GetWindowsOnDefaultDesktop() {
        var list = new List<WindowEntry>();
        IntPtr hDesk = OpenDesktop("default", 0, false, GENERIC_ALL);
        if (hDesk == IntPtr.Zero) return list;

        EnumDesktopWindows(hDesk, (hWnd, lParam) => {
            if (IsWindowVisible(hWnd)) {
                StringBuilder sbTitle = new StringBuilder(512);
                GetWindowText(hWnd, sbTitle, 512);
                string title = sbTitle.ToString();

                StringBuilder sbClass = new StringBuilder(256);
                GetClassName(hWnd, sbClass, 256);
                string cls = sbClass.ToString();

                if (!string.IsNullOrWhiteSpace(title)) {
                    list.Add(new WindowEntry { Handle = hWnd, Title = title, ClassName = cls });
                }
            }
            return true;
        }, IntPtr.Zero);

        CloseDesktop(hDesk);
        return list;
    }

    public static bool MoveAndRestore(IntPtr hWnd, int x, int y, int width, int height) {
        IntPtr hDesk = OpenDesktop("default", 0, false, GENERIC_ALL);
        if (hDesk != IntPtr.Zero) SetThreadDesktop(hDesk);

        ShowWindow(hWnd, SW_RESTORE);
        bool ok = SetWindowPos(hWnd, IntPtr.Zero, x, y, width, height, SWP_NOZORDER | SWP_SHOWWINDOW);

        if (hDesk != IntPtr.Zero) CloseDesktop(hDesk);
        return ok;
    }
}
"@ -ErrorAction SilentlyContinue

# 3. Locate Chrome Path Safely
$chrome = $null
$possiblePaths = @(
    "C:\Program Files\Google\Chrome\Application\chrome.exe",
    "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
)
foreach ($p in $possiblePaths) {
    if (Test-Path $p) {
        $chrome = $p
        break
    }
}
if (-not $chrome) {
    $cmd = Get-Command "chrome.exe" -ErrorAction SilentlyContinue
    if ($cmd) { $chrome = $cmd.Source }
}

if (-not $chrome) {
    Write-Error "Google Chrome executable not found."
    exit 1
}

# 4. Find Windows (Strict Browser Window Matching, including early loading titles)
function Get-DeckWindows {
    $all = [DeckWindowManager]::GetWindowsOnDefaultDesktop()
    $browserWins = $all | Where-Object { 
        $_.ClassName -eq "Chrome_WidgetWin_1" -or $_.ClassName -eq "ApplicationFrameWindow" 
    }
    
    $hud = $browserWins | Where-Object { 
        $_.Title -like "*BUD-E*" -or $_.Title -like "*8080*" 
    } | Select-Object -First 1
    
    $agy = $browserWins | Where-Object { 
        ($_.Title -like "*Antigravity*" -or $_.Title -like "*antigravity*") -and $_.Title -notlike "*BUD-E*" 
    } | Select-Object -First 1
    
    return @{ Hud = $hud; Antigravity = $agy }
}

$wins = Get-DeckWindows

# Launch Bud-E in Chrome --app mode with initial position & size
if (-not $wins.Hud -or $ForceRelaunch) {
    Write-Host "Launching Bud-E HUD in clean Chrome App frame (Top Slot)..."
    $hudArgs = "--app=http://127.0.0.1:8080 --window-position=$x,$y --window-size=$w,$topH"
    Start-Process -FilePath $chrome -ArgumentList $hudArgs
    Start-Sleep -Milliseconds 600
}

# Launch Antigravity in Chrome --app mode with initial position & size
$agyY = $y + $topH
if (-not $wins.Antigravity -or $ForceRelaunch) {
    Write-Host "Launching Antigravity Remote in clean Chrome App frame (Bottom Slot)..."
    $agyArgs = "--app=https://antigravity.google.com --window-position=$x,$agyY --window-size=$w,$botH"
    Start-Process -FilePath $chrome -ArgumentList $agyArgs
    Start-Sleep -Milliseconds 600
}

# Wait for both windows to be discovered
$attempts = 0
while ($attempts -lt 15 -and (-not $wins.Hud -or -not $wins.Antigravity)) {
    Start-Sleep -Milliseconds 500
    $wins = Get-DeckWindows
    $attempts++
}

# 5. Lock In Exact Pixel Alignment & Snap
if ($wins.Hud) {
    Write-Host "[v] Snapping Bud-E HUD (HWND $($wins.Hud.Handle)) -> Top $([math]::Round($Ratio*100))% ($winW x $topH)..."
    [DeckWindowManager]::MoveAndRestore($wins.Hud.Handle, $winX, $y, $winW, $topH) | Out-Null
} else {
    Write-Warning "Bud-E HUD browser window not found."
}

if ($wins.Antigravity) {
    Write-Host "[v] Snapping Antigravity Remote (HWND $($wins.Antigravity.Handle)) -> Bottom $([math]::Round((1-$Ratio)*100))% ($winW x $botH)..."
    [DeckWindowManager]::MoveAndRestore($wins.Antigravity.Handle, $winX, $agyY, $winW, $botH) | Out-Null
} else {
    Write-Warning "Antigravity browser window not found."
}

# 6. Virtual Desktop Pinning
if (-not $NoPin) {
    $toolPath = Join-Path $PSScriptRoot "..\tools\VirtualDesktop11-24H2.exe"
    if (Test-Path $toolPath) {
        Write-Host "Pinning windows across all Virtual Desktops..."
        if ($wins.Hud) {
            & $toolPath "/PinWindowHandle:$($wins.Hud.Handle)" | Out-Null
            Write-Host "[v] Bud-E HUD pinned to all virtual desktops."
        }
        if ($wins.Antigravity) {
            & $toolPath "/PinWindowHandle:$($wins.Antigravity.Handle)" | Out-Null
            Write-Host "[v] Antigravity Remote pinned to all virtual desktops."
        }
    }
}

Write-Host "Dual-Deck snapped and locked!"
