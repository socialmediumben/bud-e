# BUD-E // Cybernetic Workshop Assistant & Modular Touch Deck

Bud-E is an agentic workshop HUD and touch deck engineered for rapid physical prototyping, generative CAD/CAM, and makerspace orchestration. It bridges **Google Antigravity**, **Autodesk Fusion 360**, 3D printing (Bambu Lab 3MF), laser cutting (xTool), desk machine vision, and multimedia into a unified dual-screen command deck.

---

## 🚀 Getting Started on Any Machine (Desktop or Laptop)

Bud-E is fully self-contained and portable across Windows 10 and 11 computers.

### 1-Click Installer (New Machine / Laptop)
1. Copy or clone this `bud-e` folder to your laptop or PC (e.g. into `C:\Projects\bud-e` or your Antigravity scratch directory).
2. Right-click **`Install_BudE.bat`** and run it:
   * Dynamically auto-detects your Python 3 installation (Autodesk embedded Python, system Python, or `py`).
   * Automatically deploys the **BudEFusionBridge** Add-In into your Autodesk Fusion 360 Add-Ins library.
   * Generates a **Bud-E Cybernetic Deck** desktop shortcut.
3. In Autodesk Fusion 360, navigate to **UTILITIES -> Add-Ins -> Add-Ins**, select `BudEFusionBridge`, and check **Run on Startup**.
4. Double-click **`Bud-E Cybernetic Deck`** on your Desktop to launch!

---

## 🌐 Multi-Device & Hybrid Modes

Bud-E natively supports multi-device workshop configurations:

### Option A: Wireless LAN Deck (Zero-Install on Laptop / Tablet)
* Your **Desktop** runs the Bud-E server, desk camera, and Fusion 360.
* On your **Laptop**, **iPad**, or **Phone**, open a browser and navigate to:
  ```
  http://<DESKTOP_IP>:8080
  ```
  *(Find your Desktop IP under **SYSTEM // STATUS** -> **MULTI-DEVICE / LAN ACCESS** or click **COPY LAN URL**).*
* You can adjust Fusion parameters, inspect the 3D viewport, trigger macros, and view telemetry wirelessly from across the room!

### Option B: Independent Standalone Instance
* Run `Install_BudE.bat` directly on your laptop.
* Your laptop runs its own local server (`http://127.0.0.1:8080`), local camera, and local CAD scripts independently.

### Option C: Hybrid Laptop Deck + Desktop Fusion Link
* Run Bud-E locally on your laptop.
* In Bud-E **SYSTEM // SETTINGS** (or the Settings modal ⚙️), enter your Desktop's LAN IP under **FUSION 360 BRIDGE HOST** (e.g., `192.168.86.53`).
* Your laptop's Bud-E deck will now control the Fusion 360 instance running on your powerful desktop over your local Wi-Fi!

---

## 📐 Project Structure

```
bud-e/
├── Install_BudE.bat            # 1-Click setup & desktop shortcut creator
├── Launch_BudE_Deck.bat         # Portable launcher & 2/3 + 1/3 dual-dock initializer
├── deploy_addin.py              # Dynamic Fusion 360 Add-In deployer
├── frontend/
│   ├── index.html               # Cybernetic HUD layout & widgets
│   ├── style.css                # Sci-fi terminal styling & animations
│   └── app.js                   # Client engine, homography vision & state sync
├── services/
│   ├── backend/
│   │   ├── server.py            # Local 0.0.0.0 backend server & REST API
│   │   ├── agent.py             # Hybrid AI brain & configuration manager
│   │   ├── gemini_brain.py      # Google Gemini API client
│   │   └── spotify_media.ps1    # Native Windows SMTC media transport
│   └── fusion_bridge/
│       ├── BudEFusionBridge.py  # Fusion 360 thread-safe socket server (49152)
│       ├── client.py            # Python socket client for Fusion 360
│       └── mcp_server.py        # Model Context Protocol server for AI agents
├── scripts/
│   ├── create_shortcut.ps1      # Desktop shortcut generator
│   └── dock_dual_windows.ps1    # Win32 screen-space window snapper & virtual desktop pinner
├── tests/                       # Automated diagnostics & hardware test suites
└── tools/                       # Virtual desktop management binaries
```

---

## 🎛️ Version History
* **v1.4.0**: Multi-device LAN access (`0.0.0.0`), hybrid remote Fusion bridge host configuration, one-click installer (`Install_BudE.bat`), and portable Git repository.
* **v1.3.6**: Dedicated clean document generation (`SanDisk_Extreme_SSD`) and automated viewport zoom fit in Fusion 360.
* **v1.3.5**: Unified dual-format clipboard (image/png + text/plain) and live vision-to-CAD extraction.
* **v1.3.4**: Inverse projective $3 \times 3$ homography with bilinear interpolation for desk camera rectification.
* **v1.3.0**: Modular workspace hierarchy (Build, Notes, Buttons, System).
