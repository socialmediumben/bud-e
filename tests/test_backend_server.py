import urllib.request
import json
import time

base = 'http://127.0.0.1:8080'

def test_endpoints():
    print("Testing GET /api/status...")
    try:
        req = urllib.request.urlopen(f"{base}/api/status", timeout=5)
        data = json.loads(req.read().decode('utf-8'))
        print("Status:", json.dumps(data, indent=2))
        assert data['status'] == 'ok'
    except Exception as e:
        print("Status test error:", e)
        return False

    print("\nTesting GET /api/fusion/parameters...")
    try:
        req = urllib.request.urlopen(f"{base}/api/fusion/parameters", timeout=5)
        data = json.loads(req.read().decode('utf-8'))
        print(f"Parameters count: {len(data.get('parameters', []))}")
        assert data['status'] == 'ok'
    except Exception as e:
        print("Parameters test error:", e)
        return False

    print("\nTesting GET /api/clipboard...")
    try:
        req = urllib.request.urlopen(f"{base}/api/clipboard", timeout=5)
        data = json.loads(req.read().decode('utf-8'))
        print(f"Clipboard history items count: {len(data.get('history', []))}")
        assert data['status'] == 'ok'
    except Exception as e:
        print("Clipboard test error:", e)
        return False

    print("\nTesting GET / (Frontend HTML)...")
    try:
        req = urllib.request.urlopen(f"{base}/", timeout=5)
        html = req.read().decode('utf-8')
        assert "BUD-E // CYBERNETIC WORKSHOP CONSOLE" in html
        print(f"Frontend served successfully! (Length: {len(html)} bytes)")
    except Exception as e:
        print("Frontend test error:", e)
        return False

    print("\nALL BACKEND & FRONTEND TESTS PASSED SUCCESSFULLY!")
    return True

if __name__ == '__main__':
    test_endpoints()
