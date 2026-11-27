import ctypes
from ctypes import wintypes
import time

user32 = ctypes.windll.user32

class KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_ulonglong),
    ]

class INPUT_UNION(ctypes.Union):
    _fields_ = [
        ("ki", KEYBDINPUT),
    ]

class INPUT(ctypes.Structure):
    _fields_ = [
        ("type", wintypes.DWORD),
        ("union", INPUT_UNION),
    ]

INPUT_KEYBOARD = 1
KEYEVENTF_EXTENDEDKEY = 0x0001
KEYEVENTF_KEYUP = 0x0002

def send_key_via_sendinput(vk):
    # Key down
    inp_down = INPUT()
    inp_down.type = INPUT_KEYBOARD
    inp_down.union.ki.wVk = vk
    inp_down.union.ki.wScan = 0
    inp_down.union.ki.dwFlags = KEYEVENTF_EXTENDEDKEY
    inp_down.union.ki.time = 0
    inp_down.union.ki.dwExtraInfo = 0

    # Key up
    inp_up = INPUT()
    inp_up.type = INPUT_KEYBOARD
    inp_up.union.ki.wVk = vk
    inp_up.union.ki.wScan = 0
    inp_up.union.ki.dwFlags = KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP
    inp_up.union.ki.time = 0
    inp_up.union.ki.dwExtraInfo = 0

    inputs = (INPUT * 2)(inp_down, inp_up)
    res = user32.SendInput(2, inputs, ctypes.sizeof(INPUT))
    print(f"SendInput for vk {hex(vk)} returned: {res}")
    return res == 2

print("Testing SendInput for Volume Up (0xAF)...")
send_key_via_sendinput(0xAF)
time.sleep(0.1)
print("Testing SendInput for Play/Pause (0xB3)...")
send_key_via_sendinput(0xB3)
