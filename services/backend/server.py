# -*- coding: utf-8 -*-
"""
Bud-E Cybernetic Workshop Assistant - Local Backend Server
Provides REST API for the Bud-E Touch Deck, integrates Fusion 360 bridge, and tracks Windows clipboard.
Runs on 127.0.0.1:8080.
"""

import sys
import os
import re
import json
import time
import socket
import threading
import subprocess
import ctypes
from ctypes import wintypes
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import urllib.parse
import urllib.request
import ssl

def get_primary_local_ip() -> str:
    """Returns the primary non-loopback local network IP (e.g. 192.168.x.x) for LAN clients."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.1)
        s.connect(('8.8.8.8', 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        try:
            return socket.gethostbyname(socket.gethostname())
        except Exception:
            return '127.0.0.1'

def get_latest_transcript_path():
    """Dynamically locates the active or latest Antigravity conversation transcript."""
    userprofile = os.environ.get('USERPROFILE', '')
    brain_dir = os.path.join(userprofile, '.gemini', 'antigravity', 'brain')
    if not os.path.isdir(brain_dir):
        return None
    candidates = []
    try:
        for entry in os.listdir(brain_dir):
            candidate = os.path.join(brain_dir, entry, '.system_generated', 'logs', 'transcript.jsonl')
            if os.path.isfile(candidate):
                candidates.append((os.path.getmtime(candidate), candidate))
    except Exception:
        pass
    if candidates:
        candidates.sort(key=lambda x: x[0], reverse=True)
        return candidates[0][1]
    return None

# Ensure services/fusion_bridge is importable
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.abspath(os.path.join(CURRENT_DIR, '..', '..'))
FUSION_BRIDGE_DIR = os.path.join(PROJECT_ROOT, 'services', 'fusion_bridge')
FRONTEND_DIR = os.path.join(PROJECT_ROOT, 'frontend')
SCRATCH_DIR = os.path.join(PROJECT_ROOT, 'scratch')
os.makedirs(SCRATCH_DIR, exist_ok=True)
BLUEPRINT_FILE = os.path.join(SCRATCH_DIR, 'blueprint_session.json')
HUD_STATE_FILE = os.path.join(SCRATCH_DIR, 'hud_state.json')

blueprint_lock = threading.Lock()
hud_lock = threading.Lock()

active_hud_state = {
    "active_module": "BUILD",
    "active_widget": "blueprint",
    "updated_at": int(time.time())
}

def load_blueprint_session():
    with blueprint_lock:
        if os.path.exists(BLUEPRINT_FILE):
            try:
                with open(BLUEPRINT_FILE, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except Exception:
                pass
        return {
            "version": 0,
            "parameters": None,
            "features": [],
            "assembly": [],
            "markup": None,
            "updated_at": int(time.time())
        }

def save_blueprint_session(state):
    with blueprint_lock:
        state["updated_at"] = int(time.time())
        try:
            with open(BLUEPRINT_FILE, 'w', encoding='utf-8') as f:
                json.dump(state, f, indent=2)
        except Exception as e:
            print(f"[BLUEPRINT] Error saving session: {e}", flush=True)
    update_hud_state_file()

def get_hud_context():
    bp = load_blueprint_session()
    with hud_lock:
        cur_mod = active_hud_state.get("active_module", "BUILD")
        cur_wid = active_hud_state.get("active_widget", "blueprint")

    multiview_dir = os.path.join(SCRATCH_DIR, 'captures', 'multiview')
    cam_views = {}
    for face in ('top', 'front', 'back', 'left', 'right', 'bottom'):
        fp = os.path.join(multiview_dir, f'{face}_latest.png')
        if os.path.exists(fp):
            cam_views[face] = fp
    cam_top_path = cam_views.get('top')
    desk_latest_path = os.path.join(SCRATCH_DIR, 'captures', 'desk_vision_latest.png')
    has_cam = bool(cam_views) or os.path.exists(desk_latest_path)
    cam_img_path = cam_top_path or (desk_latest_path if os.path.exists(desk_latest_path) else (next(iter(cam_views.values()), None)))

    notepad_meta = {}
    try:
        synced = sync_icue_notepad_if_newer(SCRATCH_DIR, force=False)
        notepad_meta = synced if isinstance(synced, dict) else load_notepad_meta(SCRATCH_DIR)
    except Exception:
        pass

    notepad_file = os.path.join(SCRATCH_DIR, 'notepad_latest.png')
    has_notepad = os.path.exists(notepad_file)

    context = {
        "status": "ok",
        "hud": {
            "active_module": cur_mod,
            "active_widget": cur_wid,
            "deck_url": "http://127.0.0.1:8080"
        },
        "blueprint": {
            "version": bp.get("version", 0),
            "is_empty": bp.get("parameters") is None,
            "parameters": bp.get("parameters"),
            "features": bp.get("features", []),
            "assembly": bp.get("assembly", []),
            "markup": bp.get("markup"),
            "updated_at": bp.get("updated_at")
        },
        "camera": {
            "has_capture": has_cam,
            "top_view_image": cam_img_path,
            "latest_image": desk_latest_path if os.path.exists(desk_latest_path) else cam_img_path,
            "views": cam_views
        },
        "notepad": {
            "has_notes": has_notepad,
            "notes_image": notepad_file if has_notepad else None,
            "source": notepad_meta.get("source"),
            "updated_at": notepad_meta.get("updated_at"),
            "notes_text": notepad_meta.get("text")
        },
        "fusion": {
            "is_connected": getattr(fusion_client, 'is_connected', False) if 'fusion_client' in globals() else False,
            "parameters": demo_parameters if 'demo_parameters' in globals() else []
        },
        "timestamp": int(time.time())
    }
    return context

def update_hud_state_file():
    try:
        ctx = get_hud_context()
        with open(HUD_STATE_FILE, 'w', encoding='utf-8') as f:
            json.dump(ctx, f, indent=2)
    except Exception as e:
        pass

sys.path.insert(0, CURRENT_DIR)
sys.path.insert(0, PROJECT_ROOT)
sys.path.insert(0, FUSION_BRIDGE_DIR)
from client import BudEFusionClient
from agent import BudEAgent, load_config
from icue_notepad import (
    sync_icue_notepad_if_newer,
    save_direct_notepad_sync,
    load_notepad_meta,
    get_icue_doodle_latest_mtime,
)

def icue_notepad_watcher_loop():
    """Background watcher that keeps scratch/notepad_latest.png synced with Corsair iCUE Doodle Pad."""
    last_seen_mtime = 0.0
    while True:
        try:
            mt = get_icue_doodle_latest_mtime()
            if mt > last_seen_mtime + 0.01:
                meta = sync_icue_notepad_if_newer(SCRATCH_DIR, force=False)
                if meta:
                    last_seen_mtime = float(meta.get("icue_mtime", mt))
                    update_hud_state_file()
                    print(f"[ICUE-NOTEPAD] Synced doodle ({meta.get('size_bytes', 0)} bytes) -> scratch/notepad_latest.png", flush=True)
        except Exception as e:
            print(f"[ICUE-NOTEPAD] Watcher error: {e}", flush=True)
        time.sleep(2.0)

# --- Windows Clipboard Setup ---
user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32

CF_UNICODETEXT = 13

user32.OpenClipboard.argtypes = [wintypes.HWND]
user32.OpenClipboard.restype = wintypes.BOOL
user32.CloseClipboard.argtypes = []
user32.CloseClipboard.restype = wintypes.BOOL
user32.EmptyClipboard.argtypes = []
user32.EmptyClipboard.restype = wintypes.BOOL
user32.GetClipboardData.argtypes = [wintypes.UINT]
user32.GetClipboardData.restype = wintypes.HANDLE
user32.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]
user32.SetClipboardData.restype = wintypes.HANDLE

kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
kernel32.GlobalLock.restype = wintypes.LPVOID
kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
kernel32.GlobalUnlock.restype = wintypes.BOOL
kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
kernel32.GlobalAlloc.restype = wintypes.HGLOBAL

GMEM_MOVEABLE = 0x0002

clipboard_history = []
clipboard_lock = threading.Lock()
last_clipboard_text = None

# --- Global State ---
_init_cfg = load_config()
fusion_client = BudEFusionClient(
    host=_init_cfg.get('fusion_host', os.environ.get('BUDE_FUSION_HOST', '127.0.0.1')),
    port=int(_init_cfg.get('fusion_port', os.environ.get('BUDE_FUSION_PORT', '49152')))
)
agent_instance = BudEAgent(fusion_client)
current_mode = "push_to_talk"  # 'active_listen' | 'push_to_talk' | 'mute_all'

# Demo fallback parameters if Fusion is offline
demo_parameters = []


def get_native_clipboard():
    """Read UTF-16 text from Windows clipboard."""
    try:
        if not user32.OpenClipboard(None):
            return None
        handle = user32.GetClipboardData(CF_UNICODETEXT)
        if not handle:
            return None
        ptr = kernel32.GlobalLock(handle)
        if not ptr:
            return None
        text = ctypes.c_wchar_p(ptr).value
        kernel32.GlobalUnlock(handle)
        return text or ""
    except Exception:
        return None
    finally:
        user32.CloseClipboard()


def set_native_clipboard(text: str):
    """Write text to Windows clipboard with retry and PowerShell fallback."""
    for _ in range(5):
        opened = False
        try:
            if user32.OpenClipboard(None):
                opened = True
                user32.EmptyClipboard()
                encoded = text.encode('utf-16-le') + b'\x00\x00'
                h_mem = kernel32.GlobalAlloc(GMEM_MOVEABLE, len(encoded))
                ptr = kernel32.GlobalLock(h_mem)
                ctypes.memmove(ptr, encoded, len(encoded))
                kernel32.GlobalUnlock(h_mem)
                if user32.SetClipboardData(CF_UNICODETEXT, h_mem):
                    return True
        except Exception as e:
            print(f"[CLIPBOARD] Win32 write error: {e}", flush=True)
        finally:
            if opened:
                user32.CloseClipboard()
        time.sleep(0.03)

    # Fallback via Windows native clip.exe (UTF-16LE with BOM or PowerShell Set-Clipboard)
    try:
        proc = subprocess.run(
            ['powershell', '-NoProfile', '-Command', '[Console]::InputEncoding = [System.Text.Encoding]::UTF8; $input | Out-String | Set-Clipboard'],
            input=text.encode('utf-8'),
            capture_output=True,
            timeout=2.0
        )
        return proc.returncode == 0
    except Exception as e:
        print(f"[CLIPBOARD] Fallback write error: {e}", flush=True)
        return False


# --- Native Windows Camera Bridge (DirectShow -> HTTP :8089, zero browser permissions needed) ---
_cam_bridge_proc = None
_cam_bridge_lock = threading.Lock()
CAM_BRIDGE_PORT = 8089

def ensure_cam_bridge() -> bool:
    """Ensures bude_cam_bridge.exe is listening on 127.0.0.1:8089."""
    global _cam_bridge_proc
    try:
        s = socket.create_connection(('127.0.0.1', CAM_BRIDGE_PORT), timeout=0.15)
        s.close()
        return True
    except Exception:
        pass
    with _cam_bridge_lock:
        try:
            s = socket.create_connection(('127.0.0.1', CAM_BRIDGE_PORT), timeout=0.15)
            s.close()
            return True
        except Exception:
            pass
        exe_path = os.path.join(CURRENT_DIR, 'bude_cam_bridge.exe')
        if not os.path.exists(exe_path):
            print(f"[CAM-BRIDGE] Executable not found: {exe_path}", flush=True)
            return False
        try:
            creationflags = 0x08000000 # CREATE_NO_WINDOW
            _cam_bridge_proc = subprocess.Popen(
                [exe_path, str(CAM_BRIDGE_PORT)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=creationflags
            )
            for _ in range(25):
                time.sleep(0.1)
                try:
                    s = socket.create_connection(('127.0.0.1', CAM_BRIDGE_PORT), timeout=0.15)
                    s.close()
                    print(f"[CAM-BRIDGE] Native camera bridge online on 127.0.0.1:{CAM_BRIDGE_PORT}", flush=True)
                    return True
                except Exception:
                    pass
        except Exception as e:
            print(f"[CAM-BRIDGE] Launch failed: {e}", flush=True)
        return False

# --- Native Windows HID Caliper Bridge (Bypasses iCUE WS_EX_NOACTIVATE focus block) ---
_caliper_bridge_proc = None
_caliper_bridge_lock = threading.Lock()
CALIPER_BRIDGE_PORT = 8090

def ensure_caliper_bridge() -> bool:
    """Ensures bude_caliper_bridge.exe is listening on 127.0.0.1:8090."""
    global _caliper_bridge_proc
    try:
        s = socket.create_connection(('127.0.0.1', CALIPER_BRIDGE_PORT), timeout=0.15)
        s.close()
        return True
    except Exception:
        pass
    with _caliper_bridge_lock:
        try:
            s = socket.create_connection(('127.0.0.1', CALIPER_BRIDGE_PORT), timeout=0.15)
            s.close()
            return True
        except Exception:
            pass
        exe_path = os.path.join(CURRENT_DIR, 'bude_caliper_bridge.exe')
        if not os.path.exists(exe_path):
            print(f"[CALIPER-BRIDGE] Executable not found: {exe_path}", flush=True)
            return False
        try:
            creationflags = 0x08000000 # CREATE_NO_WINDOW
            _caliper_bridge_proc = subprocess.Popen(
                [exe_path, str(CALIPER_BRIDGE_PORT)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=creationflags
            )
            for _ in range(25):
                time.sleep(0.1)
                try:
                    s = socket.create_connection(('127.0.0.1', CALIPER_BRIDGE_PORT), timeout=0.15)
                    s.close()
                    print(f"[CALIPER-BRIDGE] Native caliper receiver online on 127.0.0.1:{CALIPER_BRIDGE_PORT}", flush=True)
                    return True
                except Exception:
                    pass
        except Exception as e:
            print(f"[CALIPER-BRIDGE] Launch failed: {e}", flush=True)
        return False

# --- Corsair Xeneon Edge Typing Mode (Temporary WS_EX_NOACTIVATE Toggle) ---
_edge_typing_lock = threading.Lock()
_edge_typing_active = False

def find_icue_edge_hwnd() -> int:
    """Finds the Corsair Xeneon Edge Widget View overlay window (720x2560 or 2560x720)."""
    try:
        hDesk = user32.OpenDesktopW('default', 0, False, 0x10000000)
        if not hDesk:
            return 0
        user32.SetThreadDesktop(hDesk)
        found = [0]
        WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        def cb(hwnd, lp):
            if user32.IsWindowVisible(hwnd):
                t = get_window_title(hwnd)
                if t == 'iCUE':
                    cls_buf = ctypes.create_unicode_buffer(256)
                    user32.GetClassNameW(hwnd, cls_buf, 256)
                    r = wintypes.RECT()
                    user32.GetWindowRect(hwnd, ctypes.byref(r))
                    w, h = r.right - r.left, r.bottom - r.top
                    if 'ToolSaveBits' in cls_buf.value or (w == 720 and h == 2560) or (w == 2560 and h == 720):
                        found[0] = hwnd
                        return False
            return True
        user32.EnumDesktopWindows(hDesk, WNDENUMPROC(cb), 0)
        user32.CloseDesktop(hDesk)
        return found[0]
    except Exception as e:
        print(f"[EDGE-TYPE] Error finding Xeneon Edge window: {e}", flush=True)
        return 0

def enable_edge_typing_mode() -> dict:
    """Temporarily clears WS_EX_NOACTIVATE on the Corsair Xeneon Edge widget window so your physical
    keyboard can type into Antigravity Remote / web inputs, and automatically re-applies WS_EX_NOACTIVATE
    as soon as you click back onto another app on your main monitor."""
    global _edge_typing_active
    GWL_EXSTYLE = -20
    WS_EX_NOACTIVATE = 0x08000000

    hwnd = find_icue_edge_hwnd()
    if not hwnd:
        return {'status': 'error', 'error': 'Corsair Xeneon Edge widget window not found'}

    try:
        hDesk = user32.OpenDesktopW('default', 0, False, 0x10000000)
        if hDesk:
            user32.SetThreadDesktop(hDesk)

        ex_style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
        if ex_style & WS_EX_NOACTIVATE:
            user32.SetWindowLongW(hwnd, GWL_EXSTYLE, ex_style & ~WS_EX_NOACTIVATE)

        # Bring Xeneon Edge to keyboard focus
        focus_window(hwnd)
        if hDesk:
            user32.CloseDesktop(hDesk)

        def _restore_when_unfocused(target_hwnd):
            global _edge_typing_active
            with _edge_typing_lock:
                if _edge_typing_active:
                    return
                _edge_typing_active = True
            try:
                # Wait up to 3s for Edge window to settle as foreground, then watch until user clicks away
                time.sleep(1.5)
                start_t = time.time()
                while time.time() - start_t < 300: # 5 min safety cap
                    hD = user32.OpenDesktopW('default', 0, False, 0x10000000)
                    if hD:
                        user32.SetThreadDesktop(hD)
                    fg = user32.GetForegroundWindow()
                    if hD:
                        user32.CloseDesktop(hD)
                    if fg != target_hwnd and fg != 0:
                        # User clicked back onto Fusion 360 or another desktop window -> restore NOACTIVATE!
                        hD2 = user32.OpenDesktopW('default', 0, False, 0x10000000)
                        if hD2:
                            user32.SetThreadDesktop(hD2)
                        cur_ex = user32.GetWindowLongW(target_hwnd, GWL_EXSTYLE)
                        user32.SetWindowLongW(target_hwnd, GWL_EXSTYLE, cur_ex | WS_EX_NOACTIVATE)
                        if hD2:
                            user32.CloseDesktop(hD2)
                        print(f"[EDGE-TYPE] Restored WS_EX_NOACTIVATE on Xeneon Edge (HWND {target_hwnd})", flush=True)
                        return
                    time.sleep(0.25)
                # Safety timeout fallback: always restore WS_EX_NOACTIVATE
                cur_ex = user32.GetWindowLongW(target_hwnd, GWL_EXSTYLE)
                user32.SetWindowLongW(target_hwnd, GWL_EXSTYLE, cur_ex | WS_EX_NOACTIVATE)
            except Exception as ex:
                print(f"[EDGE-TYPE] Watcher error: {ex}", flush=True)
            finally:
                with _edge_typing_lock:
                    _edge_typing_active = False

        threading.Thread(target=_restore_when_unfocused, args=(hwnd,), daemon=True).start()
        print(f"[EDGE-TYPE] Keyboard typing unlocked on Xeneon Edge (HWND {hwnd})", flush=True)
        return {'status': 'ok', 'hwnd': hwnd, 'message': 'Xeneon Edge keyboard input unlocked! Click any other window to restore No-Activate mode.'}
    except Exception as e:
        print(f"[EDGE-TYPE] Error unlocking typing mode: {e}", flush=True)
        return {'status': 'error', 'error': str(e)}


def simulate_paste():
    """Simulate Ctrl + V keypress to paste into the active foreground window."""
    VK_CONTROL = 0x11
    VK_V = 0x56
    KEYEVENTF_KEYUP = 0x0002

    time.sleep(0.1)
    user32.keybd_event(VK_CONTROL, 0, 0, 0)
    user32.keybd_event(VK_V, 0, 0, 0)
    time.sleep(0.05)
    user32.keybd_event(VK_V, 0, KEYEVENTF_KEYUP, 0)
    user32.keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0)


def dispatch_spotify_command(action: str) -> dict:
    """Dispatches media control to Spotify via Windows System Media Transport Controls (SMTC)."""
    ps_script = os.path.join(CURRENT_DIR, 'spotify_media.ps1')
    try:
        proc = subprocess.run(
            ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps_script, '-Action', action],
            capture_output=True,
            text=True,
            timeout=3.5
        )
        if proc.stdout.strip():
            data = json.loads(proc.stdout.strip())
            print(f"[SPOTIFY] Action '{action}' -> {data.get('title')} ({data.get('playback_status')})", flush=True)
            return data
    except Exception as e:
        print(f"[SPOTIFY] Error dispatching action '{action}': {e}", flush=True)
    return {'status': 'error', 'action': action}


def send_media_key(action: str) -> bool:
    """Dispatches native Windows virtual key events, WM_APPCOMMAND, and WScript.Shell across all Win32 layers."""
    KEYEVENTF_EXTENDEDKEY = 0x0001
    KEYEVENTF_KEYUP = 0x0002
    WM_APPCOMMAND = 0x0319

    VK_MAP = {
        "play_pause": 0xB3,
        "next": 0xB0,
        "prev": 0xB1,
        "stop": 0xB2,
        "mute": 0xAD,
        "vol_down": 0xAE,
        "vol_up": 0xAF,
    }

    APP_CMD_MAP = {
        "play_pause": 14,
        "next": 11,
        "prev": 12,
        "stop": 13,
        "mute": 8,
        "vol_down": 9,
        "vol_up": 10,
    }

    WSH_MAP = {
        "mute": 173,
        "vol_down": 174,
        "vol_up": 175,
        "next": 176,
        "prev": 177,
        "stop": 178,
        "play_pause": 179,
    }

    print(f"[MEDIA] Dispatching '{action}' across Win32 layers...", flush=True)

    # Layer 1: Win32 keybd_event with bScan=0 (EXTENDEDKEY)
    vk = VK_MAP.get(action)
    if vk:
        user32.keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY, 0)
        time.sleep(0.02)
        user32.keybd_event(vk, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, 0)

    # Layer 2: WM_APPCOMMAND to active foreground or desktop window
    app_cmd = APP_CMD_MAP.get(action)
    if app_cmd:
        hwnd = user32.GetForegroundWindow() or user32.GetDesktopWindow()
        user32.DefWindowProcW(hwnd, WM_APPCOMMAND, hwnd, app_cmd << 16)

    # Layer 3: WScript.Shell SendKeys via PowerShell
    wsh_char = WSH_MAP.get(action)
    if wsh_char:
        try:
            cmd = f"(New-Object -ComObject WScript.Shell).SendKeys([char]{wsh_char})"
            subprocess.run(['powershell', '-NoProfile', '-Command', cmd], timeout=1.5, capture_output=True)
        except Exception as e:
            print(f"[MEDIA] WSH fallback error: {e}", flush=True)

    print(f"[MEDIA] '{action}' successfully dispatched.", flush=True)
    return True


# --- Virtual Input & Mouse Subsystem (Trackpad & Keyboard) ---
MOUSEEVENTF_MOVE = 0x0001
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
MOUSEEVENTF_RIGHTDOWN = 0x0008
MOUSEEVENTF_RIGHTUP = 0x0010
MOUSEEVENTF_MIDDLEDOWN = 0x0020
MOUSEEVENTF_MIDDLEUP = 0x0040
MOUSEEVENTF_WHEEL = 0x0800

KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_UNICODE = 0x0004

VK_MAP = {
    'backspace': 0x08, 'bksp': 0x08,
    'tab': 0x09,
    'clear': 0x0C,
    'enter': 0x0D, 'return': 0x0D,
    'shift': 0x10,
    'ctrl': 0x11, 'control': 0x11,
    'alt': 0x12,
    'pause': 0x13,
    'capslock': 0x14,
    'esc': 0x1B, 'escape': 0x1B,
    'space': 0x20,
    'pageup': 0x21,
    'pagedown': 0x22,
    'end': 0x23,
    'home': 0x24,
    'left': 0x25, 'arrowleft': 0x25,
    'up': 0x26, 'arrowup': 0x26,
    'right': 0x27, 'arrowright': 0x27,
    'down': 0x28, 'arrowdown': 0x28,
    'select': 0x29,
    'printscreen': 0x2C, 'prtsc': 0x2C,
    'insert': 0x2D,
    'delete': 0x2E, 'del': 0x2E,
    'win': 0x5B, 'windows': 0x5B, 'lwin': 0x5B, 'rwin': 0x5C,
    'numpad0': 0x60, 'numpad1': 0x61, 'numpad2': 0x62, 'numpad3': 0x63,
    'numpad4': 0x64, 'numpad5': 0x65, 'numpad6': 0x66, 'numpad7': 0x67,
    'numpad8': 0x68, 'numpad9': 0x69,
    'multiply': 0x6A, 'add': 0x6B, 'separator': 0x6C, 'subtract': 0x6D, 'decimal': 0x6E, 'divide': 0x6F,
    'f1': 0x70, 'f2': 0x71, 'f3': 0x72, 'f4': 0x73, 'f5': 0x74, 'f6': 0x75,
    'f7': 0x76, 'f8': 0x77, 'f9': 0x78, 'f10': 0x79, 'f11': 0x7A, 'f12': 0x7B,
}

# --- Active External Window Tracking & Target Focus Engine ---
last_external_active_hwnd = 0
last_external_active_title = ""

def get_window_title(hwnd: int) -> str:
    """Gets the window text/title for a given HWND."""
    try:
        length = user32.GetWindowTextLengthW(hwnd)
        if length > 0:
            buff = ctypes.create_unicode_buffer(length + 1)
            user32.GetWindowTextW(hwnd, buff, length + 1)
            return buff.value
    except Exception:
        pass
    return ""

def get_fusion_window_hwnd() -> int:
    """Finds the main Autodesk Fusion 360 window on the desktop."""
    try:
        hDesk = user32.OpenDesktopW('default', 0, False, 0x10000000)
        if not hDesk:
            return 0
        user32.SetThreadDesktop(hDesk)
        found = [0]
        WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        def cb(hwnd, lp):
            if user32.IsWindowVisible(hwnd):
                t = get_window_title(hwnd)
                if 'Autodesk Fusion' in t and 'Loading' not in t:
                    found[0] = hwnd
                    return False
            return True
        user32.EnumDesktopWindows(hDesk, WNDENUMPROC(cb), 0)
        user32.CloseDesktop(hDesk)
        return found[0]
    except Exception as e:
        print(f"[FOCUS] Error finding Fusion window: {e}", flush=True)
        return 0

def focus_window(target_hwnd: int) -> bool:
    """Reliably brings any target window to the foreground, attaching thread input if needed."""
    try:
        if not target_hwnd or not user32.IsWindow(target_hwnd):
            return False
        hDesk = user32.OpenDesktopW('default', 0, False, 0x10000000)
        if hDesk:
            user32.SetThreadDesktop(hDesk)
            
        fg = user32.GetForegroundWindow()
        if fg == target_hwnd:
            return True
            
        fg_tid = user32.GetWindowThreadProcessId(fg, None)
        my_tid = kernel32.GetCurrentThreadId()
        
        if fg_tid != my_tid:
            user32.AttachThreadInput(my_tid, fg_tid, True)
            
        user32.ShowWindow(target_hwnd, 9) # SW_RESTORE
        user32.BringWindowToTop(target_hwnd)
        res = user32.SetForegroundWindow(target_hwnd)
        
        if fg_tid != my_tid:
            user32.AttachThreadInput(my_tid, fg_tid, False)
            
        time.sleep(0.03) # 30ms for Windows window manager to complete focus transfer
        return bool(res)
    except Exception as e:
        print(f"[FOCUS] Error focusing HWND {target_hwnd}: {e}", flush=True)
        return False

def ensure_target_focus(preferred_target: str = 'auto') -> bool:
    """Restores focus to Fusion 360 or previous active external window before sending input."""
    global last_external_active_hwnd
    try:
        hDesk = user32.OpenDesktopW('default', 0, False, 0x10000000)
        if hDesk:
            user32.SetThreadDesktop(hDesk)
            
        fg = user32.GetForegroundWindow()
        fg_title = get_window_title(fg)
        
        if preferred_target == 'fusion':
            fh = get_fusion_window_hwnd()
            if fh:
                return focus_window(fh)
        
        # If Bud-E itself is the foreground window (which happens upon touching the deck):
        if 'BUD-E' in fg_title or 'Cybernetic' in fg_title or '127.0.0.1:8080' in fg_title:
            if last_external_active_hwnd and user32.IsWindow(last_external_active_hwnd):
                return focus_window(last_external_active_hwnd)
            fh = get_fusion_window_hwnd()
            if fh:
                return focus_window(fh)
        return True
    except Exception as e:
        print(f"[FOCUS] ensure_target_focus error: {e}", flush=True)
        return False

def active_window_tracker_loop():
    """Background monitor continuously tracking the active window before the user touches Bud-E."""
    global last_external_active_hwnd, last_external_active_title
    while True:
        try:
            hDesk = user32.OpenDesktopW('default', 0, False, 0x10000000)
            if hDesk:
                user32.SetThreadDesktop(hDesk)
                fg = user32.GetForegroundWindow()
                if fg and user32.IsWindow(fg):
                    t = get_window_title(fg)
                    if t and 'BUD-E' not in t and 'Task Switching' not in t and 'Windows Input' not in t:
                        last_external_active_hwnd = fg
                        last_external_active_title = t
                user32.CloseDesktop(hDesk)
        except Exception:
            pass
        time.sleep(0.12)

def dispatch_mouse_input(action: str, params: dict) -> bool:
    """Dispatches relative mouse movement, clicks, and wheel scrolling."""
    try:
        if action == 'move':
            dx = int(round(float(params.get('dx', 0))))
            dy = int(round(float(params.get('dy', 0))))
            if dx != 0 or dy != 0:
                user32.mouse_event(MOUSEEVENTF_MOVE, dx, dy, 0, 0)
        elif action == 'click':
            btn = params.get('button', 'left').lower()
            btn_type = params.get('type', 'click').lower()
            if btn == 'left':
                if btn_type in ('down', 'click'): user32.mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
                if btn_type in ('up', 'click'): user32.mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)
            elif btn == 'right':
                if btn_type in ('down', 'click'): user32.mouse_event(MOUSEEVENTF_RIGHTDOWN, 0, 0, 0, 0)
                if btn_type in ('up', 'click'): user32.mouse_event(MOUSEEVENTF_RIGHTUP, 0, 0, 0, 0)
            elif btn == 'middle':
                if btn_type in ('down', 'click'): user32.mouse_event(MOUSEEVENTF_MIDDLEDOWN, 0, 0, 0, 0)
                if btn_type in ('up', 'click'): user32.mouse_event(MOUSEEVENTF_MIDDLEUP, 0, 0, 0, 0)
            elif btn == 'double':
                user32.mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
                user32.mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)
                time.sleep(0.04)
                user32.mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
                user32.mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)
        elif action == 'scroll':
            delta = int(round(float(params.get('delta', 0))))
            if delta != 0:
                user32.mouse_event(MOUSEEVENTF_WHEEL, 0, 0, delta, 0)
        return True
    except Exception as e:
        print(f"[INPUT-MOUSE] Error in {action}: {e}", flush=True)
        return False

FUSION_CAD_COMMANDS = {
    'extrude': ('Extrude', ord('E')),
    'sketch': ('SketchCreate', ord('S')),
    'dimension': ('SketchDimension', ord('D')),
    'fillet': ('FusionFilletEdgesCommand', ord('F')),
    'press_pull': ('FusionPressPullCommand', ord('Q')),
    'measure': ('MeasureCommand', ord('I')),
    'fit_view': ('FitCommand', None),
    'undo': ('UndoCommand', None),
    'redo': ('RedoCommand', None),
}

def dispatch_keyboard_input(action: str, params: dict) -> bool:
    """Dispatches virtual keystrokes, modifier combos, and text strings with automatic focus restoration."""
    try:
        target = params.get('target', 'auto')
        # Ensure the intended target window has focus before firing keys!
        ensure_target_focus(target)

        if action == 'tap':
            key = str(params.get('key', ''))
            modifiers = params.get('modifiers', [])
            
            # 1. Press modifiers
            for m in modifiers:
                vk = VK_MAP.get(str(m).lower())
                if vk: user32.keybd_event(vk, 0, 0, 0)
                
            # 2. Press and release main key
            vk = VK_MAP.get(key.lower())
            if vk:
                user32.keybd_event(vk, 0, 0, 0)
                time.sleep(0.015)
                user32.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0)
            elif len(key) == 1:
                code = ord(key)
                user32.keybd_event(0, code, KEYEVENTF_UNICODE, 0)
                time.sleep(0.015)
                user32.keybd_event(0, code, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, 0)
                
            # 3. Release modifiers (in reverse order)
            for m in reversed(modifiers):
                vk = VK_MAP.get(str(m).lower())
                if vk: user32.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0)

        elif action == 'key_down':
            key = str(params.get('key', '')).lower()
            vk = VK_MAP.get(key)
            if vk: user32.keybd_event(vk, 0, 0, 0)

        elif action == 'key_up':
            key = str(params.get('key', '')).lower()
            vk = VK_MAP.get(key)
            if vk: user32.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0)

        elif action == 'text':
            text = str(params.get('text', ''))
            for ch in text:
                if ch == '\n':
                    user32.keybd_event(0x0D, 0, 0, 0)
                    time.sleep(0.01)
                    user32.keybd_event(0x0D, 0, KEYEVENTF_KEYUP, 0)
                elif ch == '\t':
                    user32.keybd_event(0x09, 0, 0, 0)
                    time.sleep(0.01)
                    user32.keybd_event(0x09, 0, KEYEVENTF_KEYUP, 0)
                else:
                    code = ord(ch)
                    user32.keybd_event(0, code, KEYEVENTF_UNICODE, 0)
                    time.sleep(0.005)
                    user32.keybd_event(0, code, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, 0)
                time.sleep(0.005)
        return True
    except Exception as e:
        print(f"[INPUT-KEY] Error in {action}: {e}", flush=True)
        return False


def dispatch_macro_key(macro: str, target: str = 'auto') -> bool:
    """Dispatches macros via direct Fusion 360 socket API or Windows keystrokes with focus restoration."""
    VK_LWIN = 0x5B
    VK_CONTROL = 0x11
    VK_SHIFT = 0x10
    VK_TAB = 0x09
    VK_LEFT = 0x25
    VK_RIGHT = 0x27
    KEYEVENTF_KEYUP = 0x0002

    try:
        # 1. Native Autodesk Fusion 360 CAD Commands
        if macro in FUSION_CAD_COMMANDS:
            cmd_name, fallback_key = FUSION_CAD_COMMANDS[macro]
            # Bring Fusion 360 to the foreground
            fh = get_fusion_window_hwnd()
            if fh:
                focus_window(fh)
            
            # Execute natively in Fusion 360 via socket
            code = f"""
cmd = ui.commandDefinitions.itemById('{cmd_name}')
if cmd:
    cmd.execute()
    output = 'Executed {cmd_name}'
else:
    output = 'Command not found'
"""
            res = fusion_client.execute_code(code)
            if res.get('status') == 'ok' and 'Executed' in str(res.get('output_var')):
                print(f"[MACRO-FUSION] Direct socket API executed: {cmd_name}", flush=True)
                return True
            else:
                print(f"[MACRO-FUSION] Socket fallback to keyboard: {res}", flush=True)
                if fallback_key:
                    user32.keybd_event(fallback_key, 0, 0, 0)
                    time.sleep(0.02)
                    user32.keybd_event(fallback_key, 0, KEYEVENTF_KEYUP, 0)
                    return True
                elif macro == 'undo':
                    user32.keybd_event(VK_CONTROL, 0, 0, 0)
                    user32.keybd_event(ord('Z'), 0, 0, 0)
                    time.sleep(0.02)
                    user32.keybd_event(ord('Z'), 0, KEYEVENTF_KEYUP, 0)
                    user32.keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0)
                    return True
                elif macro == 'redo':
                    user32.keybd_event(VK_CONTROL, 0, 0, 0)
                    user32.keybd_event(ord('Y'), 0, 0, 0)
                    time.sleep(0.02)
                    user32.keybd_event(ord('Y'), 0, KEYEVENTF_KEYUP, 0)
                    user32.keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0)
                    return True

        # 2. Windows OS Controls
        elif macro == 'snip':
            user32.keybd_event(VK_LWIN, 0, 0, 0)
            user32.keybd_event(VK_SHIFT, 0, 0, 0)
            user32.keybd_event(ord('S'), 0, 0, 0)
            time.sleep(0.05)
            user32.keybd_event(ord('S'), 0, KEYEVENTF_KEYUP, 0)
            user32.keybd_event(VK_SHIFT, 0, KEYEVENTF_KEYUP, 0)
            user32.keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, 0)
            return True
        elif macro == 'task_view':
            user32.keybd_event(VK_LWIN, 0, 0, 0)
            user32.keybd_event(VK_TAB, 0, 0, 0)
            time.sleep(0.05)
            user32.keybd_event(VK_TAB, 0, KEYEVENTF_KEYUP, 0)
            user32.keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, 0)
            return True
        elif macro == 'show_desktop':
            user32.keybd_event(VK_LWIN, 0, 0, 0)
            user32.keybd_event(ord('D'), 0, 0, 0)
            time.sleep(0.05)
            user32.keybd_event(ord('D'), 0, KEYEVENTF_KEYUP, 0)
            user32.keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, 0)
            return True
        elif macro == 'desktop_left':
            user32.keybd_event(VK_CONTROL, 0, 0, 0)
            user32.keybd_event(VK_LWIN, 0, 0, 0)
            user32.keybd_event(VK_LEFT, 0, 0, 0)
            time.sleep(0.05)
            user32.keybd_event(VK_LEFT, 0, KEYEVENTF_KEYUP, 0)
            user32.keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, 0)
            user32.keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0)
            return True
        elif macro == 'desktop_right':
            user32.keybd_event(VK_CONTROL, 0, 0, 0)
            user32.keybd_event(VK_LWIN, 0, 0, 0)
            user32.keybd_event(VK_RIGHT, 0, 0, 0)
            time.sleep(0.05)
            user32.keybd_event(VK_RIGHT, 0, KEYEVENTF_KEYUP, 0)
            user32.keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, 0)
            user32.keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0)
            return True
        else:
            # Restore focus to external window before sending generic macro
            ensure_target_focus(target)
            cmd = f"(New-Object -ComObject WScript.Shell).SendKeys('{macro}')"
            subprocess.run(['powershell', '-NoProfile', '-Command', cmd], timeout=1.5, capture_output=True)
            return True
    except Exception as e:
        print(f"[MACRO] Error dispatching '{macro}': {e}", flush=True)
        return False


def clipboard_monitor_loop():
    """Background thread polling clipboard for history."""
    global last_clipboard_text
    while True:
        try:
            current = get_native_clipboard()
            if current and current.strip() and current != last_clipboard_text:
                last_clipboard_text = current
                with clipboard_lock:
                    clean = current.strip()
                    if clean in clipboard_history:
                        clipboard_history.remove(clean)
                    clipboard_history.insert(0, clean)
                    if len(clipboard_history) > 30:
                        clipboard_history.pop()
        except Exception:
            pass
        time.sleep(0.5)


class BudEHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=FRONTEND_DIR, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('X-Frame-Options', 'ALLOWALL')
        self.send_header('Content-Security-Policy', "frame-ancestors *")
        super().end_headers()

    def _send_json(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.end_headers()
        self.wfile.write(json.dumps(data).encode('utf-8'))

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == '/api/status':
            fusion_ping = fusion_client.ping()
            is_live = fusion_ping.get('status') == 'ok'
            local_ip = get_primary_local_ip()
            self._send_json({
                'status': 'ok',
                'name': 'Bud-E Cybernetic Assistant',
                'mode': current_mode,
                'fusion_connected': is_live,
                'fusion_info': fusion_ping if is_live else {'message': 'Standby (Launch BudEFusionBridge in Fusion 360)'},
                'network': {
                    'hostname': socket.gethostname(),
                    'local_ip': local_ip,
                    'port': 8080,
                    'lan_url': f"http://{local_ip}:8080",
                    'local_url': "http://127.0.0.1:8080",
                    'fusion_host': fusion_client.host,
                    'fusion_port': fusion_client.port
                },
                'timestamp': time.time()
            })

        elif path == '/api/fusion/parameters':
            res = fusion_client.get_parameters()
            if res.get('status') == 'ok':
                self._send_json({
                    'status': 'ok',
                    'is_live': True,
                    'parameters': res.get('parameters', [])
                })
            else:
                self._send_json({
                    'status': 'ok',
                    'is_live': False,
                    'notice': 'Fusion 360 in Standby (Showing Local Parameters)',
                    'parameters': demo_parameters
                })

        elif path == '/api/config':
            from agent import load_config
            cfg = load_config()
            # Mask API key for security
            masked_key = (cfg.get("gemini_api_key", "")[:6] + "..." + cfg.get("gemini_api_key", "")[-4:]) if len(cfg.get("gemini_api_key", "")) > 10 else ""
            self._send_json({
                'status': 'ok',
                'has_key': bool(cfg.get("gemini_api_key")),
                'masked_key': masked_key,
                'model': cfg.get("model", "gemini-2.5-flash"),
                'location': cfg.get("location", "West Hills, CA"),
                'fusion_host': fusion_client.host,
                'fusion_port': fusion_client.port
            })

        elif path == '/api/clipboard':
            with clipboard_lock:
                items = list(clipboard_history)
            self._send_json({'status': 'ok', 'history': items})

        elif path == '/api/fusion/viewport/image':
            res = fusion_client.capture_viewport()
            img_path = res.get('image_path', '')
            if img_path and os.path.exists(img_path):
                with open(img_path, 'rb') as f:
                    data = f.read()
                self.send_response(200)
                self.send_header('Content-Type', 'image/png')
                self.send_header('Content-Length', str(len(data)))
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(data)
            else:
                self._send_json({'status': 'error', 'error': 'No image captured'}, status=404)

        elif path == '/api/antigravity/transcript':
            transcript_path = get_latest_transcript_path()
            turns = []
            current_agent = None

            def finalize_agent():
                nonlocal current_agent
                if current_agent:
                    if current_agent.get("text") or current_agent.get("tools") or current_agent.get("thought"):
                        turns.append(current_agent)
                    current_agent = None

            if transcript_path and os.path.exists(transcript_path):
                try:
                    with open(transcript_path, 'r', encoding='utf-8') as f:
                        for line in f:
                            if not line.strip(): continue
                            try:
                                item = json.loads(line)
                            except:
                                continue

                            t_type = item.get("type")
                            if t_type == "USER_INPUT":
                                finalize_agent()
                                raw_text = item.get("content", "")
                                cleaned = re.sub(r'<USER_REQUEST>\s*', '', raw_text)
                                cleaned = re.sub(r'</USER_REQUEST>.*', '', cleaned, flags=re.DOTALL).strip()
                                if "<CONTEXT_SUMMARY>" in cleaned:
                                    m = re.findall(r'\d+\.\s+(.*?)(?=\n\d+\.|\n#|\Z)', cleaned, re.DOTALL)
                                    cleaned = m[-1].strip() if m else "Session Initialized / Resumed"

                                turns.append({
                                    "role": "user",
                                    "text": cleaned,
                                    "time": item.get("created_at", "")
                                })
                            elif t_type == "PLANNER_RESPONSE":
                                if not current_agent:
                                    current_agent = {
                                        "role": "bude",
                                        "thought": "",
                                        "tools": [],
                                        "text": "",
                                        "time": item.get("created_at", "")
                                    }
                                th = item.get("thinking", "")
                                if th:
                                    current_agent["thought"] = th
                                for tc in item.get("tool_calls", []):
                                    name = tc.get("name")
                                    if name and name not in current_agent["tools"]:
                                        current_agent["tools"].append(name)
                                cnt = item.get("content", "")
                                if cnt:
                                    current_agent["text"] = cnt
                    finalize_agent()
                except Exception as e:
                    print(f"[TRANSCRIPT] Error parsing: {e}", flush=True)

            self._send_json({'status': 'ok', 'messages': turns[-20:]})

        elif path == '/api/media/info':
            info = dispatch_spotify_command('info')
            self._send_json(info)

        elif path == '/api/vision/latest':
            latest_path = os.path.join(PROJECT_ROOT, 'scratch', 'captures', 'desk_vision_latest.png')
            if os.path.exists(latest_path):
                with open(latest_path, 'rb') as f:
                    data = f.read()
                self.send_response(200)
                self.send_header('Content-Type', 'image/png')
                self.send_header('Content-Length', str(len(data)))
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(data)
            else:
                self._send_json({'status': 'error', 'error': 'No vision capture available'}, status=404)

        elif path == '/api/setup-instructions':
            setup_path = os.path.join(PROJECT_ROOT, 'ANTIGRAVITY_SETUP.md')
            if os.path.exists(setup_path):
                try:
                    with open(setup_path, 'r', encoding='utf-8') as f:
                        content = f.read()
                    self._send_json({'status': 'ok', 'instructions': content})
                except Exception as e:
                    self._send_json({'status': 'error', 'error': str(e)}, status=500)
            else:
                self._send_json({'status': 'error', 'error': 'ANTIGRAVITY_SETUP.md not found'}, status=404)

        elif path.startswith('/api/vision/multiview'):
            multiview_dir = os.path.join(PROJECT_ROOT, 'scratch', 'captures', 'multiview')
            os.makedirs(multiview_dir, exist_ok=True)
            parts = path.strip('/').split('/')
            if len(parts) == 4:
                face = parts[3]
                face_img = os.path.join(multiview_dir, f"{face}_latest.png")
                if os.path.exists(face_img):
                    with open(face_img, 'rb') as f:
                        data = f.read()
                    self.send_response(200)
                    self.send_header('Content-Type', 'image/png')
                    self.send_header('Content-Length', str(len(data)))
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.end_headers()
                    self.wfile.write(data)
                    return
                else:
                    self._send_json({'status': 'error', 'error': f'View {face} not captured'}, status=404)
                    return
            session_file = os.path.join(multiview_dir, 'session.json')
            if os.path.exists(session_file):
                try:
                    with open(session_file, 'r', encoding='utf-8') as f:
                        session_data = json.load(f)
                    self._send_json({'status': 'ok', 'session': session_data})
                except Exception as e:
                    self._send_json({'status': 'error', 'error': str(e)}, status=500)
            else:
                self._send_json({'status': 'ok', 'session': {'views': {}}})

        elif path == '/api/vision/analyze':
            latest_path = os.path.join(PROJECT_ROOT, 'scratch', 'captures', 'desk_vision_latest.png')
            try:
                from services.backend.vision_processor import analyze_orthophoto
                res = analyze_orthophoto(latest_path, scale_ppi=100.0)
                self._send_json(res)
            except Exception as e:
                self._send_json({'status': 'error', 'error': str(e)}, status=500)

        elif path == '/api/hud/context':
            self._send_json(get_hud_context())

        elif path == '/api/blueprint/state':
            self._send_json({'status': 'ok', 'blueprint': load_blueprint_session()})

        elif path == '/api/blueprint/markup':
            bp = load_blueprint_session()
            self._send_json({'status': 'ok', 'markup': bp.get('markup')})

        elif path == '/api/notepad/latest.png':
            try:
                sync_icue_notepad_if_newer(SCRATCH_DIR, force=False)
            except Exception:
                pass
            notepad_file = os.path.join(SCRATCH_DIR, 'notepad_latest.png')
            if os.path.exists(notepad_file):
                with open(notepad_file, 'rb') as f:
                    data = f.read()
                self.send_response(200)
                self.send_header('Content-Type', 'image/png')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            else:
                self._send_json({'status': 'error', 'error': 'No notepad image synced yet'}, status=404)

        elif path in ('/api/notepad/sync_icue', '/api/webhook/notepad'):
            try:
                meta = sync_icue_notepad_if_newer(SCRATCH_DIR, force=True)
                update_hud_state_file()
                if meta:
                    print(f"[ICUE-NOTEPAD] Pulled latest iCUE doodle ({meta.get('size_bytes', 0)} bytes)", flush=True)
                    self._send_json({'status': 'ok', 'notepad': meta})
                else:
                    self._send_json({'status': 'error', 'error': 'No Corsair iCUE Doodle Pad drawing found'}, status=404)
            except Exception as e:
                self._send_json({'status': 'error', 'error': str(e)}, status=500)

        # --- Stream Deck Silent Background GET Webhooks ---
        elif path == '/api/webhook/bambu':
            print("[WEBHOOK] Stream Deck triggered BAMBU 3MF/STL export", flush=True)
            bp = load_blueprint_session()
            params = bp.get('parameters') or {}
            if params:
                def _val(keys, default):
                    for k in keys:
                        if k in params:
                            v = params[k]
                            return float(v.get('override', v.get('value', default)) if isinstance(v, dict) else v)
                    return default
                L = _val(['case_length', 'length', 'diameter'], 96.0)
                W = _val(['case_width', 'width', 'diameter'], 52.0)
                T = _val(['case_thickness', 'thickness', 'height', 'depth'], 10.0)
                R = min(_val(['corner_radius', 'fillet', 'radius'], 4.0), min(L, W) * 0.45)
                outer_poly = [
                    [-L/2.0 + R, -W/2.0], [L/2.0 - R, -W/2.0],
                    [L/2.0, -W/2.0 + R], [L/2.0, W/2.0 - R],
                    [L/2.0 - R, W/2.0], [-L/2.0 + R, W/2.0],
                    [-L/2.0, W/2.0 - R], [-L/2.0, -W/2.0 + R]
                ]
                from services.backend.stl_generator import create_extruded_binary_stl
                captures_dir = os.path.join(PROJECT_ROOT, 'scratch', 'captures')
                os.makedirs(captures_dir, exist_ok=True)
                stl_path = os.path.join(captures_dir, f'bude_part_{int(time.time())}.stl')
                ok = create_extruded_binary_stl(outer_poly, [], T, stl_path)
                bambu_exe = r'C:\Program Files\Bambu Studio\bambu-studio.exe'
                if ok and os.path.exists(bambu_exe):
                    subprocess.Popen([bambu_exe, stl_path])
                elif ok:
                    try: os.startfile(stl_path)
                    except Exception: pass
                self._send_json({'status': 'ok' if ok else 'error', 'file': stl_path, 'source': 'blueprint'})
            else:
                temp_dir = os.environ.get('TEMP', 'C:\\Temp')
                out_file = os.path.join(temp_dir, f'bude_part_{int(time.time())}.3mf')
                res = fusion_client.export_3mf(out_file)
                self._send_json({'status': 'ok', 'file': out_file, 'fusion_result': res, 'source': 'fusion'})

        elif path == '/api/webhook/xtool':
            print("[WEBHOOK] Stream Deck triggered XTOOL P2S SVG export", flush=True)
            bp = load_blueprint_session()
            params = bp.get('parameters') or {}
            def _val(keys, default):
                for k in keys:
                    if k in params:
                        v = params[k]
                        return float(v.get('override', v.get('value', default)) if isinstance(v, dict) else v)
                return default
            L = _val(['case_length', 'length', 'diameter'], 96.0)
            W = _val(['case_width', 'width', 'diameter'], 52.0)
            R = min(_val(['corner_radius', 'fillet', 'radius'], 4.0), min(L, W) * 0.45)
            outer_poly = [
                [-L/2.0 + R, -W/2.0], [L/2.0 - R, -W/2.0],
                [L/2.0, -W/2.0 + R], [L/2.0, W/2.0 - R],
                [L/2.0 - R, W/2.0], [-L/2.0 + R, W/2.0],
                [-L/2.0, W/2.0 - R], [-L/2.0, -W/2.0 + R]
            ]
            from services.backend.stl_generator import generate_laser_svg
            captures_dir = os.path.join(PROJECT_ROOT, 'scratch', 'captures')
            os.makedirs(captures_dir, exist_ok=True)
            svg_path = os.path.join(captures_dir, f'bude_laser_{int(time.time())}.svg')
            ok = generate_laser_svg(outer_poly, [], svg_path)
            if ok:
                try: os.startfile(svg_path)
                except Exception: pass
            self._send_json({'status': 'ok' if ok else 'error', 'file': svg_path})

        elif path == '/api/webhook/snap_3d':
            print("[WEBHOOK] Stream Deck triggered SNAP 3D VIEW", flush=True)
            res = fusion_client.capture_viewport()
            self._send_json({'status': 'ok', 'result': res})

        elif path == '/api/webhook/sync_cad':
            print("[WEBHOOK] Stream Deck triggered SYNC CAD", flush=True)
            res = fusion_client.get_parameters()
            update_hud_state_file()
            self._send_json({'status': 'ok', 'fusion': res})

        elif path == '/api/webhook/dock':
            print("[WEBHOOK] Stream Deck triggered SNAP DOCK", flush=True)
            script_path = os.path.join(os.path.dirname(__file__), '..', '..', 'scripts', 'dock_dual_windows.ps1')
            script_path = os.path.abspath(script_path)
            subprocess.Popen(['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script_path])
            self._send_json({'status': 'ok', 'script': script_path})

        elif path == '/api/webhook/edge_type':
            print("[WEBHOOK] Triggered Xeneon Edge Keyboard Typing Mode", flush=True)
            res = enable_edge_typing_mode()
            self._send_json(res)

        # --- Native Backend Camera Bridge Routes (Bypasses iCUE iframe getUserMedia block) ---
        elif path == '/api/camera/devices':
            if not ensure_cam_bridge():
                self._send_json({'status': 'error', 'devices': [], 'error': 'Camera bridge unavailable'}, status=503)
                return
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{CAM_BRIDGE_PORT}/devices', timeout=3) as resp:
                    raw = resp.read()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except Exception as e:
                self._send_json({'status': 'error', 'devices': [], 'error': str(e)}, status=500)

        elif path == '/api/camera/frame':
            if not ensure_cam_bridge():
                self._send_json({'status': 'error', 'error': 'Camera bridge unavailable'}, status=503)
                return
            qs = urllib.parse.parse_qs(parsed.query)
            idx = qs.get('idx', ['0'])[0]
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{CAM_BRIDGE_PORT}/frame?idx={idx}', timeout=4) as resp:
                    jpg = resp.read()
                    cam_w = resp.headers.get('X-Cam-Width', '')
                    cam_h = resp.headers.get('X-Cam-Height', '')
                    cam_name = resp.headers.get('X-Cam-Name', 'Camera')
                self.send_response(200)
                self.send_header('Content-Type', 'image/jpeg')
                self.send_header('Content-Length', str(len(jpg)))
                if cam_w: self.send_header('X-Cam-Width', cam_w)
                if cam_h: self.send_header('X-Cam-Height', cam_h)
                if cam_name: self.send_header('X-Cam-Name', cam_name)
                self.end_headers()
                self.wfile.write(jpg)
            except Exception as e:
                self._send_json({'status': 'error', 'error': str(e)}, status=503)

        elif path == '/api/camera/stop':
            try:
                urllib.request.urlopen(f'http://127.0.0.1:{CAM_BRIDGE_PORT}/stop', timeout=1).read()
            except Exception:
                pass
            self._send_json({'status': 'ok'})

        # --- Native Backend Caliper Receiver Routes (Bypasses iCUE WS_EX_NOACTIVATE) ---
        elif path == '/api/caliper/status':
            if not ensure_caliper_bridge():
                self._send_json({'status': 'error', 'armed': False, 'error': 'Caliper bridge unavailable'}, status=503)
                return
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{CALIPER_BRIDGE_PORT}/status', timeout=2) as resp:
                    raw = resp.read()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except Exception as e:
                self._send_json({'status': 'error', 'armed': False, 'error': str(e)}, status=503)

        elif path == '/api/caliper/arm':
            if not ensure_caliper_bridge():
                self._send_json({'status': 'error', 'armed': False, 'error': 'Caliper bridge unavailable'}, status=503)
                return
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{CALIPER_BRIDGE_PORT}/arm', timeout=2) as resp:
                    raw = resp.read()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except Exception as e:
                self._send_json({'status': 'error', 'armed': False, 'error': str(e)}, status=503)

        elif path == '/api/caliper/disarm':
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{CALIPER_BRIDGE_PORT}/disarm', timeout=1.5) as resp:
                    raw = resp.read()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except Exception:
                self._send_json({'status': 'ok', 'armed': False})

        elif path == '/api/caliper/poll':
            if not ensure_caliper_bridge():
                self._send_json({'status': 'error', 'armed': False, 'readings': []}, status=503)
                return
            qs = urllib.parse.parse_qs(parsed.query)
            since = qs.get('since', ['0'])[0]
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{CALIPER_BRIDGE_PORT}/poll?since={since}', timeout=2) as resp:
                    raw = resp.read()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except Exception as e:
                self._send_json({'status': 'error', 'armed': False, 'readings': [], 'error': str(e)}, status=503)

        else:
            # Fall back to serving static frontend files
            super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        content_length = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(content_length).decode('utf-8') if content_length > 0 else '{}'
        try:
            req_data = json.loads(body)
        except:
            req_data = {}

        if path == '/api/fusion/parameters':
            name = req_data.get('name')
            expr = req_data.get('expression')
            unit = req_data.get('unit', 'mm')

            # Try live Fusion update first
            res = fusion_client.set_parameter(name, expr, unit)
            if res.get('status') == 'ok':
                self._send_json({'status': 'ok', 'is_live': True, 'result': res})
            else:
                # Update demo fallback
                for p in demo_parameters:
                    if p['name'] == name:
                        p['expression'] = f"{expr} {unit}"
                        try:
                            p['value'] = float(expr) / 10.0
                        except:
                            pass
                        break
                else:
                    demo_parameters.append({
                        'name': name,
                        'expression': f"{expr} {unit}",
                        'value': 1.0,
                        'unit': unit,
                        'comment': 'Custom added'
                    })
                self._send_json({'status': 'ok', 'is_live': False, 'updated': name, 'expression': expr})

        elif path == '/api/status/mode':
            global current_mode
            new_mode = req_data.get('mode')
            if new_mode in ['active_listen', 'push_to_talk', 'mute_all']:
                current_mode = new_mode
            self._send_json({'status': 'ok', 'mode': current_mode})

        elif path in ('/api/clipboard', '/api/clipboard/copy'):
            text = req_data.get('text', '')
            if text:
                ok = set_native_clipboard(text)
                self._send_json({'status': 'ok' if ok else 'error', 'copied_len': len(text)})
            else:
                self._send_json({'status': 'error', 'error': 'No text provided'})

        elif path == '/api/edge/focus-typing':
            res = enable_edge_typing_mode()
            self._send_json(res)

        elif path == '/api/clipboard/paste':
            text = req_data.get('text', '')
            auto_paste = req_data.get('simulate_paste', True)
            if text:
                ok = set_native_clipboard(text)
                if ok and auto_paste:
                    threading.Thread(target=simulate_paste, daemon=True).start()
                self._send_json({'status': 'ok' if ok else 'error', 'pasted': text})
            else:
                self._send_json({'status': 'error', 'error': 'No text provided'})

        elif path == '/api/fabrication/bambu':
            temp_dir = os.environ.get('TEMP', 'C:\\Temp')
            out_file = os.path.join(temp_dir, f'bude_part_{int(time.time())}.3mf')
            res = fusion_client.export_3mf(out_file)
            self._send_json({
                'status': 'ok',
                'target': 'Bambu Lab 3D Printer',
                'file': out_file,
                'fusion_result': res
            })

        elif path == '/api/fabrication/bambu-direct':
            outer_poly = req_data.get('outer_polygon', [])
            cutouts = req_data.get('cutout_polygons', [])
            thickness = float(req_data.get('thickness', 8.8))
            
            if not outer_poly:
                params = req_data.get('parameters', {})
                L = float(params.get('case_length', {}).get('value', 96.0))
                W = float(params.get('case_width', {}).get('value', 52.0))
                R = float(params.get('corner_radius', {}).get('value', 8.0))
                outer_poly = [
                    [-L/2.0 + R, -W/2.0], [L/2.0 - R, -W/2.0],
                    [L/2.0, -W/2.0 + R], [L/2.0, W/2.0 - R],
                    [L/2.0 - R, W/2.0], [-L/2.0 + R, W/2.0],
                    [-L/2.0, W/2.0 - R], [-L/2.0, -W/2.0 + R]
                ]

            from services.backend.stl_generator import create_extruded_binary_stl
            captures_dir = os.path.join(PROJECT_ROOT, 'scratch', 'captures')
            stl_path = os.path.join(captures_dir, f'bude_part_{int(time.time())}.stl')
            ok = create_extruded_binary_stl(outer_poly, cutouts, thickness, stl_path)
            
            launched = False
            bambu_exe = r'C:\Program Files\Bambu Studio\bambu-studio.exe'
            if os.path.exists(bambu_exe) and ok:
                try:
                    subprocess.Popen([bambu_exe, stl_path])
                    launched = True
                except Exception as e:
                    print(f"[FAB] Failed to launch Bambu Studio: {e}", flush=True)
            elif ok:
                try:
                    os.startfile(stl_path)
                    launched = True
                except:
                    pass

            self._send_json({
                'status': 'ok' if ok else 'error',
                'file': stl_path,
                'launched': launched,
                'target': 'Bambu Studio'
            })

        elif path == '/api/fabrication/xtool-direct':
            outer_poly = req_data.get('outer_polygon', [])
            cutouts = req_data.get('cutout_polygons', [])
            svg_content = req_data.get('svg', '')
            captures_dir = os.path.join(PROJECT_ROOT, 'scratch', 'captures')
            svg_path = os.path.join(captures_dir, f'bude_laser_{int(time.time())}.svg')
            
            if svg_content:
                with open(svg_path, 'w', encoding='utf-8') as f:
                    f.write(svg_content)
                ok = True
            else:
                from services.backend.stl_generator import generate_laser_svg
                ok = generate_laser_svg(outer_poly, cutouts, svg_path)
            
            launched = False
            if ok:
                try:
                    os.startfile(svg_path)
                    launched = True
                except:
                    pass
                    
            self._send_json({
                'status': 'ok' if ok else 'error',
                'file': svg_path,
                'launched': launched,
                'target': 'xTool Laser Cutter'
            })

        elif path == '/api/fabrication/xtool':
            kerf = req_data.get('kerf', 0.12)
            self._send_json({
                'status': 'ok',
                'target': 'xTool P2S Laser Cutter',
                'kerf_compensation': f'{kerf} mm',
                'layers': {
                    'cut': '#FF0000 (Red vector)',
                    'score': '#0000FF (Blue vector)',
                    'engrave': '#000000 (Black raster)'
                }
            })

        elif path == '/api/fusion/viewport':
            res = fusion_client.capture_viewport()
            self._send_json({'status': 'ok', 'result': res})

        elif path == '/api/fusion/camera':
            preset = req_data.get('preset', 'IsoTopRight')
            code = f"""
view = app.activeViewport
cam = view.camera
cam.isSmoothTransition = False
if '{preset}' == 'IsoTopRight':
    cam.viewOrientation = adsk.core.ViewOrientations.IsoTopRightViewOrientation
elif '{preset}' == 'Top':
    cam.viewOrientation = adsk.core.ViewOrientations.TopViewOrientation
elif '{preset}' == 'Front':
    cam.viewOrientation = adsk.core.ViewOrientations.FrontViewOrientation
cam.isFitView = True
view.camera = cam
view.fit()
output = 'Camera reoriented to {preset}'
"""
            res = fusion_client.execute_code(code)
            self._send_json({'status': 'ok', 'result': res})

        elif path == '/api/config':
            from agent import load_config, save_config
            cfg = load_config()
            new_key = req_data.get('gemini_api_key')
            new_model = req_data.get('model')
            new_loc = req_data.get('location')
            new_fhost = req_data.get('fusion_host')
            new_fport = req_data.get('fusion_port')

            if new_key is not None and new_key != "":
                cfg['gemini_api_key'] = new_key.strip()
            if new_model:
                cfg['model'] = new_model
            if new_loc:
                cfg['location'] = new_loc
            if new_fhost:
                cfg['fusion_host'] = new_fhost.strip()
                fusion_client.host = new_fhost.strip()
            if new_fport:
                try:
                    p = int(new_fport)
                    cfg['fusion_port'] = p
                    fusion_client.port = p
                except:
                    pass

            save_config(cfg)
            agent_instance.reload_config()
            self._send_json({
                'status': 'ok',
                'saved': True,
                'has_key': bool(cfg.get('gemini_api_key')),
                'fusion_host': fusion_client.host,
                'fusion_port': fusion_client.port
            })

        elif path == '/api/deck/dock':
            ratio = req_data.get('ratio', 0.67) if req_data else 0.67
            native_snap = bool(req_data.get('native_snap', False)) if req_data else False
            script_path = os.path.join(os.path.dirname(__file__), '..', '..', 'scripts', 'dock_dual_windows.ps1')
            script_path = os.path.abspath(script_path)
            cmd = ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script_path, "-Ratio", str(ratio)]
            if native_snap:
                cmd.append("-NativeSnap")
            print(f"[DECK] Executing dual deck dock script: {' '.join(cmd)}")
            try:
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=15)
                print(f"[DECK] Dock output: {proc.stdout}")
                if proc.stderr:
                    print(f"[DECK] Dock stderr: {proc.stderr}")
                self._send_json({'status': 'ok', 'output': proc.stdout})
            except Exception as e:
                print(f"[DECK] Dock error: {e}")
                self._send_json({'status': 'error', 'error': str(e)})

        elif path == '/api/antigravity/launch-remote':
            url = 'https://antigravity.google.com'
            print(f"[ANTIGRAVITY] Launch remote URL requested: {url}")
            try:
                os.startfile(url)
                self._send_json({'status': 'ok', 'launched': True, 'url': url})
            except Exception as e:
                print(f"[ANTIGRAVITY] Error launching remote: {e}")
                self._send_json({'status': 'error', 'error': str(e)})

        elif path == '/api/system/input':
            input_type = req_data.get('type', 'mouse')
            action = req_data.get('action', '')
            params = req_data.get('params', {})
            
            if input_type == 'mouse':
                res = dispatch_mouse_input(action, params)
            elif input_type == 'keyboard':
                res = dispatch_keyboard_input(action, params)
            else:
                res = False
            self._send_json({'status': 'ok' if res else 'error', 'result': res})

        elif path == '/api/system/macro':
            macro = req_data.get('macro', '')
            target = req_data.get('target', 'auto')
            print(f"[MACRO] Dispatching macro action: {macro} (Target: {target})", flush=True)
            res = dispatch_macro_key(macro, target=target)
            self._send_json({'status': 'ok', 'macro': macro, 'result': res})

        elif path == '/api/vision/capture':
            img_b64 = req_data.get('image', '')
            scale_ppi = req_data.get('scale_ppi', 100)
            captures_dir = os.path.join(PROJECT_ROOT, 'scratch', 'captures')
            os.makedirs(captures_dir, exist_ok=True)
            timestamp = int(time.time())
            filepath = os.path.join(captures_dir, f"desk_vision_{timestamp}.png")
            latest_path = os.path.join(captures_dir, "desk_vision_latest.png")
            if ',' in img_b64:
                img_b64 = img_b64.split(',', 1)[1]
            try:
                import base64
                img_data = base64.b64decode(img_b64)
                with open(filepath, 'wb') as f:
                    f.write(img_data)
                with open(latest_path, 'wb') as f:
                    f.write(img_data)
                print(f"[VISION] Saved rectified desk orthophoto: {filepath} ({len(img_data)} bytes)", flush=True)
                self._send_json({
                    'status': 'ok',
                    'saved': True,
                    'file': filepath,
                    'latest': latest_path,
                    'scale_ppi': scale_ppi
                })
            except Exception as e:
                print(f"[VISION] Error saving capture: {e}", flush=True)
                self._send_json({'status': 'error', 'error': str(e)}, status=500)

        elif path == '/api/vision/identify':
            image_data = req_data.get('image', '')
            det_l = float(req_data.get('detected_length', 100))
            det_w = float(req_data.get('detected_width', 55))
            has_notch = bool(req_data.get('has_notch', True))

            from agent import load_config
            cfg = load_config()
            gemini_key = cfg.get("gemini_api_key", "").strip()

            result = None
            if gemini_key and image_data:
                try:
                    clean_b64 = image_data.split(',')[-1] if ',' in image_data else image_data
                    ai_url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key={gemini_key}"
                    ai_payload = {
                        "contents": [{
                            "parts": [
                                {
                                    "text": (
                                        "Examine this overhead desk photograph of an object on calibration paper. "
                                        "Read text and markings on the object. "
                                        "Identify: 1) Manufacturer (e.g. SanDisk, Samsung, Apple, Raspberry Pi, Arduino). "
                                        "2) Exact Model name and variant. "
                                        "3) Official nominal CAD dimensions in mm (length_mm, width_mm, thickness_mm, corner_radius_mm). "
                                        "Return pure JSON only with no markdown fences:\n"
                                        "{\"identified\": true, \"manufacturer\": \"SanDisk\", \"model\": \"Extreme Portable SSD\", "
                                        "\"nominal_dimensions\": {\"length_mm\": 100.54, \"width_mm\": 52.42, \"thickness_mm\": 8.95, \"corner_radius_mm\": 9.5}, "
                                        "\"notes\": \"Official manufacturer nominal CAD specifications\"}"
                                    )
                                },
                                {
                                    "inline_data": {
                                        "mime_type": "image/jpeg",
                                        "data": clean_b64
                                    }
                                }
                            ]
                        }]
                    }
                    req = urllib.request.Request(ai_url, data=json.dumps(ai_payload).encode('utf-8'), headers={'Content-Type': 'application/json'})
                    with urllib.request.urlopen(req, timeout=12) as resp:
                        res_json = json.loads(resp.read().decode('utf-8'))
                        text_resp = res_json.get('candidates', [{}])[0].get('content', {}).get('parts', [{}])[0].get('text', '')
                        cleaned = text_resp.strip()
                        if cleaned.startswith('```json'):
                            cleaned = cleaned[7:]
                        if cleaned.endswith('```'):
                            cleaned = cleaned[:-3]
                        result = json.loads(cleaned.strip())
                except Exception as e:
                    print(f"[VISION AI] Gemini vision error: {e}", flush=True)

            # Fallback if AI identification did not resolve a model
            if not result or not result.get('identified'):
                result = {
                    "identified": False,
                    "manufacturer": "Workshop",
                    "model": f"Desk Item ({round(det_l, 1)} × {round(det_w, 1)} mm)",
                    "nominal_dimensions": {
                        "length_mm": round(det_l, 1),
                        "width_mm": round(det_w, 1),
                        "thickness_mm": 20.0,
                        "corner_radius_mm": 0.0
                    },
                    "features": [],
                    "notes": "Optical measurements from paper calibration grid."
                }

            self._send_json({'status': 'ok', 'spec': result})

        elif path == '/api/hud/state':
            with hud_lock:
                if 'module' in req_data:
                    active_hud_state["active_module"] = req_data['module']
                if 'widget' in req_data:
                    active_hud_state["active_widget"] = req_data['widget']
                active_hud_state["updated_at"] = int(time.time())
            update_hud_state_file()
            self._send_json({'status': 'ok', 'hud': active_hud_state})

        elif path == '/api/blueprint/state':
            bp = load_blueprint_session()
            bp["version"] = bp.get("version", 0) + 1
            if "parameters" in req_data:
                bp["parameters"] = req_data["parameters"]
            if "features" in req_data:
                bp["features"] = req_data["features"]
            if "assembly" in req_data:
                bp["assembly"] = req_data["assembly"]
            if "complexCutout" in req_data:
                bp["complexCutout"] = req_data["complexCutout"]
            if "notes" in req_data:
                bp["notes"] = req_data["notes"]
            save_blueprint_session(bp)
            self._send_json({'status': 'ok', 'blueprint': bp})

        elif path == '/api/blueprint/markup':
            bp = load_blueprint_session()
            bp["markup"] = req_data.get("markup")
            bp["version"] = bp.get("version", 0) + 1
            save_blueprint_session(bp)
            self._send_json({'status': 'ok', 'markup': bp["markup"]})

        elif path == '/api/blueprint/clear':
            empty_bp = {
                "version": 1,
                "parameters": None,
                "features": [],
                "assembly": [],
                "markup": None,
                "updated_at": int(time.time())
            }
            save_blueprint_session(empty_bp)
            self._send_json({'status': 'ok', 'blueprint': empty_bp})

        elif path == '/api/notepad/sync':
            try:
                img_b64 = req_data.get('image')
                txt = req_data.get('text')
                src = req_data.get('source', 'icue_doodle_pad')
                meta = save_direct_notepad_sync(SCRATCH_DIR, image_b64=img_b64, text=txt, source=src)
                update_hud_state_file()
                print(f"[NOTEPAD] Synced from {src} ({meta.get('size_bytes', 0)} bytes) -> scratch/notepad_latest.png", flush=True)
                self._send_json({'status': 'ok', 'notepad': meta})
            except Exception as e:
                self._send_json({'status': 'error', 'error': str(e)}, status=400)

        elif path == '/api/notepad/sync_icue':
            try:
                meta = sync_icue_notepad_if_newer(SCRATCH_DIR, force=True)
                update_hud_state_file()
                if meta:
                    self._send_json({'status': 'ok', 'notepad': meta})
                else:
                    self._send_json({'status': 'error', 'error': 'No Corsair iCUE Doodle Pad drawing found'}, status=404)
            except Exception as e:
                self._send_json({'status': 'error', 'error': str(e)}, status=500)

        elif path == '/api/notepad/clear':
            try:
                for fn in ('notepad_latest.png', 'notepad_latest.txt', 'notepad_meta.json'):
                    fp = os.path.join(SCRATCH_DIR, fn)
                    if os.path.exists(fp):
                        os.remove(fp)
                update_hud_state_file()
                self._send_json({'status': 'ok', 'cleared': True})
            except Exception as e:
                self._send_json({'status': 'error', 'error': str(e)}, status=500)

        elif path == '/api/vision/multiview':
            multiview_dir = os.path.join(PROJECT_ROOT, 'scratch', 'captures', 'multiview')
            os.makedirs(multiview_dir, exist_ok=True)
            views = req_data.get('views', {})
            session_file = os.path.join(multiview_dir, 'session.json')
            import base64
            saved_views = {}
            for face in ('top', 'front', 'back', 'left', 'right', 'bottom'):
                view_info = views.get(face)
                face_file = os.path.join(multiview_dir, f"{face}_latest.png")
                if not view_info:
                    if os.path.exists(face_file) and req_data.get('sync_deletes', False):
                        try: os.remove(face_file)
                        except Exception: pass
                    continue
                img_b64 = view_info.get('image', '')
                if ',' in img_b64:
                    img_b64 = img_b64.split(',', 1)[1]
                if img_b64:
                    try:
                        img_bytes = base64.b64decode(img_b64)
                        with open(face_file, 'wb') as f:
                            f.write(img_bytes)
                        # Also if face is top, save as desk_vision_latest.png for backward compat
                        if face == 'top':
                            compat_path = os.path.join(PROJECT_ROOT, 'scratch', 'captures', 'desk_vision_latest.png')
                            with open(compat_path, 'wb') as f:
                                f.write(img_bytes)
                        saved_views[face] = {
                            'file': face_file,
                            'timestamp': view_info.get('timestamp', int(time.time()))
                        }
                    except Exception as e:
                        print(f"[VISION] Error saving face {face}: {e}", flush=True)

            session_meta = {
                'updated_at': int(time.time()),
                'views': saved_views
            }
            try:
                with open(session_file, 'w', encoding='utf-8') as f:
                    json.dump(session_meta, f, indent=2)
            except Exception as e:
                pass
            update_hud_state_file()
            print(f"[VISION] Multi-view session updated: {list(saved_views.keys())}", flush=True)
            self._send_json({'status': 'ok', 'saved_views': list(saved_views.keys()), 'session': session_meta})

        elif path == '/api/cad/compile-parametric':
            schema = req_data.get('schema', {})
            try:
                from services.fusion_bridge.parametric_builder import compile_and_send_to_fusion
                res = compile_and_send_to_fusion(schema, host=fusion_client.host, port=fusion_client.port)
                self._send_json(res)
            except Exception as e:
                self._send_json({'status': 'error', 'error': str(e)}, status=500)

        elif path == '/api/media/control':
            action = req_data.get('action', '')
            res = dispatch_spotify_command(action)
            # Also dispatch key event for volume controls
            if action in ['vol_up', 'vol_down', 'mute']:
                send_media_key(action)
            self._send_json(res)

        elif path == '/api/agent/command':
            cmd_text = req_data.get('command', '')
            image_b64 = req_data.get('image', '')
            res = agent_instance.process_command(cmd_text, image_b64)
            self._send_json(res)

        elif path == '/api/caliper/arm':
            if not ensure_caliper_bridge():
                self._send_json({'status': 'error', 'armed': False, 'error': 'Caliper bridge unavailable'}, status=503)
                return
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{CALIPER_BRIDGE_PORT}/arm', timeout=2) as resp:
                    raw = resp.read()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except Exception as e:
                self._send_json({'status': 'error', 'armed': False, 'error': str(e)}, status=503)

        elif path == '/api/caliper/disarm':
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{CALIPER_BRIDGE_PORT}/disarm', timeout=1.5) as resp:
                    raw = resp.read()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)
            except Exception:
                self._send_json({'status': 'ok', 'armed': False})

        else:
            self._send_json({'status': 'error', 'error': f'Endpoint not found: {path}'}, status=404)


def run_server():
    os.makedirs(FRONTEND_DIR, exist_ok=True)

    # Start clipboard listener thread
    t = threading.Thread(target=clipboard_monitor_loop, daemon=True)
    t.start()

    # Start active window tracker thread
    t_win = threading.Thread(target=active_window_tracker_loop, daemon=True)
    t_win.start()

    # Start Corsair iCUE Doodle Pad watcher thread
    t_icue_pad = threading.Thread(target=icue_notepad_watcher_loop, daemon=True)
    t_icue_pad.start()

    server = ThreadingHTTPServer(('0.0.0.0', 8080), BudEHandler)
    local_ip = get_primary_local_ip()

    # Start HTTPS Server on port 8443 if SSL certificates exist (for iCUE secure widget embed)
    certs_dir = os.path.join(CURRENT_DIR, 'certs')
    crt_path = os.path.join(certs_dir, 'server.crt')
    key_path = os.path.join(certs_dir, 'server.key')
    https_active = False
    if os.path.exists(crt_path) and os.path.exists(key_path):
        try:
            https_server = ThreadingHTTPServer(('0.0.0.0', 8443), BudEHandler)
            ssl_ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            ssl_ctx.load_cert_chain(crt_path, key_path)
            https_server.socket = ssl_ctx.wrap_socket(https_server.socket, server_side=True)
            t_https = threading.Thread(target=https_server.serve_forever, daemon=True)
            t_https.start()
            https_active = True
        except Exception as e:
            print(f"[HTTPS] Failed to initialize HTTPS on 8443: {e}", flush=True)

    print("==================================================================")
    print("  BUD-E CYBERNETIC WORKSHOP ASSISTANT - BACKEND SERVER [v1.5.0]")
    print(f"  HTTP Local Deck:  http://127.0.0.1:8080")
    print(f"  HTTP LAN Network: http://{local_ip}:8080")
    if https_active:
        print(f"  HTTPS iCUE Deck:  https://127.0.0.1:8443")
        print(f"  HTTPS iCUE Host:  https://localhost:8443")
    print(f"  Fusion Bridge:    {fusion_client.host}:{fusion_client.port}")
    print("  Clipboard:        Active Native Hook (ctypes)")
    print("==================================================================")
    server.serve_forever()


if __name__ == '__main__':
    run_server()
