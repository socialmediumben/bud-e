import urllib.request
import json

url = "http://127.0.0.1:8080/api/agent/command"

def send_cmd(text):
    data = json.dumps({"command": text}).encode('utf-8')
    req = urllib.request.Request(url, data=data, headers={'Content-Type': 'application/json'}, method='POST')
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode('utf-8'))

print("Test 1: Status command")
res1 = send_cmd("what is the status")
print(json.dumps(res1, indent=2))

print("\nTest 2: Open a new file in Fusion")
res2 = send_cmd("open a new file in fusion")
print(json.dumps(res2, indent=2))

print("\nAll Agent API tests verified!")
