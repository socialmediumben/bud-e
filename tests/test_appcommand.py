import ctypes
import time

user32 = ctypes.windll.user32

WM_APPCOMMAND = 0x0319

APPCOMMAND_VOLUME_MUTE = 8
APPCOMMAND_VOLUME_DOWN = 9
APPCOMMAND_VOLUME_UP = 10
APPCOMMAND_MEDIA_NEXTTRACK = 11
APPCOMMAND_MEDIA_PREVIOUSTRACK = 12
APPCOMMAND_MEDIA_STOP = 13
APPCOMMAND_MEDIA_PLAY_PAUSE = 14

def send_app_command(cmd_id):
    # Get the foreground window or desktop window
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        hwnd = user32.GetDesktopWindow()
    lParam = cmd_id << 16
    print(f"Sending WM_APPCOMMAND {cmd_id} (lParam={hex(lParam)}) to hwnd={hwnd}")
    res = user32.SendMessageW(hwnd, WM_APPCOMMAND, hwnd, lParam)
    print("SendMessageW result:", res)

print("Testing WM_APPCOMMAND for Volume Up...")
send_app_command(APPCOMMAND_VOLUME_UP)
