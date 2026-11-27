import os
import shutil

appdata = os.environ.get('APPDATA')
dest = os.path.join(appdata, 'Autodesk', 'Autodesk Fusion 360', 'API', 'AddIns', 'BudEFusionBridge')
os.makedirs(dest, exist_ok=True)

src_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'services', 'fusion_bridge')
shutil.copy2(os.path.join(src_dir, 'BudEFusionBridge.py'), os.path.join(dest, 'BudEFusionBridge.py'))
shutil.copy2(os.path.join(src_dir, 'BudEFusionBridge.manifest'), os.path.join(dest, 'BudEFusionBridge.manifest'))

print("SUCCESS: Deployed BudEFusionBridge to:", dest)
print("Files in destination:", os.listdir(dest))
