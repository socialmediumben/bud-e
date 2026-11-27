import ctypes
import comtypes
from comtypes import CLSCTX_ALL
from ctypes import cast, POINTER

print("Testing audio endpoint volume via Windows Core Audio API...")
try:
    from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume
    devices = AudioUtilities.GetSpeakers()
    interface = devices.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
    volume = cast(interface, POINTER(IAudioEndpointVolume))
    current_vol = volume.GetMasterVolumeLevelScalar()
    print("Current Master Volume:", current_vol)
except Exception as e:
    print("pycaw error / not installed:", e)
