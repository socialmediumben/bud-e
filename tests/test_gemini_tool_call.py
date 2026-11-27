import sys
sys.path.insert(0, r'C:\Users\Ben Personal\.gemini\antigravity\scratch\bud-e\services\fusion_bridge')
sys.path.insert(0, r'C:\Users\Ben Personal\.gemini\antigravity\scratch\bud-e\services\backend')

from client import BudEFusionClient
from agent import BudEAgent

fusion = BudEFusionClient()
agent = BudEAgent(fusion)

print("Testing Gemini Function Calling CAD tool...")
res = agent.process_command("Hey Bud-E, please check what parameters we have in our active Fusion model.")
print("Gemini with CAD Tool Output:")
print(res)
