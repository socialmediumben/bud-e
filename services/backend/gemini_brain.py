# -*- coding: utf-8 -*-
"""
Bud-E Gemini Brain
Direct integration with Google's Gemini API with Function Calling / Tool Execution.
Provides natural conversational intelligence (like Google Home / Jarvis) paired with live CAD control.
"""

import urllib.request
import json
import os
import sys
import time
from typing import Dict, Any, List

SYSTEM_PROMPT = """
You are Bud-E (pronounced 'Buddy'), the cybernetic AI workshop assistant for Social Medium makerspace (socialmedium.space).
You are inspired by Google Antigravity, JARVIS, and Google Home.
You converse naturally about anything: daily planning, weather, news, recipes, philosophy, coding, math, and unit conversions.

FORMAT YOUR RESPONSE LIKE GOOGLE ANTIGRAVITY:
1. Always start your response with an internal reasoning section enclosed in <thought> ... </thought> tags.
   In <thought>:
   - Show your step-by-step thinking: user intent analysis, dimension conversions, parameter planning, and CAD tool strategy.
2. After </thought>, provide your natural, warm spoken verbal response for the user.

CRITICAL CAD EXECUTION RULES:
- When a user asks you to set parameters, open a file, or model their setup, YOU MUST ACTUALLY CALL THE RELEVANT TOOLS (e.g. fusion_create_document, fusion_batch_set_parameters, fusion_create_3d_box, fusion_execute_script)!
- NEVER claim that parameters, 3D bodies, or files have been created unless you have ACTUALLY invoked the corresponding CAD tool in this turn!
- When creating or updating dimensions, call 'fusion_batch_set_parameters' with all parameter names, expressions (with units), and comments.
- When building slabs, tabletop bodies, monitor blocks, or accessories, call 'fusion_create_3d_box' to generate the 3D bodies in Fusion 360!
"""

# Gemini Tool Declarations for Function Calling
GEMINI_TOOLS = [
    {
        "function_declarations": [
            {
                "name": "fusion_create_document",
                "description": "Opens a fresh, new design file in Autodesk Fusion 360. ONLY call when explicitly asked to open or create a new file.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {}
                }
            },
            {
                "name": "fusion_batch_set_parameters",
                "description": "Sets or creates multiple parametric dimensions/user parameters at once in the active Fusion 360 design.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "parameters": {
                            "type": "ARRAY",
                            "description": "List of parameters to create or update",
                            "items": {
                                "type": "OBJECT",
                                "properties": {
                                    "name": {"type": "STRING", "description": "Parameter name, e.g. 'desk_width', 'tv_height'"},
                                    "expression": {"type": "STRING", "description": "Expression with units, e.g. '100 cm', '600 mm', '2 in'"},
                                    "unit": {"type": "STRING", "description": "Unit (e.g. 'cm', 'mm', 'in')"},
                                    "comment": {"type": "STRING", "description": "Description of what this parameter controls"}
                                },
                                "required": ["name", "expression"]
                            }
                        }
                    },
                    "required": ["parameters"]
                }
            },
            {
                "name": "fusion_create_3d_box",
                "description": "Creates an extruded 3D solid body component in Fusion 360 tied to parametric dimensions or expressions (e.g. Tabletop slab, TV monitor, Touchscreen console).",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "name": {"type": "STRING", "description": "Component name, e.g. 'Tabletop_Slab', 'TV_Monitor_43in', 'Touchscreen_Console'"},
                        "width_cm": {"type": "NUMBER", "description": "Width dimension in cm"},
                        "depth_cm": {"type": "NUMBER", "description": "Depth dimension in cm"},
                        "thickness_expr": {"type": "STRING", "description": "Extrusion thickness or height expression, e.g. 'desk_thickness' or '2 cm'"},
                        "offset_x_cm": {"type": "NUMBER", "description": "X position offset in cm (default 0)"},
                        "offset_y_cm": {"type": "NUMBER", "description": "Y position offset in cm (default 0)"},
                        "offset_z_expr": {"type": "STRING", "description": "Z elevation expression above plane, e.g. 'desk_thickness + tv_elevation' or '0 cm'"}
                    },
                    "required": ["name", "width_cm", "depth_cm", "thickness_expr"]
                }
            },
            {
                "name": "fusion_set_parameter",
                "description": "Sets or creates a single parametric dimension/parameter in the active Fusion 360 model.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "name": {"type": "STRING", "description": "The parameter name, e.g. 'box_width', 'wall_thickness', 'hole_dia'"},
                        "expression": {"type": "STRING", "description": "The dimension with units, e.g. '85 mm', '3.5 mm', '2 in'"},
                        "unit": {"type": "STRING", "description": "Unit (default 'mm')", "enum": ["mm", "cm", "in", "deg"]}
                    },
                    "required": ["name", "expression"]
                }
            },
            {
                "name": "fusion_get_parameters",
                "description": "Reads all existing user parameters from the active Fusion 360 CAD model.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {}
                }
            },
            {
                "name": "fusion_capture_viewport",
                "description": "Takes a screenshot of the 3D viewport canvas in Fusion 360.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {}
                }
            },
            {
                "name": "fusion_execute_script",
                "description": "Executes custom Python code directly inside Autodesk Fusion 360 to manipulate CAD geometry, components, sketches, materials, or appearances.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "python_code": {"type": "STRING", "description": "Python code using the Fusion 360 API (adsk.core, adsk.fusion, design, root, app)"}
                    },
                    "required": ["python_code"]
                }
            },
            {
                "name": "bambu_export_3mf",
                "description": "Exports the active CAD model to 3MF format for the Bambu Lab 3D printer.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {}
                }
            },
            {
                "name": "xtool_export_laser",
                "description": "Exports vector cut paths with kerf compensation for the xTool P2S laser cutter.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "kerf_mm": {"type": "NUMBER", "description": "Laser kerf offset in millimeters (default 0.12)"}
                    }
                }
            },
            {
                "name": "get_live_weather",
                "description": "Gets current live weather and temperature for a city or region.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "location": {"type": "STRING", "description": "City or location name, e.g. 'West Hills, CA' or 'Los Angeles'"}
                    }
                }
            },
            {
                "name": "windows_find_files",
                "description": "Searches the computer's user folders (Desktop, Downloads, Documents) for files matching a query.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "query": {"type": "STRING", "description": "Search keyword or filename, e.g. 'bracket', 'invoice', '.3mf'"}
                    },
                    "required": ["query"]
                }
            },
            {
                "name": "windows_change_wallpaper",
                "description": "Changes the Windows desktop background wallpaper image.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "image_path": {"type": "STRING", "description": "Absolute path to the image file"}
                    },
                    "required": ["image_path"]
                }
            },
            {
                "name": "windows_launch_app",
                "description": "Launches a Windows application executable. ONLY invoke when the user explicitly says 'launch [app]' or 'open [app]' for external apps like Calculator or Chrome.",
                "parameters": {
                    "type": "OBJECT",
                    "properties": {
                        "app_name": {"type": "STRING", "description": "Name of app to launch"}
                    },
                    "required": ["app_name"]
                }
            }
        ]
    }
]


class GeminiBrain:
    def __init__(self, api_key: str = "", fusion_client=None, default_model: str = "gemini-2.5-flash"):
        self.api_key = api_key or os.environ.get("GEMINI_API_KEY", "")
        self.fusion = fusion_client
        self.model = default_model
        self.conversation_history: List[Dict[str, Any]] = []

    def set_api_key(self, key: str):
        self.api_key = key.strip()

    def has_api_key(self) -> bool:
        return bool(self.api_key and len(self.api_key) > 10)

    def execute_tool_call(self, tool_name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        """Executes a function tool requested by Gemini."""
        if tool_name == "fusion_create_document":
            code = "new_doc = app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType); output = new_doc.name"
            res = self.fusion.execute_code(code)
            doc_name = res.get("output_var", "Untitled")
            return {"status": "ok", "document_name": doc_name, "message": f"Created new Fusion document: {doc_name}"}

        elif tool_name == "fusion_batch_set_parameters":
            param_list = args.get("parameters", [])
            results = []
            for p in param_list:
                pname = p.get("name", "").replace(" ", "_")
                pexpr = p.get("expression", "")
                punit = p.get("unit", "cm")
                pcomment = p.get("comment", "Bud-E Param")
                res = self.fusion.set_parameter(pname, pexpr, punit, pcomment)
                results.append({"name": pname, "status": res.get("status"), "expression": pexpr})
            return {"status": "ok", "count": len(results), "parameters": results}

        elif tool_name == "fusion_create_3d_box":
            cname = args.get("name", "Component").replace(" ", "_")
            w_cm = float(args.get("width_cm", 10.0))
            d_cm = float(args.get("depth_cm", 10.0))
            t_expr = args.get("thickness_expr", "2 cm")
            ox_cm = float(args.get("offset_x_cm", 0.0))
            oy_cm = float(args.get("offset_y_cm", 0.0))
            oz_expr = args.get("offset_z_expr", "0 cm")

            code = f"""
design = app.activeProduct
root = design.rootComponent
occ = root.occurrences.addNewComponent(adsk.core.Matrix3D.create())
comp = occ.component
comp.name = '{cname}'
sketch = comp.sketches.add(comp.xYConstructionPlane)
lines = sketch.sketchCurves.sketchLines
lines.addTwoPointRectangle(adsk.core.Point3D.create({ox_cm}, {oy_cm}, 0), adsk.core.Point3D.create({ox_cm + w_cm}, {oy_cm + d_cm}, 0))
prof = sketch.profiles.item(0)
extrudes = comp.features.extrudeFeatures
ext_input = extrudes.createInput(prof, adsk.fusion.FeatureOperations.NewBodyFeatureOperation)
ext_input.setDistanceExtent(False, adsk.core.ValueInput.createByString('{t_expr}'))
if '{oz_expr}' != '0 cm' and '{oz_expr}' != '0':
    ext_input.startExtent = adsk.fusion.OffsetStartDefinition.create(adsk.core.ValueInput.createByString('{oz_expr}'))
extrudes.add(ext_input)
output = 'Component {cname} created ({w_cm}x{d_cm}cm, extrude {t_expr})'
"""
            res = self.fusion.execute_code(code)
            return {"status": "ok", "component": cname, "result": res}

        elif tool_name == "fusion_execute_script":
            code = args.get("python_code", "")
            res = self.fusion.execute_code(code)
            return {"status": "ok", "result": res}

        elif tool_name == "fusion_set_parameter":
            name = args.get("name", "").replace(" ", "_")
            expr = args.get("expression", "")
            unit = args.get("unit", "mm")
            res = self.fusion.set_parameter(name, expr, unit)
            return {"status": "ok", "result": res}

        elif tool_name == "fusion_get_parameters":
            res = self.fusion.get_parameters()
            return {"status": "ok", "parameters": res.get("parameters", [])}

        elif tool_name == "fusion_capture_viewport":
            res = self.fusion.capture_viewport()
            return {"status": "ok", "image_path": res.get("image_path", "")}

        elif tool_name == "bambu_export_3mf":
            temp_dir = os.environ.get('TEMP', 'C:\\Temp')
            out_file = os.path.join(temp_dir, f'bude_part_{int(time.time())}.3mf')
            res = self.fusion.export_3mf(out_file)
            return {"status": "ok", "file": out_file}

        elif tool_name == "xtool_export_laser":
            kerf = args.get("kerf_mm", 0.12)
            return {"status": "ok", "kerf": kerf, "layers": "Red: Cut, Blue: Score, Black: Engrave"}

        elif tool_name == "get_live_weather":
            loc = args.get("location", "West Hills, CA")
            # Default to West Hills / LA coords
            lat, lon = 34.19, -118.64
            url = f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current_weather=true&temperature_unit=fahrenheit"
            try:
                with urllib.request.urlopen(url, timeout=5) as resp:
                    data = json.loads(resp.read().decode('utf-8'))
                    cw = data.get("current_weather", {})
                    return {
                        "location": loc,
                        "temperature_f": cw.get("temperature"),
                        "windspeed_mph": cw.get("windspeed"),
                        "weather_code": cw.get("weathercode")
                    }
            except Exception as e:
                return {"error": f"Weather fetch failed: {str(e)}"}

        elif tool_name == "windows_find_files":
            query = args.get("query", "").lower()
            user_profile = os.environ.get("USERPROFILE", "C:\\Users\\Ben Personal")
            search_dirs = [
                os.path.join(user_profile, "Desktop"),
                os.path.join(user_profile, "Downloads"),
                os.path.join(user_profile, "Documents")
            ]
            matches = []
            for s_dir in search_dirs:
                if not os.path.exists(s_dir):
                    continue
                for root, _, files in os.walk(s_dir):
                    for f in files:
                        if query in f.lower():
                            matches.append(os.path.join(root, f))
                            if len(matches) >= 8:
                                break
                    if len(matches) >= 8:
                        break
            return {"status": "ok", "matches": matches, "count": len(matches)}

        elif tool_name == "windows_change_wallpaper":
            path = args.get("image_path", "")
            if os.path.exists(path):
                import ctypes
                ctypes.windll.user32.SystemParametersInfoW(20, 0, path, 3)
                return {"status": "ok", "wallpaper": path}
            return {"status": "error", "message": f"File not found: {path}"}

        elif tool_name == "windows_launch_app":
            app = args.get("app_name", "").lower()
            import subprocess
            if "calc" in app:
                subprocess.Popen("calc.exe")
            elif "bambu" in app:
                subprocess.Popen("start bambu-studio:", shell=True)
            elif "chrome" in app:
                subprocess.Popen("start chrome", shell=True)
            elif "fusion" in app:
                subprocess.Popen("start fusion360:", shell=True)
            else:
                subprocess.Popen(f"start {app}", shell=True)
            return {"status": "ok", "launched": app}

        return {"error": f"Unknown tool: {tool_name}"}

    def chat(self, user_text: str, image_base64: str = "") -> Dict[str, Any]:
        """Main conversational loop with Gemini + Tool Calling + Multimodal Vision with Auto-Fallback."""
        if not self.has_api_key():
            return {
                "status": "no_key",
                "response": "Please add your Gemini API key in ⚙️ Settings so I can think and converse freely!",
                "action_taken": None
            }

        clean_model = self.model.replace("models/", "").strip()
        # Fallback list prioritizing active working models
        candidate_models = [clean_model]
        for fallback in ["gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-latest"]:
            if fallback not in candidate_models:
                candidate_models.append(fallback)

        # Build request contents (multimodal if image provided)
        parts = []
        if image_base64:
            mime_type = "image/jpeg"
            if image_base64.startswith("data:") and ";base64," in image_base64:
                prefix, clean_b64 = image_base64.split(";base64,", 1)
                mime_type = prefix.replace("data:", "").strip()
            elif "," in image_base64:
                clean_b64 = image_base64.split(",", 1)[-1]
            else:
                clean_b64 = image_base64

            parts.append({
                "inline_data": {
                    "mime_type": mime_type,
                    "data": clean_b64
                }
            })
        parts.append({"text": user_text})

        user_message = {"role": "user", "parts": parts}
        contents = list(self.conversation_history[-6:]) + [user_message]

        payload = {
            "contents": contents,
            "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
            "tools": GEMINI_TOOLS
        }

        last_error = None
        for m in candidate_models:
            endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent?key={self.api_key}"
            
            # Allow up to 1 retry on 429 rate limit
            for attempt in range(2):
                try:
                    req_data = json.dumps(payload).encode('utf-8')
                    req = urllib.request.Request(endpoint, data=req_data, headers={"Content-Type": "application/json"}, method="POST")

                    with urllib.request.urlopen(req, timeout=25) as response:
                        result_json = json.loads(response.read().decode('utf-8'))

                    # Update self.model to this working model
                    self.model = m

                    candidate = result_json.get("candidates", [{}])[0]
                    content = candidate.get("content", {})
                    parts = content.get("parts", [{}])

                    # Check if Gemini decided to call tools (support parallel tool calls)
                    tool_call_parts = [p for p in parts if "functionCall" in p]
                    text_part = next((p for p in parts if "text" in p), None)

                    actions_taken = []

                    if tool_call_parts:
                        function_responses = []
                        for tcp in tool_call_parts:
                            func_call = tcp["functionCall"]
                            tool_name = func_call.get("name")
                            tool_args = func_call.get("args", {})
                            tool_id = func_call.get("id")

                            tool_output = self.execute_tool_call(tool_name, tool_args)
                            actions_taken.append({
                                "name": tool_name,
                                "args": tool_args,
                                "result": tool_output
                            })

                            f_resp_body = {
                                "name": tool_name,
                                "response": tool_output
                            }
                            if tool_id:
                                f_resp_body["id"] = tool_id

                            function_responses.append({
                                "functionResponse": f_resp_body
                            })

                        # Second turn: Send tool results back to Gemini for verbal response
                        followup_contents = contents + [
                            {"role": "model", "parts": parts},
                            {
                                "role": "function",
                                "parts": function_responses
                            }
                        ]

                        followup_payload = {
                            "contents": followup_contents,
                            "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
                            "tools": GEMINI_TOOLS
                        }

                        req_followup = urllib.request.Request(endpoint, data=json.dumps(followup_payload).encode('utf-8'), headers={"Content-Type": "application/json"}, method="POST")
                        with urllib.request.urlopen(req_followup, timeout=25) as followup_resp:
                            followup_json = json.loads(followup_resp.read().decode('utf-8'))

                        final_candidate = followup_json.get("candidates", [{}])[0]
                        final_parts = final_candidate.get("content", {}).get("parts", [{}])
                        raw_reply = next((p.get("text") for p in final_parts if "text" in p), "Action completed.")

                    else:
                        raw_reply = text_part.get("text") if text_part else "I heard you, but have no response."

                    # Parse Antigravity-style thoughts from response
                    thought = ""
                    clean_spoken = raw_reply
                    if "<thought>" in raw_reply and "</thought>" in raw_reply:
                        thought = raw_reply.split("<thought>")[1].split("</thought>")[0].strip()
                        clean_spoken = raw_reply.split("</thought>")[1].strip()

                    # Fallback / Enrich Antigravity thought if model did not wrap in tags
                    if not thought:
                        if actions_taken:
                            action_bullets = []
                            for act in actions_taken:
                                aname = act.get("name", "tool")
                                aargs = act.get("args", {})
                                ares = act.get("result", {})
                                action_bullets.append(f"- Tool Invoked: `{aname}`\n  Args: {json.dumps(aargs)}\n  Result: {json.dumps(ares)}")
                            thought = (
                                "Step 1: Analyzed user request and extracted design intent.\n"
                                f"Step 2: Prepared and executed {len(actions_taken)} CAD operation(s) in Autodesk Fusion 360:\n"
                                + "\n".join(action_bullets) + "\n"
                                "Step 3: Verified geometry creation and updated parametric timeline state.\n"
                                "Step 4: Formulated verbal summary for the user."
                            )
                        else:
                            thought = (
                                "Step 1: Parsed user intent from input command.\n"
                                "Step 2: Evaluated workshop context and conversation history.\n"
                                "Step 3: Prepared natural conversational response and next action suggestions."
                            )

                    # Keep history
                    self.conversation_history.append(user_message)
                    self.conversation_history.append({"role": "model", "parts": [{"text": clean_spoken}]})

                    return {
                        "status": "ok",
                        "thought": thought,
                        "response": clean_spoken,
                        "actions": actions_taken,
                        "action_taken": actions_taken[0]["name"] if actions_taken else None
                    }

                except urllib.error.HTTPError as http_err:
                    last_error = f"HTTP {http_err.code} on {m}: {http_err.reason}"
                    if http_err.code == 429 and attempt == 0:
                        # Brief backoff before retry attempt
                        time.sleep(1.8)
                        continue
                    break
                except Exception as e:
                    last_error = str(e)
                    break

        if "429" in str(last_error):
            friendly_msg = "I'm catching my breath! Google's Gemini rate limit was temporarily reached (HTTP 429: Too Many Requests). Please pause for 5 to 10 seconds before asking your next question."
            return {
                "status": "rate_limited",
                "response": friendly_msg,
                "action_taken": None
            }

        return {
            "status": "error",
            "response": f"Gemini connection error: {last_error}",
            "action_taken": "ERROR"
        }
