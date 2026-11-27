import ctypes
import time

user32 = ctypes.windll.user32

VK_VOLUME_UP = 0xAF
VK_VOLUME_DOWN = 0xAE
VK_MEDIA_PLAY_PAUSE = 0xB3

print("MapVirtualKeyW vol_up:", user32.MapVirtualKeyW(VK_VOLUME_UP, 0))
print("MapVirtualKeyW play_pause:", user32.MapVirtualKeyW(VK_MEDIA_PLAY_PAUSE, 0))
