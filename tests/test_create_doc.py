import sys
sys.path.insert(0, r'C:\Users\Ben Personal\.gemini\antigravity\scratch\bud-e\services\fusion_bridge')
from client import BudEFusionClient

c = BudEFusionClient()
code = """
new_doc = app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)
output = new_doc.name
"""
res = c.execute_code(code)
print("Create doc result:", res)
