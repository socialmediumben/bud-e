import ctypes
from ctypes import wintypes
import sys

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32

CF_UNICODETEXT = 13

user32.OpenClipboard.argtypes = [wintypes.HWND]
user32.OpenClipboard.restype = wintypes.BOOL

user32.CloseClipboard.argtypes = []
user32.CloseClipboard.restype = wintypes.BOOL

user32.GetClipboardData.argtypes = [wintypes.UINT]
user32.GetClipboardData.restype = wintypes.HANDLE

kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
kernel32.GlobalLock.restype = wintypes.LPVOID

kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
kernel32.GlobalUnlock.restype = wintypes.BOOL

def get_clipboard_text():
    try:
        if not user32.OpenClipboard(None):
            return "Failed to open clipboard"
        handle = user32.GetClipboardData(CF_UNICODETEXT)
        if not handle:
            return ""
        ptr = kernel32.GlobalLock(handle)
        if not ptr:
            return ""
        text = ctypes.c_wchar_p(ptr).value
        kernel32.GlobalUnlock(handle)
        return text or ""
    finally:
        user32.CloseClipboard()

try:
    res = get_clipboard_text()
    print("SUCCESS: Clipboard text fetched:", repr(res[:50] if res else ""))
except Exception as e:
    print("ERROR:", e)
