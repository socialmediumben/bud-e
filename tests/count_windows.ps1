$code = @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Collections.Generic;

public class WinEnum2 {
    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    public static int CountWindows() {
        int count = 0;
        EnumWindows((hWnd, lParam) => {
            count++;
            return true;
        }, IntPtr.Zero);
        return count;
    }
}
'@

Add-Type -TypeDefinition $code
$count = [WinEnum2]::CountWindows()
Write-Host "Total windows seen by background session: $count"
