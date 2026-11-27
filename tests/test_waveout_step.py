import ctypes

winmm = ctypes.windll.winmm
vol = ctypes.c_uint32()
winmm.waveOutGetVolume(0, ctypes.byref(vol))
current = vol.value & 0xFFFF
print(f"Current raw waveOut volume: {current} / {0xFFFF} ({current/0xFFFF * 100:.1f}%)")
