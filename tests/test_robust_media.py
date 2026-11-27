import ctypes
import time
import subprocess

user32 = ctypes.windll.user32

KEYEVENTF_EXTENDEDKEY = 0x0001
KEYEVENTF_KEYUP = 0x0002
WM_APPCOMMAND = 0x0319

VK_MAP = {
    "play_pause": 0xB3,
    "next": 0xB0,
    "prev": 0xB1,
    "stop": 0xB2,
    "mute": 0xAD,
    "vol_down": 0xAE,
    "vol_up": 0xAF,
}

APP_CMD_MAP = {
    "play_pause": 14,
    "next": 11,
    "prev": 12,
    "stop": 13,
    "mute": 8,
    "vol_down": 9,
    "vol_up": 10,
}

WSH_MAP = {
    "mute": 173,
    "vol_down": 174,
    "vol_up": 175,
    "next": 176,
    "prev": 177,
    "stop": 178,
    "play_pause": 179,
}

def robust_media_dispatch(action: str) -> bool:
    print(f"[MEDIA] Dispatching '{action}' across all Win32 layers...", flush=True)
    
    # Layer 1: Win32 keybd_event with bScan=0 (EXTENDEDKEY)
    vk = VK_MAP.get(action)
    if vk:
        user32.keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY, 0)
        time.sleep(0.02)
        user32.keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, 0)

    # Layer 2: WM_APPCOMMAND to desktop window
    app_cmd = APP_CMD_MAP.get(action)
    if app_cmd:
        hwnd = user32.GetForegroundWindow() or user32.GetDesktopWindow()
        user32.DefWindowProcW(hwnd, WM_APPCOMMAND, hwnd, app_cmd << 16)

    # Layer 3: WScript.Shell SendKeys via PowerShell
    wsh_char = WSH_MAP.get(action)
    if wsh_char:
        try:
            cmd = f"(New-Object -ComObject WScript.Shell).SendKeys([char]{wsh_char})"
            subprocess.run(['powershell', '-NoProfile', '-Command', cmd], timeout=1.5, capture_output=True)
        except Exception as e:
            print(f"[MEDIA] WSH fallback error: {e}", flush=True)

    print(f"[MEDIA] '{action}' successfully dispatched.", flush=True)
    return True

robust_media_dispatch("vol_up")
robust_media_dispatch("vol_down")
robust_media_dispatch("play_pause")
