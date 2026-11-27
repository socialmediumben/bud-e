import ctypes

user32 = ctypes.windll.user32

spotify_hwnd = user32.FindWindowW("SpotifyMainWindow", None)
print(f"Spotify hwnd: {spotify_hwnd}")

if spotify_hwnd:
    WM_APPCOMMAND = 0x0319
    APPCOMMAND_MEDIA_PLAY_PAUSE = 14
    lParam = APPCOMMAND_MEDIA_PLAY_PAUSE << 16
    print(f"Sending WM_APPCOMMAND to Spotify (hwnd={spotify_hwnd}, lParam={hex(lParam)})")
    res = user32.SendMessageW(spotify_hwnd, WM_APPCOMMAND, 0, lParam)
    print(f"SendMessageW result: {res}")
