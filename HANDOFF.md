# BUD-E // PROJECT HANDOFF & AGENT ONBOARDING GUIDE

> **Project:** Bud-E Cybernetic Workshop Deck & Parametric CAD Co-Pilot  
> **Repository:** `I:\Shared drives\The Shop Class\Social Medium\SM Personal Projects\bud-e`  
> **Touch Deck URL:** `http://127.0.0.1:8080` (Localhost) / `http://192.168.86.53:8080` (LAN)  
> **Date Generated:** November 28, 2026  
> **Target Display:** Corsair Xeneon Flex 45" Ultra-Wide (2560 × 720 px, Cyberpunk Terminal UI)

---

## 1. Executive Summary & Purpose

Bud-E is an ultra-wide cybernetic touch deck running in a workshop environment. It acts as an interactive bridge connecting:
- **Overhead Desk Camera:** NexiGo HD overhead camera overlooking a calibration sheet (Letter 8.5" × 11" or 1" grid).
- **Autodesk Fusion 360:** Live parametric CAD modeler via local socket bridge (`127.0.0.1:49152`).
- **Bambu Studio:** 1-click fabrication export generating `.stl` / `.3mf` models directly into Bambu slicer.
- **xTool Laser Cutter:** Vector path generation (`.svg`) with kerf compensation.
- **Antigravity AI Agent:** Conversational engineering partner with zero-copy live HUD synchronization.

---

## 2. Recent Major Architectural Pivot

### From Fragile Client-Side Tracing to AI Blueprint Co-Pilot
Earlier iterations attempted to rely purely on browser-side canvas edge detection and thresholding to turn webcam photos into CAD sketches. This proved fragile to real-world workshop lighting, shadows, and angle distortions.

**The Approved Workflow:**
```
[User in Workshop]
       │
       ▼ (1. Drops Photo / Captures Desk Cam)
[Antigravity AI Agent] ──(2. Identifies Item & Specs)──► [Bud-E Backend :8080]
                                                                  │
                                                      (3. Live Polling Sync)
                                                                  ▼
[Bambu Studio Slicer] ◄──(8. Clicks Direct to Bambu)─── [Bud-E Touch Deck Screen]
       ▲                                                          │
       │                                              (4. Annotates on Blueprint)
       │                                                          ▼
[Antigravity AI Agent] ◄──(5. Reads scratch/hud_state.json)───────┘
       │
       └──(6. Updates Geometry & Multi-Body Assembly)──► [Bud-E Backend :8080]
```

### Complete Eradication of Hardcoded / Default / Test Data
In this session, all lingering hardcoded demo values and mock parameters were audited and purged:
1. **Empty Blueprint Grid State:** `blueprintState.parameters` defaults to `null`. When empty, the HUD displays a clean technical drafting grid instead of defaulting to a 96 × 52 mm enclosure.
2. **Dynamic Dimension Resolver:** The SVG drafting and 3D preview engines no longer require or assume `case_length` / `case_width` / `case_thickness`. They dynamically resolve any parameter names (`length`, `diameter`, `width`, `height`, `depth`, `thickness`) for any item (e.g. tape measure, cylinder, bracket, enclosure).
3. **Cutout & Lanyard Hole Logic:** The HUD no longer draws a fake lanyard hole unless an actual hole parameter or cutout feature exists.
4. **Purged Backend Mock Data:** `demo_parameters` (fake box parameters) and the hardcoded SanDisk catalog matcher in `services/backend/server.py` were removed. Optical desk captures without recognized brands report clean measured dimensions without hallucinating SSD specs.

---

## 3. Directory Layout & Critical Files

```
bud-e/
├── ANTIGRAVITY_SETUP.md          <-- Master Antigravity system instructions & Co-Pilot protocol (Section 6)
├── HANDOFF.md                    <-- This onboarding guide
├── frontend/
│   ├── index.html                <-- Touch deck markup, #blueprint-markup-canvas, stage tabs
│   ├── app.js                    <-- UI engine, live blueprint polling, 3D orthographic renderer
│   └── style.css                 <-- Sci-fi HUD theme, 2560x720 layout, markup layer styling
├── services/
│   └── backend/
│       ├── server.py             <-- HTTP REST API (:8080), HUD state manager, Fusion bridge
│       ├── stl_generator.py      <-- Direct binary STL & SVG generator for Bambu/xTool
│       └── vision_processor.py   <-- OpenCV feature vectorizer
└── scratch/
    ├── hud_state.json            <-- Real-time consolidated HUD state (Zero-Copy sink for Antigravity)
    ├── blueprint_session.json    <-- Active parametric CAD session and markup strokes
    └── captures/
        └── multiview/
            └── top_latest.png    <-- Latest rectified desk camera orthophoto
```

---

## 4. Operational Protocols for the New Agent

### Rule 1: Zero-Copy Context Inspection
Whenever the user refers to the deck (*"Check the HUD"*, *"Look at my tape measurer"*, *"What's on the screen?"*), do **not** ask them to copy/paste JSON or parameters.
Read the live state directly:
- **File:** `I:\Shared drives\The Shop Class\Social Medium\SM Personal Projects\bud-e\scratch\hud_state.json`
- **Or API:** `http://127.0.0.1:8080/api/hud/context`

The JSON structure contains:
```json
{
  "hud": { "active_module": "BUILD", "active_widget": "blueprint" },
  "blueprint": {
    "parameters": { ... },
    "features": [ ... ],
    "markup": { "strokes": [ ... ], "callouts": [ ... ] }
  },
  "camera": { "top_view_image": "path/to/top_latest.png" }
}
```

### Rule 2: Pushing Blueprint Updates to the HUD
To update the blueprint live in the user's touch deck, execute a `POST` to `http://127.0.0.1:8080/api/blueprint/state` using Fusion's Python environment:
```powershell
& 'C:\Program Files\Autodesk\webdeploy\production\39e8a3d5e919c70b05ef3ebfe9c6bfc8d9ee001e\Python\python.exe' -c "
import urllib.request, json
payload = {
    'parameters': {
        'length': {'value': 75.0, 'override': 75.0, 'unit': 'mm', 'comment': 'Body length'},
        'width': {'value': 68.0, 'override': 68.0, 'unit': 'mm', 'comment': 'Body width'},
        'thickness': {'value': 28.0, 'override': 28.0, 'unit': 'mm', 'comment': 'Tape case depth'}
    },
    'notes': 'Tape Measure Baseline Geometry'
}
req = urllib.request.Request('http://127.0.0.1:8080/api/blueprint/state', data=json.dumps(payload).encode('utf-8'), headers={'Content-Type': 'application/json'})
urllib.request.urlopen(req)
"
```
The HUD polls `/api/blueprint/state` every 1.5s and updates instantly with zero page reloads.

### Rule 3: Handling Multi-Part Assemblies (e.g. Travel Case)
When the user asks to design a case, bracket, or holder:
1. Retain the scanned item as a reference body:
   `{ "name": "base_object", "role": "reference", "color": "#00F0FF" }`
2. Define the new accessory with tolerance clearances (e.g., +0.4 mm fit offset):
   `{ "name": "travel_case", "role": "printable", "color": "#FFB300", "parameters": { ... } }`
3. When the user hits **`DIRECT TO BAMBU`**, the system extrudes and slices the `printable` body.

---

## 5. Environment & Service Execution

- **Backend Daemon Task:**
  Running via `run_command` with `IsDaemon: true`:
  ```powershell
  & 'C:\Program Files\Autodesk\webdeploy\production\39e8a3d5e919c70b05ef3ebfe9c6bfc8d9ee001e\Python\python.exe' 'I:\Shared drives\The Shop Class\Social Medium\SM Personal Projects\bud-e\services\backend\server.py'
  ```
- **Syntax Checks:**
  - Python: `& 'C:\Program Files\Autodesk\webdeploy\production\39e8a3d5e919c70b05ef3ebfe9c6bfc8d9ee001e\Python\python.exe' -m py_compile services/backend/server.py`
  - JavaScript: `node -c frontend/app.js`

---

## 6. Recommended Next Steps for the New Agent

1. **Verify Live State:** Check `scratch/hud_state.json` to see what object or widget the user currently has open.
2. **Test Clean Empty State:** Open `http://127.0.0.1:8080`, navigate to `BUILD // BLUEPRINT`, and confirm the clean technical drafting sheet is visible.
3. **Support Diverse Geometries:** If the user presents their tape measurer, process the actual measurements or photo, push the new parameters to `/api/blueprint/state`, and collaborate on designing accessories or 3D printable enclosures.
