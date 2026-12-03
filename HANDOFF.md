# BUD-E // LIVING MULTI-DEVICE HANDOFF & SETUP GUIDE

> **Project:** Bud-E Cybernetic Workshop HUD & Parametric CAD Co-Pilot (v2.2.0)  
> **Unified Local Path (Desktop & Laptop):** `C:\Projects\bud-e`  
> **GitHub Remote (Source of Truth):** `https://github.com/socialmediumben/bud-e.git` (`main`)  
> **Private Non-Git Assets (Google Drive):** `G:\My Drive\Antigravity\Assets\bud-e\` (localhost SSL certs, heavy media)  
> **HUD URL:** `http://127.0.0.1:8080` (iCUE iFrame Widget) / `https://127.0.0.1:8443` (optional HTTPS)  
> **Target Display ("the HUD"):** Corsair Xeneon Edge 14.5" Touchscreen (`720 × 2560` Portrait in **Corsair iCUE Widget View**)  
> **Last Updated:** 2026-12-03 (Desktop)

---

## How to Sync Work Between Desktop & Laptop

This file (`C:\Projects\bud-e\HANDOFF.md`) is the **living handoff document** for Bud-E, synced automatically across both machines via GitHub:

- **Starting a session on either PC:**
  1. Run `git pull` in `C:\Projects\bud-e`.
  2. Read this `HANDOFF.md` (especially **Section 8: Living Session Log & Next Steps**).
  3. Launch with `Launch_BudE_Deck.bat`.
- **Ending a session before switching PCs:**
  1. Update **Section 8** below with what changed, any UI/iCUE/Stream Deck tweaks, and exact next steps.
  2. If you edited Stream Deck buttons, re-export `Bud-E Workshop Deck` into `assets/streamdeck_profile/Bud-E_Workshop_Deck.streamDeckProfile`.
  3. Commit and `git push origin main`.

---

## 1. Executive Summary & Hybrid Architecture

Bud-E runs as a **full-screen portrait iCUE iFrame widget** on **the HUD** (Corsair Xeneon Edge, `720 × 2560`), styled like a 150%-scaled mobile workshop app with large top-reach touch buttons and compact bottom navigation toolbars. Because the Xeneon Edge connects via cable, **once both Desktop and Laptop have the matching iCUE 5 + Stream Deck setup below, unplugging the HUD from one PC and plugging it into the other is plug-and-play.**

### Division of Responsibilities (Bud-E + Corsair iCUE + Elgato Stream Deck)
- **Bud-E App (Page 1 — Full-Screen Portrait iCUE iFrame):**
  - `BUILD // BLUEPRINT` — Parametric drafting canvas, 3D orthographic preview, caliper parameter table, and single-row `BAMBU` / `XTOOL` / `FUSION` dispatch bar.
  - `BUILD // DESK CAM` — Overhead camera backed by native Windows DirectShow (`bude_cam_bridge.exe` → `/api/camera/frame`, zero browser permission prompts in iCUE) with **PTZ**, **Capture Photo** & **Upload Photo**, **Annotations**, **6-View Slot Assignment**, and 1-tap **Send to Antigravity**.
  - `BUILD // CAD` — Live Autodesk Fusion 360 parameter sliders (`127.0.0.1:49152`) & Bambu/xTool fabrication dispatch.
  - `BUILD // CALC` — Phone-style workshop calculator with length (`in↔mm`, `in↔cm`) & weight (`g↔oz`, `g↔lb`, `kg↔lb`) conversions, fractions, and tap drill chips.
  - `SYSTEM // ASSISTANT`, `SETTINGS`, `CONFIGURE` — Handoff instructions copy (via native Win32 clipboard endpoint), Fusion bridge/LAN/voice settings, and layout editor.
- **Native Corsair iCUE & Elgato Stream Deck Pages on the HUD (Pages 2–4):**
  - **Page 2 — Input Deck:** iCUE `TouchPad` + `Keyboard` widgets.
  - **Page 3 — iCUE Doodle Pad:** Replaces the removed in-app notepad; `services/backend/icue_notepad.py` automatically extracts sketches from iCUE's LevelDB storage into `scratch/notepad_latest.png` and `scratch/hud_state.json`.
  - **Page 4 — Media + Elgato Stream Deck (`Bud-E Workshop Deck`, 4×8 portrait grid):** Top media controller + 26 custom cyberpunk buttons for CAD hotkeys, Windows OS shortcuts, and silent background Bud-E GET webhooks (`/api/webhook/bambu`, `/api/webhook/xtool`, `/api/webhook/snap_3d`, `/api/webhook/sync_cad`, `/api/webhook/dock`).
- **Main Monitor (Desktop or Laptop):**
  - **Antigravity AI Agent**, **Autodesk Fusion 360**, **Bambu Studio**, and **xTool Studio**.

---

## 2. Exact Desktop Visual Theme & Corsair Xeneon Edge 4-Page Layout

Configure **Corsair iCUE 5 → Xeneon Edge → Widget View** identically on both machines so switching the HUD cable feels seamless:

### Global Xeneon Edge Styling (Exact Values from Desktop `dashlcd/storage`)
| Setting | Exact Value |
| :--- | :--- |
| **Orientation** | Portrait (`720 × 2560`) |
| **Wallpaper / Background Image** | `C:\Projects\bud-e\assets\icue\bude_xeneon_portrait_bg.png` |
| **Page Background Color** | `#040711` (`RGB 4, 7, 17`) |
| **Widget Background Color** | `#060C1C` (`RGB 6, 12, 28`) |
| **Widget Transparency** | `88%` |

### Exact 4-Page Layout
| Page Name | Widgets on Page | Configuration Notes |
| :--- | :--- | :--- |
| **`1`** | **iFrame Widget** *(Full Screen)* | Embed HTML: `<iframe src="http://127.0.0.1:8080"></iframe>` *(Alternative custom widget package also available at `dist/bud-e.icuewidget`)* |
| **`2`** | **TouchPad** + **Keyboard** | Stacked in portrait; widget background `#060C1C`, transparency `88%` |
| **`3`** | **Doodle Pad** *(Full Screen)* | Install via `C:\Projects\bud-e\dist\Doodle_Pad.icuewidget` (or iCUE Widget Marketplace → `com.corsair.widget.doodle-pad`). Syncs automatically via `icue_notepad.py`. |
| **`4`** | **Media Widget** (top) + **Elgato Stream Deck** (main) | Stream Deck Virtual Deck grid set to **4 columns × 8 rows** (`com.corsair.streamdeck`), linked to the **`Bud-E Workshop Deck`** profile below. |

---

## 3. Elgato Stream Deck Setup (`Bud-E Workshop Deck` — 4×8 Portrait)

A portable backup of the exact Desktop Stream Deck profile (all 26 buttons + cyberpunk PNG icons) is synced in Git at:
- **`C:\Projects\bud-e\assets\streamdeck_profile\Bud-E_Workshop_Deck.streamDeckProfile`**
- Individual 144×144 PNG icons also live in **`C:\Projects\bud-e\assets\streamdeck_icons\`**.

### Button Map (Page 1 — 4 Columns × 8 Rows)
All webhook buttons use Elgato's **Website** action with **Access in background** (`openInBrowser = false`) so they trigger Bud-E silently without opening a browser tab or stealing focus:

| Row | Col 0 | Col 1 | Col 2 | Col 3 |
| :--- | :--- | :--- | :--- | :--- |
| **0** | **Extrude** (`E`) — `extrude.png` | **Sketch** (`S`) — `sketch.png` | **Dimension** (`D`) — `dimension.png` | **Fillet** (`F`) — `fillet.png` |
| **1** | **Press Pull** (`Q`) — `press_pull.png` | **Measure** (`I`) — `measure.png` | **Fit View** (`F6`) — `fit_view.png` | **Escape** (`Esc`) — `escape.png` |
| **2** | **Undo** (`Ctrl+Z`) — `undo.png` | **Redo** (`Ctrl+Y`) — `redo.png` | **Copy** (`Ctrl+C`) — `copy.png` | **Paste** (`Ctrl+V`) — `paste.png` |
| **3** | **Bambu 3MF** (`GET /api/webhook/bambu`) — `bambu.png` | **xTool P2S** (`GET /api/webhook/xtool`) — `xtool.png` | **Snap 3D View** (`GET /api/webhook/snap_3d`) — `snap_3d.png` | **Sync CAD** (`GET /api/webhook/sync_cad`) — `sync_cad.png` |
| **4** | **Snip Tool** (`Win+Shift+S`) — `snip.png` | **Task View** (`Win+Tab`) — `task_view.png` | **Show Desktop** (`Win+D`) — `desktop.png` | **Clipboard** (`Win+V`) — `clipboard.png` |
| **5** | **Desk Left** (`Ctrl+Win+Left`) — `desk_left.png` | **Desk Right** (`Ctrl+Win+Right`) — `desk_right.png` | **Snap Dock** (`GET /api/webhook/dock`) — `snap_dock.png` | **Save** (`Ctrl+S`) — `save.png` |
| **6** | *(blank spacer)* | *(blank spacer)* | *(blank spacer)* | *(blank spacer)* |
| **7** | **Previous Page** — `prev_page.png` | *(blank)* | *(blank)* | **Next Page** — `next_page.png` |

---

## 4. First-Time Laptop Onboarding Checklist (Plug-and-Play HUD Setup)

> **For Antigravity on the Laptop:** Walk Ben through these steps to mirror Desktop Bud-E identically.

1. **Pull latest Bud-E repo:**
   ```powershell
   git -C C:\Projects\bud-e pull origin main
   ```
2. **Verify Prerequisite Apps Installed on Laptop:**
   - **Python 3** (either system Python/py or Autodesk Fusion's bundled Python — `Launch_BudE_Deck.bat` detects both automatically)
   - **Corsair iCUE 5** (`C:\Program Files\Corsair\Corsair iCUE5 Software\iCUE.exe`)
   - **Elgato Stream Deck** (`C:\Program Files\Elgato\StreamDeck\StreamDeck.exe`, v7.6+)
   - Optional CAD/Fab apps: Autodesk Fusion 360, Bambu Studio, xTool Studio
3. **Copy Private Localhost SSL Certs (Optional, for HTTPS `:8443`):**
   - Copy `G:\My Drive\Antigravity\Assets\bud-e\certs\*` → `C:\Projects\bud-e\services\backend\certs\` (gitignored).
   - Run `C:\Projects\bud-e\Install_BudE_SSL_Cert.bat` if you want Windows/iCUE to trust `https://127.0.0.1:8443`.
4. **Plug in the Corsair Xeneon Edge & Mirror the 4-Page iCUE Layout:**
   - Unplug the Xeneon Edge from Desktop and plug it into the Laptop.
   - Open **Corsair iCUE 5** → select the **Xeneon Edge** → switch to **Widget View**, Portrait (`720 × 2560`).
   - Apply the exact styling from **Section 2**: wallpaper `assets\icue\bude_xeneon_portrait_bg.png`, page bg `#040711`, widget bg `#060C1C`, transparency `88%`.
   - Install `dist\Doodle_Pad.icuewidget` (double-click or drag into iCUE Widgets).
   - Build Pages **`1`**, **`2`**, **`3`**, and **`4`** per Section 2 (setting the Stream Deck widget on Page `4` to **4 columns × 8 rows**).
5. **Import the `Bud-E Workshop Deck` Stream Deck Profile:**
   - Open **Elgato Stream Deck** → select the **iCUE Virtual Stream Deck** device (created by the Page 4 widget).
   - Double-click `C:\Projects\bud-e\assets\streamdeck_profile\Bud-E_Workshop_Deck.streamDeckProfile` (or **Preferences → Profiles → Import**) and assign **`Bud-E Workshop Deck`** to the 4×8 Virtual Stream Deck.
   - *Note:* If Stream Deck binds the imported profile to Desktop's old virtual device UUID instead of the Laptop's new virtual device UUID, Antigravity on the laptop can copy the `48A53577-EEA6-47BF-9752-99854C9C66DC` page manifest + `Images/` directly into the laptop's active `%APPDATA%\Elgato\StreamDeck\ProfilesV3\<laptop-uuid>.sdProfile\` folder (while Stream Deck is closed) and relaunch Stream Deck!
6. **Deploy Fusion 360 Bridge Add-In (if Fusion 360 is installed on Laptop):**
   ```powershell
   python C:\Projects\bud-e\deploy_addin.py
   ```
7. **Launch & Verify:**
   - Double-click `Bud-E Cybernetic Deck.lnk` (or `C:\Projects\bud-e\Launch_BudE_Deck.bat`).
   - Confirm `http://127.0.0.1:8080/api/hud/context` responds `200 OK`, Page 1 shows Bud-E in portrait mode, Page 3 Doodle Pad syncs to `scratch/notepad_latest.png`, and Page 4 Stream Deck buttons trigger CAD hotkeys & webhooks cleanly.

---

## 5. Directory Layout & Critical Files

```
C:\Projects\bud-e\
├── ANTIGRAVITY_SETUP.md                      <-- Master Antigravity instructions (served live to HUD Copy button)
├── HANDOFF.md                                <-- This living cross-device handoff & onboarding guide
├── Launch_BudE_Deck.bat                      <-- One-click launcher (Backend :8080/:8443, Antigravity, iCUE, Stream Deck)
├── Install_BudE_SSL_Cert.bat                 <-- Installs local trusted localhost cert from services/backend/certs/
├── Push_To_GitHub.bat                        <-- Quick push helper
├── deploy_addin.py                           <-- Installs BudEFusionBridge into Fusion 360 AddIns
├── assets/
│   ├── icue/bude_xeneon_portrait_bg.png      <-- 720x2560 portrait Bud-E drafting-grid wallpaper
│   ├── streamdeck_icons/                     <-- 26 custom 144x144 Bud-E cyberpunk Stream Deck icons
│   └── streamdeck_profile/
│       └── Bud-E_Workshop_Deck.streamDeckProfile  <-- Portable backup of Desktop's 4x8 Stream Deck profile
├── dist/
│   ├── bud-e.icuewidget                      <-- Packaged iCUE widget wrapper for Bud-E
│   └── Doodle_Pad.icuewidget                 <-- Packaged iCUE Doodle Pad widget
├── frontend/
│   ├── index.html                            <-- Portrait HUD markup (v2.2.0)
│   ├── app.js                                <-- UI engine, Desk Cam, clipboard copy, blueprint sync
│   └── style.css                             <-- Sci-fi HUD theme + 150% Portrait Mobile-App layout
├── services/backend/
│   ├── server.py                             <-- HTTP (:8080) & HTTPS (:8443) API, Stream Deck webhooks, HUD sync
│   ├── icue_notepad.py                       <-- Auto-extracts iCUE Doodle Pad LevelDB sketches
│   ├── bude_cam_bridge.cs / .exe             <-- Native Windows DirectShow overhead cam bridge
│   ├── bude_caliper_bridge.cs / .exe         <-- Native digital caliper bridge
│   ├── stl_generator.py                      <-- Direct binary STL & kerf-compensated SVG generator
│   └── vision_processor.py                   <-- OpenCV utility
└── scratch/
    ├── hud_state.json                        <-- Consolidated live HUD state (Zero-Copy sink for Antigravity)
    ├── blueprint_session.json                <-- Active parametric CAD session & markup
    ├── notepad_latest.png                    <-- Synced iCUE Doodle Pad sketch
    └── captures/multiview/<face>_latest.png  <-- Assigned 6-view Desk Cam photos
```

---

## 6. Operational Protocols for Antigravity Agents

### Rule 1: Zero-Copy Context Inspection
Whenever Ben references **the HUD** (*"Check the HUD"*, *"Look at my Desk Cam photos"*, *"Check my notepad"*), read live state directly:
- **File:** `C:\Projects\bud-e\scratch\hud_state.json`
- **API:** `http://127.0.0.1:8080/api/hud/context`

Key fields: `hud.active_module`, `hud.active_widget`, `camera.views`, `camera.latest_image`, `notepad.notes_image`, `blueprint.parameters`, `blueprint.features`, `blueprint.assembly`, `blueprint.markup`.

### Rule 2: Pushing Blueprint Updates to the HUD
`POST` JSON to `http://127.0.0.1:8080/api/blueprint/state` (HUD polls every 1.5s and updates live).

### Rule 3: Handling Multi-Part Assemblies
1. Keep the measured/scanned item as `{ "name": "base_object", "role": "reference", "color": "#00F0FF" }`.
2. Define the printable accessory/case/stand as `{ "name": "accessory", "role": "printable", "color": "#FFB300", "parameters": { ... } }` with clearance offsets (e.g. `+0.4 mm`).

---

## 7. Syntax Checks & Manual Backend Start

- **One-Click Start:** `C:\Projects\bud-e\Launch_BudE_Deck.bat`
- **Python Syntax Check:** `python -m py_compile C:\Projects\bud-e\services\backend\server.py` *(or use Fusion's bundled `python.exe` if system Python isn't on PATH)*
- **JS Syntax Check:** `node -c C:\Projects\bud-e\frontend\app.js`

---

## 8. Living Session Log & Next Steps *(Update Before Every `git push`)*

### 2026-12-03 — Desktop (Multi-Device Consolidation & Plug-and-Play HUD Prep)
- **Completed:**
  - Migrated active repo off Google Drive (`I:\`) to unified `C:\Projects\bud-e` and updated all launchers/docs.
  - Added `services/backend/certs/` to `.gitignore` and backed up private certs to `G:\My Drive\Antigravity\Assets\bud-e\certs\`.
  - Exported exact Desktop Stream Deck profile (`assets/streamdeck_profile/Bud-E_Workshop_Deck.streamDeckProfile`) and packaged `dist/Doodle_Pad.icuewidget` into the repo.
  - Documented exact Corsair Xeneon Edge visual styling (`#040711` / `#060C1C`, 88% transparency, 4-page layout) and 26-button Stream Deck matrix in this `HANDOFF.md`.
- **Current Branch & State:** `main`, clean & synced with `origin/main`.
- **Exact Next Steps (on Laptop):**
  1. Run `git pull` in `C:\Projects\bud-e` and follow **Section 4 (First-Time Laptop Onboarding Checklist)**.
  2. Plug the Corsair Xeneon Edge into the laptop and verify all 4 iCUE pages + 4×8 `Bud-E Workshop Deck` Stream Deck widget match Desktop styling and webhooks.
  3. After verifying on Laptop, append a Laptop entry right below this section and `git push`!
