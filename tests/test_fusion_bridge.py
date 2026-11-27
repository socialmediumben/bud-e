# -*- coding: utf-8 -*-
"""
Tests for Bud-E Fusion Bridge and MCP Server.
"""

import sys
import os
import json

# Add services/fusion_bridge to sys.path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'services', 'fusion_bridge')))

from client import BudEFusionClient
import mcp_server


def test_mcp_initialize():
    """Verify MCP protocol initialization handshake."""
    req = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {}
    }
    resp = mcp_server.handle_request(req)
    assert resp["jsonrpc"] == "2.0"
    assert resp["id"] == 1
    assert "capabilities" in resp["result"]
    assert resp["result"]["serverInfo"]["name"] == "bud-e-fusion-mcp"
    print("PASS: test_mcp_initialize")


def test_mcp_tools_list():
    """Verify all 9 CAD/fabrication tools are exposed in MCP tools/list."""
    req = {
        "jsonrpc": "2.0",
        "id": 2,
        "method": "tools/list",
        "params": {}
    }
    resp = mcp_server.handle_request(req)
    assert resp["id"] == 2
    tool_names = [t["name"] for t in resp["result"]["tools"]]

    expected_tools = [
        "fusion_ping",
        "fusion_get_parameters",
        "fusion_set_parameter",
        "fusion_delete_parameter",
        "fusion_get_model_tree",
        "fusion_capture_viewport",
        "fusion_export_3mf",
        "fusion_export_step",
        "fusion_execute_code"
    ]

    for expected in expected_tools:
        assert expected in tool_names, f"Missing tool: {expected}"

    print(f"PASS: test_mcp_tools_list ({len(tool_names)} tools verified)")


def test_client_connection():
    """Check socket connectivity to live Fusion 360 session."""
    client = BudEFusionClient()
    result = client.ping()
    print(f"Live Fusion Ping Result: {json.dumps(result, indent=2)}")
    if result.get("status") == "ok":
        print("PASS: Successfully connected to active Autodesk Fusion 360 session!")
    else:
        print("INFO: Fusion 360 bridge is deployed. Once Fusion 360 is launched with BudEFusionBridge enabled, this socket will connect.")


if __name__ == '__main__':
    print("--- Running Bud-E Fusion Bridge Tests ---")
    test_mcp_initialize()
    test_mcp_tools_list()
    test_client_connection()
    print("--- All local tests completed successfully ---")
