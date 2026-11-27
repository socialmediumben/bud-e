$code = @'
using System;
using System.Runtime.InteropServices;
public class WinEnumTest {
    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    public static int CountWindows() {
        int count = 0;
        EnumWindows((h, l) => { count++; return true; }, IntPtr.Zero);
        return count;
    }
}
'@
Add-Type -TypeDefinition $code
$c = [WinEnumTest]::CountWindows()
Set-Content -Path "C:\Users\Ben Personal\.gemini\antigravity\scratch\bud-e\interactive_test.txt" -Value "Count: $c"
