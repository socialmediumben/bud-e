import os
import zipfile
import shutil

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTPUT_ZIP = os.path.join(ROOT_DIR, "Bud-E_Beta_Package.zip")

EXCLUDE_DIRS = {'__pycache__', '.git', '.pytest_cache', 'scratch', '.vscode', '.idea'}
EXCLUDE_EXTS = {'.pyc', '.log', '.tmp'}
EXCLUDE_FILES = {'config.json', 'Bud-E_Beta_Package.zip'}

print("==================================================================")
print("  BUD-E // BETA TESTER PACKAGE GENERATOR")
print("==================================================================")
print(f"[*] Packaging from: {ROOT_DIR}")
print(f"[*] Output archive: {OUTPUT_ZIP}")
print("[*] Sanitizing: Stripping private API keys, git history, and cache...")

if os.path.exists(OUTPUT_ZIP):
    try:
        os.remove(OUTPUT_ZIP)
    except:
        pass

file_count = 0
with zipfile.ZipFile(OUTPUT_ZIP, 'w', zipfile.ZIP_DEFLATED) as zipf:
    for root, dirs, files in os.walk(ROOT_DIR):
        # Prune excluded directories
        dirs[:] = [d for d in dirs if d not in EXCLUDE_DIRS]
        
        for file in files:
            if file in EXCLUDE_FILES:
                continue
            ext = os.path.splitext(file)[1].lower()
            if ext in EXCLUDE_EXTS:
                continue

            full_path = os.path.join(root, file)
            rel_path = os.path.relpath(full_path, ROOT_DIR)
            arc_name = os.path.join("bud-e", rel_path)
            
            zipf.write(full_path, arc_name)
            file_count += 1

    # Include a sanitized config.json from config.example.json
    example_cfg = os.path.join(ROOT_DIR, "services", "backend", "config.example.json")
    if os.path.exists(example_cfg):
        zipf.write(example_cfg, os.path.join("bud-e", "services", "backend", "config.json"))
        file_count += 1

    # Add quick tester instructions
    tester_readme = """==================================================================
  BUD-E // CYBERNETIC WORKSHOP ASSISTANT - BETA TESTER GUIDE
==================================================================

Thank you for beta testing Bud-E!

HOW TO GET STARTED (Takes 30 seconds):
1. Extract this entire "bud-e" folder to a location on your PC
   (e.g., C:\\Projects\\bud-e or C:\\Users\\<YourName>\\bud-e).
2. Right-click "Install_BudE.bat" and run it:
   - Auto-detects Python 3 on your machine.
   - Deploys the Fusion 360 Add-In automatically.
   - Places the "Bud-E Cybernetic Deck" shortcut on your Desktop.
3. Open Autodesk Fusion 360:
   - Go to UTILITIES -> Add-Ins -> Add-Ins.
   - Select "BudEFusionBridge" and check "Run on Startup" (then click Run).
4. Double-click the "Bud-E Cybernetic Deck" shortcut on your Desktop!

CUSTOM SETTINGS:
- To enable natural voice interaction with Gemini, click the gear (⚙️)
  in the top right and enter your own free Google Gemini API key
  (from https://aistudio.google.com).
- All your settings and notes stay completely private on your machine.

Enjoy building!
==================================================================
"""
    zipf.writestr(os.path.join("bud-e", "GETTING_STARTED_BETA.txt"), tester_readme)
    file_count += 1

size_mb = os.path.getsize(OUTPUT_ZIP) / (1024 * 1024)
print(f"[v] Packaging complete! Packaged {file_count} files ({size_mb:.2f} MB).")
print(f"[v] Clean Beta Package ready at: {OUTPUT_ZIP}")
