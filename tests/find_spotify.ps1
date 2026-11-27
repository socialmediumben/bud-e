$code = @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Collections.Generic;

public class WinEnum {
    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")]
    public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    public static List<string> FindWindows(string needle) {
        var list = new List<string>();
        EnumWindows((hWnd, lParam) => {
            uint pid;
            GetWindowThreadProcessId(hWnd, out pid);
            var sbText = new StringBuilder(256);
            GetWindowText(hWnd, sbText, 256);
            var sbClass = new StringBuilder(256);
            GetClassName(hWnd, sbClass, 256);
            string title = sbText.ToString();
            string cls = sbClass.ToString();
            if (title.ToLower().Contains(needle) || cls.ToLower().Contains(needle)) {
                list.Add(string.Format("HWND: {0} | PID: {1} | Class: {2} | Title: {3}", hWnd, pid, cls, title));
            }
            return true;
        }, IntPtr.Zero);
        return list;
    }
}
'@

Add-Type -TypeDefinition $code
$res = [WinEnum]::FindWindows("spotify")
Write-Host "Found $($res.Count) Spotify windows:"
foreach ($line in $res) {
    Write-Host $line
}
