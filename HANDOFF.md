# BUD-E // PROJECT HANDOFF & AGENT ONBOARDING GUIDE

> **Project:** Bud-E Cybernetic Workshop HUD & Parametric CAD Co-Pilot (v2.2.0)  
> **Repository:** `I:\Shared drives\The Shop Class\Social Medium\SM Personal Projects\bud-e`  
> **HUD URL:** `http://127.0.0.1:8080` (iCUE iFrame Widget) / `http://192.168.86.53:8080` (LAN)  
> **Date Updated:** December 1, 2026  
> **Target Display ("the HUD"):** Corsair Xeneon Edge 14.5" Touchscreen (`720 × 2560` Portrait in 3D-printed stand, running in **Corsair iCUE Widget View**)  
> **Antigravity Host:** Runs directly on the **main desktop monitor** (not as a remote widget on the HUD)

---

## 1. Executive Summary & Current Hybrid Architecture

Bud-E runs as a **full-screen portrait iCUE iFrame widget** on **the HUD** (Corsair Xeneon Edge, `720 × 2560`), styled like a 150%-scaled mobile workshop app with large top-reach touch buttons and compact bottom navigation toolbars.

### Division of Responsibilities (Bud-E + Corsair iCUE + Elgato Stream Deck)
- **Bud-E App (Full-Screen Portrait iCUE iFrame Page):**
  - `BUILD // BLUEPRINT` — Parametric drafting canvas, 3D orthographic preview, caliper parameter table, and single-row `BAMBU` / `XTOOL` / `FUSION` dispatch bar.
  - `BUILD // DESK CAM` — Streamlined overhead camera backed by native Windows DirectShow (`bude_cam_bridge.exe` → `/api/camera/frame`, zero browser permission prompts in iCUE!) with **PTZ**, raw **Capture Photo** & **Upload Photo**, **Annotations**, **6-View Slot Assignment**, and 1-tap **Send to Antigravity**.
  - `BUILD // CAD` — Live Autodesk Fusion 360 parameter sliders (`127.0.0.1:49152`) & Bambu/xTool fabrication dispatch.
  - `BUILD // CALC` — Phone-style workshop calculator with length (`in↔mm`, `in↔cm`) & weight (`g↔oz`, `g↔lb`, `kg↔lb`) conversions, fractions, and tap drill chips.
  - `SYSTEM // ASSISTANT`, `SETTINGS`, `CONFIGURE` — Handoff instructions copy (via native Win32 clipboard endpoint), Fusion bridge/LAN/voice settings (no Gemini API key needed), and layout editor.
- **Native Corsair iCUE & Elgato Stream Deck Pages on the HUD:**
  - **Elgato Stream Deck Widget (`Bud-E Workshop Deck`, 4×8 portrait grid):** All CAD hotkeys, Windows OS shortcuts, and silent background Bud-E GET webhooks (`/api/webhook/bambu`, `/api/webhook/xtool`, `/api/webhook/snap_3d`, `/api/webhook/sync_cad`) — zero focus stealing and zero cursor jumping.
  - **iCUE Doodle Pad (Notepad):** Replaces the removed in-app notepad; backend automatically syncs sketches to `scratch/notepad_latest.png` and `scratch/hud_state.json`.
  - **iCUE Media & Sensor Widgets:** Spotify playback, volume, and PC telemetry.
- **Main Desktop Monitor:**
  - **Antigravity AI Agent**, **Autodesk Fusion 360**, **Bambu Studio**, and **xTool Studio**.

---

## 2. Approved Vision-to-CAD Workflow (Calibration-Free)

```mermaid
flowchart TD
    User([User at Workshop Bench]) -->|1. Captures or Uploads Photo + Optional Annotations & View Slot| HUD[Bud-E HUD: DESK CAM]
    HUD -->|2. Tap 'SEND TO ANTIGRAVITY'| Server[Bud-E Backend :8080]
    Server -->|3. Saves multiview/*.png & Updates hud_state.json| Disk[(scratch/hud_state.json)]
    User -->|4. Prompts Antigravity on Main Screen with Scale Note e.g. 1-in grid or Letter paper| Antigravity[Antigravity AI Agent]
    Antigravity -->|5. Reads hud_state.json & Multi-View Photos| Disk
    Antigravity -->|6. Pushes Parametric Blueprint & Multi-Body Assembly| Server
    Server -->|7. Live 1.5s Polling Sync| HUD
    HUD -->|8. Tap Bambu / xTool on HUD or Stream Deck| Fab[Bambu Studio / xTool]
```

---

## 3. Directory Layout & Critical Files

```
bud-e/
├── ANTIGRAVITY_SETUP.md          <-- Master Antigravity instructions (served live to HUD Copy Instructions button)
├── HANDOFF.md                    <-- This agent onboarding guide
├── Launch_BudE_Deck.bat          <-- v2.0.0 launcher: checks & starts Server, Antigravity, iCUE, Stream Deck
├── assets/
│   ├── streamdeck_icons/         <-- 26 custom 144x144 Bud-E cyberpunk Stream Deck button icons
│   └── icue/                     <-- 720x2560 portrait Bud-E drafting-grid wallpaper
├── frontend/
│   ├── index.html                <-- Portrait HUD markup (v2.1.0, Notepad/Macros/Media/Status removed)
│   ├── app.js                    <-- UI engine, streamlined Desk Cam, native clipboard copy, blueprint sync
│   └── style.css                 <-- Sci-fi HUD theme + v2.1.0 150% Portrait Mobile-App Overhaul
├── services/
│   └── backend/
│       ├── server.py             <-- HTTP (:8080) & HTTPS (:8443) API, Stream Deck GET webhooks, Win32 clipboard, HUD sync
│       ├── stl_generator.py      <-- Direct binary STL & kerf-compensated SVG generator
│       └── vision_processor.py   <-- OpenCV utility
└── scratch/
    ├── hud_state.json            <-- Consolidated live HUD state (Zero-Copy sink for Antigravity)
    ├── blueprint_session.json    <-- Active parametric CAD session & markup
    ├── notepad_latest.png        <-- Synced iCUE Doodle Pad sketch
    └── captures/
        ├── desk_vision_latest.png
        └── multiview/
            └── <face>_latest.png <-- Assigned view photos (top, front, back, left, right, bottom)
```

---

## 4. Operational Protocols for the Agent

### Rule 1: Zero-Copy Context Inspection
Whenever the user references **the HUD** (*"Check the HUD"*, *"Look at my Desk Cam photos"*, *"Check my notepad"*), read live state directly:
- **File:** `I:\Shared drives\The Shop Class\Social Medium\SM Personal Projects\bud-e\scratch\hud_state.json`
- **API:** `http://127.0.0.1:8080/api/hud/context`

Key fields:
- `hud.active_module` / `hud.active_widget`
- `camera.views` (map of assigned view faces → absolute PNG paths) & `camera.latest_image`
- `notepad.notes_image` (synced iCUE Doodle Pad PNG)
- `blueprint.parameters`, `blueprint.features`, `blueprint.assembly`, `blueprint.markup`

### Rule 2: Pushing Blueprint Updates to the HUD
`POST` to `http://127.0.0.1:8080/api/blueprint/state` (HUD polls every 1.5s and updates live):
```powershell
& 'C:\Program Files\Autodesk\webdeploy\production\39e8a3d5e919c70b05ef3ebfe9c6bfc8d9ee001e\Python\python.exe' -c "
import urllib.request, json
payload = {
    'parameters': {
        'length': {'value': 75.0, 'override': 75.0, 'unit': 'mm', 'comment': 'Body length'},
        'width': {'value': 68.0, 'override': 68.0, 'unit': 'mm', 'comment': 'Body width'},
        'thickness': {'value': 28.0, 'override': 28.0, 'unit': 'mm', 'comment': 'Body depth'}
    },
    'notes': 'Baseline Geometry'
}
req = urllib.request.Request('http://127.0.0.1:8080/api/blueprint/state', data=json.dumps(payload).encode('utf-8'), headers={'Content-Type': 'application/json'})
urllib.request.urlopen(req)
"
```

### Rule 3: Handling Multi-Part Assemblies
1. Keep the measured/scanned item as `{ "name": "base_object", "role": "reference", "color": "#00F0FF" }`.
2. Define the printable accessory/case/stand as `{ "name": "accessory", "role": "printable", "color": "#FFB300", "parameters": { ... } }` with clearance offsets (e.g. `+0.4 mm`).

---

## 5. Environment, Launcher & Syntax Checks

- **One-Click Workshop Launcher:** Double-click `Launch_BudE_Deck.bat` (Desktop or repo) — checks and starts only missing components (Bud-E Backend, Antigravity, Corsair iCUE, Elgato Stream Deck).
- **Manual Backend Start:**
  ```powershell
  & 'C:\Program Files\Autodesk\webdeploy\production\39e8a3d5e919c70b05ef3ebfe9c6bfc8d9ee001e\Python\python.exe' 'I:\Shared drives\The Shop Class\Social Medium\SM Personal Projects\bud-e\services\backend\server.py'
  ```
- **Syntax Checks:**
  - Python: `& 'C:\Program Files\Autodesk\webdeploy\production\39e8a3d5e919c70b05ef3ebfe9c6bfc8d9ee001e\Python\python.exe' -m py_compile services/backend/server.py`
  - JavaScript: `node -c frontend/app.js`
