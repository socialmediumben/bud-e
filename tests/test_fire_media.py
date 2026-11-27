import ctypes
import time

user32 = ctypes.windll.user32

VK_VOLUME_UP = 0xAF
VK_VOLUME_DOWN = 0xAE
VK_VOLUME_MUTE = 0xAD
VK_MEDIA_PLAY_PAUSE = 0xB3
VK_MEDIA_NEXT = 0xB0
VK_MEDIA_PREV = 0xB1

KEYEVENTF_EXTENDEDKEY = 0x0001
KEYEVENTF_KEYUP = 0x0002
WM_APPCOMMAND = 0x0319

def fire_media(vk, app_cmd):
    # 1. Standard keybd_event with scan=0
    user32.keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY, 0)
    time.sleep(0.02)
    user32.keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, 0)
    
    # 2. DefWindowProc with WM_APPCOMMAND as fallback
    hwnd = user32.GetForegroundWindow() or user32.GetDesktopWindow()
    user32.DefWindowProcW(hwnd, WM_APPCOMMAND, hwnd, app_cmd << 16)
    print(f"Fired media for vk {hex(vk)}, app_cmd {app_cmd}")

fire_media(VK_VOLUME_UP, 10)
fire_media(VK_VOLUME_DOWN, 9)
