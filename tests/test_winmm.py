import ctypes

winmm = ctypes.windll.winmm
vol = ctypes.c_uint32()
res = winmm.waveOutGetVolume(0, ctypes.byref(vol))
print(f"waveOutGetVolume res={res}, vol={hex(vol.value)}")
