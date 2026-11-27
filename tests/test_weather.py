import urllib.request
import json

url = "https://api.open-meteo.com/v1/forecast?latitude=34.19&longitude=-118.64&current_weather=true&temperature_unit=fahrenheit"
try:
    with urllib.request.urlopen(url, timeout=5) as resp:
        data = json.loads(resp.read().decode('utf-8'))
        cw = data.get('current_weather', {})
        temp = cw.get('temperature')
        wind = cw.get('windspeed')
        print(f"SUCCESS: West Hills, CA Weather: {temp}°F, Wind: {wind} mph")
except Exception as e:
    print("Weather error:", e)
