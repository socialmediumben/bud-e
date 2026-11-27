import urllib.request
import json

base = "http://127.0.0.1:8080"

def send(cmd):
    data = json.dumps({"command": cmd}).encode('utf-8')
    req = urllib.request.Request(f"{base}/api/agent/command", data=data, headers={'Content-Type': 'application/json'}, method='POST')
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode('utf-8'))

print("--- 1. Testing Weather Query ---")
r_weather = send("How is the weather today?")
print("Weather response:", json.dumps(r_weather, indent=2))

print("\n--- 2. Testing Unit Conversion ---")
r_convert = send("Convert 5/16 inches to mm")
print("Convert response:", json.dumps(r_convert, indent=2))

print("\n--- 3. Testing Conversational New File in Fusion ---")
r_file = send("Hey Bud-E, could you open a new file in Fusion for me?")
print("New file response:", json.dumps(r_file, indent=2))

print("\n--- 4. Testing GET /api/config ---")
req_cfg = urllib.request.urlopen(f"{base}/api/config")
cfg_data = json.loads(req_cfg.read().decode('utf-8'))
print("Config response:", json.dumps(cfg_data, indent=2))
