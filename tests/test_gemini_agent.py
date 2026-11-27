import sys
sys.path.insert(0, r'C:\Users\Ben Personal\.gemini\antigravity\scratch\bud-e\services\fusion_bridge')
sys.path.insert(0, r'C:\Users\Ben Personal\.gemini\antigravity\scratch\bud-e\services\backend')

from client import BudEFusionClient
from agent import BudEAgent

fusion = BudEFusionClient()
agent = BudEAgent(fusion)

print("Testing BudEAgent with user's Gemini key...")
res = agent.process_command("Hello Bud-E, are you online and ready in the workshop?")
print("Response from Gemini:")
print(res)
