$code = @"
using System;
using System.Runtime.InteropServices;
public class Keyboard {
    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
    public static void PressKey(byte vk) {
        keybd_event(vk, 0, 1, UIntPtr.Zero);
        keybd_event(vk, 0, 1 | 2, UIntPtr.Zero);
    }
}
"@

Add-Type -TypeDefinition $code
[Keyboard]::PressKey(0xAF) # Vol Up
Write-Host "Dispatched 0xAF via C# P/Invoke in PowerShell!"
