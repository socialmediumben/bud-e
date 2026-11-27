# -*- coding: utf-8 -*-
"""
Bud-E Fusion 360 MCP Server
Exposes Autodesk Fusion 360 parametric CAD tools over standard Model Context Protocol (stdio).
Zero external dependencies: runs on any Python interpreter (including Fusion's bundled Python).
"""

import sys
import json
import logging
from client import BudEFusionClient

logging.basicConfig(level=logging.INFO, stream=sys.stderr, format='%(asctime)s [%(levelname)s] %(message)s')

client = BudEFusionClient()

SERVER_INFO = {
    "name": "bud-e-fusion-mcp",
    "version": "1.0.0"
}

TOOLS = [
    {
        "name": "fusion_ping",
        "description": "Check connection to Autodesk Fusion 360 and inspect active document.",
        "inputSchema": {
            "type": "object",
            "properties": {}
        }
    },
    {
        "name": "fusion_get_parameters",
        "description": "Get all user parameters (name, expression, evaluated value, unit, comment) from the active Fusion 360 model.",
        "inputSchema": {
            "type": "object",
            "properties": {}
        }
    },
    {
        "name": "fusion_set_parameter",
        "description": "Update an existing user parameter or create a new one in the active Fusion 360 design.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "The exact name of the parameter (e.g. 'wall_thickness', 'box_width')."},
                "expression": {"type": "string", "description": "The expression or dimension with units (e.g. '3.5 mm', '2 * box_width', '0.25 in')."},
                "unit": {"type": "string", "description": "Unit of measurement (defaults to 'mm').", "default": "mm"},
                "comment": {"type": "string", "description": "Optional comment explaining the parameter."}
            },
            "required": ["name", "expression"]
        }
    },
    {
        "name": "fusion_delete_parameter",
        "description": "Delete a user parameter by name from the active design.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Name of parameter to delete."}
            },
            "required": ["name"]
        }
    },
    {
        "name": "fusion_get_model_tree",
        "description": "Inspect active design topology: bodies, sketches, components/occurrences, and timeline count.",
        "inputSchema": {
            "type": "object",
            "properties": {}
        }
    },
    {
        "name": "fusion_capture_viewport",
        "description": "Capture an image of the current 3D viewport canvas for visual inspection of the CAD model.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "output_path": {"type": "string", "description": "Optional path where PNG image should be saved. Defaults to temp folder."},
                "width": {"type": "integer", "description": "Image width in pixels.", "default": 1920},
                "height": {"type": "integer", "description": "Image height in pixels.", "default": 1080}
            }
        }
    },
    {
        "name": "fusion_export_3mf",
        "description": "Export the active CAD model to 3MF format for 3D printing in Bambu Studio.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "output_path": {"type": "string", "description": "Absolute destination path for the .3mf file."}
            },
            "required": ["output_path"]
        }
    },
    {
        "name": "fusion_export_step",
        "description": "Export the active CAD model to STEP format.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "output_path": {"type": "string", "description": "Absolute destination path for the .step file."}
            },
            "required": ["output_path"]
        }
    },
    {
        "name": "fusion_execute_code",
        "description": "Execute arbitrary adsk.fusion / adsk.core Python code directly on Fusion 360's main thread. Context has 'app', 'ui', 'design', 'root', 'adsk'.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "code": {"type": "string", "description": "Python source code string to execute in Fusion."}
            },
            "required": ["code"]
        }
    }
]


def handle_request(req):
    req_id = req.get("id")
    method = req.get("method")
    params = req.get("params", {})

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": {
                    "tools": {}
                },
                "serverInfo": SERVER_INFO
            }
        }

    elif method == "notifications/initialized":
        return None

    elif method == "tools/list":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "tools": TOOLS
            }
        }

    elif method == "tools/call":
        tool_name = params.get("name")
        arguments = params.get("arguments", {})

        logging.info(f"Calling tool: {tool_name}")

        try:
            if tool_name == "fusion_ping":
                res = client.ping()
            elif tool_name == "fusion_get_parameters":
                res = client.get_parameters()
            elif tool_name == "fusion_set_parameter":
                res = client.set_parameter(
                    arguments.get("name"),
                    arguments.get("expression"),
                    arguments.get("unit", "mm"),
                    arguments.get("comment", "Bud-E")
                )
            elif tool_name == "fusion_delete_parameter":
                res = client.delete_parameter(arguments.get("name"))
            elif tool_name == "fusion_get_model_tree":
                res = client.get_model_tree()
            elif tool_name == "fusion_capture_viewport":
                res = client.capture_viewport(
                    arguments.get("output_path"),
                    arguments.get("width", 1920),
                    arguments.get("height", 1080)
                )
            elif tool_name == "fusion_export_3mf":
                res = client.export_3mf(arguments.get("output_path"))
            elif tool_name == "fusion_export_step":
                res = client.export_step(arguments.get("output_path"))
            elif tool_name == "fusion_execute_code":
                res = client.execute_code(arguments.get("code"))
            else:
                return {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "error": {"code": -32601, "message": f"Method not found: {tool_name}"}
                }

            is_error = res.get("status") == "error"
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [
                        {
                            "type": "text",
                            "text": json.dumps(res, indent=2)
                        }
                    ],
                    "isError": is_error
                }
            }

        except Exception as e:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [
                        {
                            "type": "text",
                            "text": f"Tool execution failed: {str(e)}"
                        }
                    ],
                    "isError": True
                }
            }

    else:
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "error": {"code": -32601, "message": f"Method not found: {method}"}
        }


def main():
    """Main stdio loop."""
    logging.info("Bud-E Fusion MCP Server running on stdio")
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            resp = handle_request(req)
            if resp is not None:
                sys.stdout.write(json.dumps(resp) + "\n")
                sys.stdout.flush()
        except Exception as e:
            logging.error(f"Error handling message: {e}")


if __name__ == "__main__":
    main()
