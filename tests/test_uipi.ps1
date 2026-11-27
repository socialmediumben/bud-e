$code = @"
using System;
using System.Runtime.InteropServices;
public class InputTester {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint SendInput(uint nInputs, IntPtr pInputs, int cbSize);
}
"@
Add-Type -TypeDefinition $code
Write-Host "Compiles clean."
