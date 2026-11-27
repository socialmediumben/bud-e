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

def send_def_window_proc(cmd_id):
    hwnd = user32.GetForegroundWindow() or user32.GetDesktopWindow()
    lParam = cmd_id << 16
    res = user32.DefWindowProcW(hwnd, WM_APPCOMMAND, hwnd, lParam)
    print(f"DefWindowProcW for cmd {cmd_id}: res = {res}")

send_def_window_proc(APPCOMMAND_VOLUME_UP)
send_def_window_proc(APPCOMMAND_VOLUME_DOWN)
