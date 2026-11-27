param(
    [string]$Action = "list"
)

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class WindowHelper {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    public const uint SWP_NOZORDER = 0x0004;
    public const uint SWP_SHOWWINDOW = 0x0040;
    public const int SW_RESTORE = 9;

    public struct WindowInfo {
        public IntPtr Handle;
        public string Title;
        public string ClassName;
        public uint ProcessId;
    }

    public static List<WindowInfo> FindWindowsWithTitle(string titleSubstring) {
        var results = new List<WindowInfo>();
        EnumWindows((hWnd, lParam) => {
            if (IsWindowVisible(hWnd)) {
                StringBuilder sbTitle = new StringBuilder(512);
                GetWindowText(hWnd, sbTitle, 512);
                string title = sbTitle.ToString();

                if (!string.IsNullOrEmpty(title) && (string.IsNullOrEmpty(titleSubstring) || title.IndexOf(titleSubstring, StringComparison.OrdinalIgnoreCase) >= 0)) {
                    StringBuilder sbClass = new StringBuilder(256);
                    GetClassName(hWnd, sbClass, 256);
                    uint pid = 0;
                    GetWindowThreadProcessId(hWnd, out pid);

                    results.Add(new WindowInfo {
                        Handle = hWnd,
                        Title = title,
                        ClassName = sbClass.ToString(),
                        ProcessId = pid
                    });
                }
            }
            return true;
        }, IntPtr.Zero);
        return results;
    }

    public static bool MoveAndResize(IntPtr hWnd, int x, int y, int width, int height) {
        ShowWindow(hWnd, SW_RESTORE);
        return SetWindowPos(hWnd, IntPtr.Zero, x, y, width, height, SWP_NOZORDER | SWP_SHOWWINDOW);
    }
}
"@ -ErrorAction SilentlyContinue

if ($Action -eq "list") {
    [WindowHelper]::FindWindowsWithTitle("") | Where-Object { 
        $_.ClassName -notmatch "Progman|WorkerW|Shell_TrayWnd" 
    } | Format-Table -AutoSize
}
