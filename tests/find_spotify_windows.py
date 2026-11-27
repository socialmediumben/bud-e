import ctypes
from ctypes import wintypes

user32 = ctypes.windll.user32

spotify_windows = []

def enum_windows_callback(hwnd, extra):
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    
    # Check class name
    class_buf = ctypes.create_unicode_buffer(256)
    user32.GetClassNameW(hwnd, class_buf, 256)
    
    # Check title
    title_buf = ctypes.create_unicode_buffer(256)
    user32.GetWindowTextW(hwnd, title_buf, 256)
    
    c_name = class_buf.value
    t_name = title_buf.value

    if 'spotify' in c_name.lower() or 'spotify' in t_name.lower():
        spotify_windows.append((hwnd, pid.value, c_name, t_name))
    return True

EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
user32.EnumWindows(EnumWindowsProc(enum_windows_callback), 0)

print(f"Found {len(spotify_windows)} Spotify related windows:")
for h, p, c, t in spotify_windows:
    print(f"HWND: {h} | PID: {p} | Class: '{c}' | Title: '{t}'")
