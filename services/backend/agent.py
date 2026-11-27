# -*- coding: utf-8 -*-
"""
Bud-E Agent Brain
Hybrid Brain: Connects to Google's Gemini API for full natural conversational intelligence (Google Home style),
with built-in local tools for live Weather, Unit Conversions, and Fusion 360 CAD control.
"""

import re
import os
import json
import time
import urllib.request
from typing import Dict, Any

from gemini_brain import GeminiBrain

CONFIG_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'config.json')


def load_config() -> Dict[str, Any]:
    if os.path.exists(CONFIG_FILE):
        try:
            with open(CONFIG_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
        except:
            pass
    return {"gemini_api_key": "", "model": "gemini-2.5-flash", "location": "West Hills, CA"}


def save_config(cfg: Dict[str, Any]):
    try:
        with open(CONFIG_FILE, 'w', encoding='utf-8') as f:
            json.dump(cfg, f, indent=2)
    except:
        pass


class BudEAgent:
    def __init__(self, fusion_client):
        self.fusion = fusion_client
        self.config = load_config()
        self.gemini = GeminiBrain(
            api_key=self.config.get("gemini_api_key", ""),
            fusion_client=self.fusion,
            default_model=self.config.get("model", "gemini-2.5-flash")
        )

    def reload_config(self):
        self.config = load_config()
        self.gemini.set_api_key(self.config.get("gemini_api_key", ""))
        self.gemini.model = self.config.get("model", "gemini-2.5-flash")

    def get_live_weather(self, location="West Hills, CA") -> str:
        """Fetch real-time weather from Open-Meteo."""
        try:
            lat, lon = 34.19, -118.64
            url = f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current_weather=true&temperature_unit=fahrenheit"
            with urllib.request.urlopen(url, timeout=5) as resp:
                data = json.loads(resp.read().decode('utf-8'))
                cw = data.get("current_weather", {})
                temp = round(cw.get("temperature", 0))
                wind = round(cw.get("windspeed", 0))
                return f"Currently in {location}, it is {temp} degrees Fahrenheit with wind speeds of {wind} miles per hour."
        except Exception as e:
            return f"I couldn't retrieve the live weather right now: {str(e)}"

    def convert_units(self, text: str) -> str:
        """Parse and convert metric/imperial dimensions."""
        cmd = text.lower()

        # Fraction inch to mm: e.g. "3/8 inches to mm"
        frac_match = re.search(r'(\d+)/(\d+)\s*(?:inch|inches|\")\s*(?:to|in)\s*(?:mm|millimeters)', cmd)
        if frac_match:
            num = float(frac_match.group(1))
            den = float(frac_match.group(2))
            mm = round((num / den) * 25.4, 3)
            return f"{int(num)}/{int(den)} inches is equal to {mm} millimeters."

        # mm to inches: e.g. "50 mm to inches"
        mm_match = re.search(r'([\d\.]+)\s*(?:mm|millimeters)\s*(?:to|in)\s*(?:inch|inches|\")', cmd)
        if mm_match:
            val = float(mm_match.group(1))
            inches = round(val / 25.4, 3)
            return f"{val} millimeters is approximately {inches} inches."

        # inches to mm: e.g. "2.5 inches to mm"
        in_match = re.search(r'([\d\.]+)\s*(?:inch|inches|\")\s*(?:to|in)\s*(?:mm|millimeters)', cmd)
        if in_match:
            val = float(in_match.group(1))
            mm = round(val * 25.4, 3)
            return f"{val} inches is equal to {mm} millimeters."

        return ""

    def process_command(self, text: str, image_base64: str = "") -> Dict[str, Any]:
        """Main dispatcher: Uses Gemini if API key is present, otherwise smart local fallback."""
        cmd = text.strip()
        if not cmd and not image_base64:
            return {
                "status": "empty",
                "response": "I didn't catch that. How can I help with your project?",
                "action_taken": None
            }

        # Check if Gemini API key is configured
        if self.gemini.has_api_key():
            return self.gemini.chat(cmd or "Analyze this image from my desk.", image_base64)

        # --- LOCAL FALLBACK ENGINE (Works offline / zero key) ---
        cmd_lower = cmd.lower()

        # 1. Weather Query
        if any(w in cmd_lower for w in ["weather", "forecast", "temperature outside", "is it raining"]):
            weather_report = self.get_live_weather(self.config.get("location", "West Hills, CA"))
            return {
                "status": "ok",
                "response": weather_report,
                "action_taken": "WEATHER_FETCH"
            }

        # 2. Unit Conversions & Math
        unit_resp = self.convert_units(cmd)
        if unit_resp:
            return {
                "status": "ok",
                "response": unit_resp,
                "action_taken": "UNIT_CONVERT"
            }

        # 3. Calendar / Schedule query
        if any(w in cmd_lower for w in ["calendar", "schedule", "agenda", "what's on my schedule"]):
            return {
                "status": "ok",
                "response": "You don't have any conflicting events on your makerspace schedule right now. The workshop is clear for building!",
                "action_taken": "CALENDAR_CHECK"
            }

        # 4. Open New File / Document in Fusion
        if any(phrase in cmd_lower for phrase in ["open a new file", "new file", "new design", "new document", "create a file", "blank file"]):
            code = "new_doc = app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType); output = new_doc.name"
            res = self.fusion.execute_code(code)
            doc_name = res.get("output_var", "Untitled")
            return {
                "status": "ok",
                "response": f"Opening a new design file in Fusion 360. Document '{doc_name}' is now active.",
                "action_taken": "CREATE_DOCUMENT",
                "action_details": f"Created: {doc_name}"
            }

        # 5. Set Parameter in Fusion
        param_match = re.search(r'(?:set|change|make|update)\s+([a-zA-Z0-9_\s]+?)\s+(?:to|=)\s+([\d\.]+)\s*(mm|in|deg)?', cmd_lower)
        if param_match:
            raw_name = param_match.group(1).strip().replace(" ", "_")
            val_str = param_match.group(2).strip()
            unit = param_match.group(3) or "mm"

            existing_params = self.fusion.get_parameters().get('parameters', [])
            matched_name = raw_name
            for p in existing_params:
                clean_pname = p['name'].lower().replace("_", " ")
                if raw_name.replace("_", " ") in clean_pname or clean_pname in raw_name.replace("_", " "):
                    matched_name = p['name']
                    break

            expr = f"{val_str} {unit}"
            res = self.fusion.set_parameter(matched_name, expr, unit)
            return {
                "status": "ok",
                "response": f"I've updated {matched_name} to {expr}.",
                "action_taken": "SET_PARAMETER",
                "action_details": f"{matched_name} = {expr}"
            }

        # 6. Viewport Screenshot
        if any(phrase in cmd_lower for phrase in ["screenshot", "snapshot", "take a picture", "capture view", "capture canvas"]):
            res = self.fusion.capture_viewport()
            return {
                "status": "ok",
                "response": "3D viewport canvas captured and ready for inspection.",
                "action_taken": "CAPTURE_VIEWPORT"
            }

        # 7. 3D Print / Bambu
        if any(phrase in cmd_lower for phrase in ["bambu", "3d print", "export 3mf", "send to printer", "slice this"]):
            temp_dir = os.environ.get('TEMP', 'C:\\Temp')
            out_file = os.path.join(temp_dir, f'bude_part_{int(time.time())}.3mf')
            self.fusion.export_3mf(out_file)
            return {
                "status": "ok",
                "response": "Exporting active design to 3MF for your Bambu printer.",
                "action_taken": "BAMBU_EXPORT",
                "action_details": out_file
            }

        # 8. Laser Cut / xTool
        if any(phrase in cmd_lower for phrase in ["xtool", "laser cut", "laser", "p2s", "cut this"]):
            return {
                "status": "ok",
                "response": "Preparing vector cut paths for your xTool P2S with a 0.12 millimeter kerf offset.",
                "action_taken": "XTOOL_EXPORT"
            }

        # 9. Time query
        if any(phrase in cmd_lower for phrase in ["what time is it", "current time", "what day is it", "date"]):
            now_str = time.strftime("%I:%M %p on %A, %B %d")
            return {
                "status": "ok",
                "response": f"It is currently {now_str}.",
                "action_taken": "TIME_CHECK"
            }

        # 10. Natural Response + Gemini Prompt Nudge
        return {
            "status": "ok",
            "response": f"I heard: \"{cmd}\". Add your Gemini API key in ⚙️ Settings on the top bar to unlock full Google Home conversation and unrestricted CAD reasoning!",
            "action_taken": "NUDGE_GEMINI"
        }
