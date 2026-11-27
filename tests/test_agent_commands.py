import sys
import os

sys.path.insert(0, r'C:\Users\Ben Personal\.gemini\antigravity\scratch\bud-e\services\fusion_bridge')
from client import BudEFusionClient

c = BudEFusionClient()
ping_res = c.ping()
print("Ping result:", ping_res)

# Test getting parameters
params_res = c.get_parameters()
print(f"Parameters in active design: {params_res.get('count', 0)}")

# Test execute_code: querying document title or adding a document
code_test = """
doc_title = app.activeDocument.name if app.activeDocument else 'None'
print(f"Current doc: {doc_title}")
output = doc_title
"""
exec_res = c.execute_code(code_test)
print("Execute code result:", exec_res)
