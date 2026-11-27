# -*- coding: utf-8 -*-
"""
Bud-E Fusion Bridge Client
Python client for communicating with Autodesk Fusion 360 over local TCP socket.
"""

import socket
import json
import time
import os
from typing import Dict, Any, Optional, List

DEFAULT_HOST = os.environ.get('BUDE_FUSION_HOST', '127.0.0.1')
DEFAULT_PORT = int(os.environ.get('BUDE_FUSION_PORT', '49152'))


class BudEFusionClient:
    """Client for Bud-E Fusion 360 Bridge."""

    def __init__(self, host: str = DEFAULT_HOST, port: int = PORT if 'PORT' in globals() else DEFAULT_PORT, timeout: float = 30.0):
        self.host = host
        self.port = port
        self.timeout = timeout

    def _send_request(self, action: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Send a JSON request to the Fusion 360 Add-In socket server."""
        payload = {
            'id': f'req_{int(time.time() * 1000)}',
            'action': action,
            'params': params or {}
        }
        msg = json.dumps(payload) + '\n'

        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(self.timeout)
        try:
            sock.connect((self.host, self.port))
            sock.sendall(msg.encode('utf-8'))

            buffer = ""
            while '\n' not in buffer:
                chunk = sock.recv(8192)
                if not chunk:
                    break
                buffer += chunk.decode('utf-8')

            if not buffer:
                return {'status': 'error', 'error': 'No response received from Fusion 360 bridge.'}

            line = buffer.split('\n', 1)[0].strip()
            return json.loads(line)

        except ConnectionRefusedError:
            return {
                'status': 'error',
                'error': f'Could not connect to Fusion 360 at {self.host}:{self.port}. Is Fusion 360 open and the BudEFusionBridge Add-In running?'
            }
        except Exception as e:
            return {'status': 'error', 'error': str(e)}
        finally:
            try:
                sock.close()
            except:
                pass

    def ping(self) -> Dict[str, Any]:
        """Check if Fusion 360 and the bridge are running."""
        return self._send_request('ping')

    def get_parameters(self) -> Dict[str, Any]:
        """Get all user parameters from the active Fusion 360 design."""
        return self._send_request('get_parameters')

    def set_parameter(self, name: str, expression: str, unit: str = 'mm', comment: str = 'Bud-E') -> Dict[str, Any]:
        """Update or create a user parameter in the active design."""
        return self._send_request('set_parameter', {
            'name': name,
            'expression': expression,
            'unit': unit,
            'comment': comment
        })

    def delete_parameter(self, name: str) -> Dict[str, Any]:
        """Delete a user parameter by name."""
        return self._send_request('delete_parameter', {'name': name})

    def get_model_tree(self) -> Dict[str, Any]:
        """Inspect the active document components, bodies, sketches, and timeline."""
        return self._send_request('get_model_tree')

    def capture_viewport(self, output_path: Optional[str] = None, width: int = 1920, height: int = 1080) -> Dict[str, Any]:
        """Capture screenshot of the active Fusion 360 viewport."""
        return self._send_request('capture_viewport', {
            'output_path': output_path,
            'width': width,
            'height': height
        })

    def export_3mf(self, output_path: str) -> Dict[str, Any]:
        """Export active model to 3MF for Bambu Studio."""
        return self._send_request('export_3mf', {'output_path': output_path})

    def export_step(self, output_path: str) -> Dict[str, Any]:
        """Export active model to STEP format."""
        return self._send_request('export_step', {'output_path': output_path})

    def execute_code(self, code: str) -> Dict[str, Any]:
        """Execute arbitrary adsk.fusion Python code in Fusion 360's main thread."""
        return self._send_request('execute_code', {'code': code})


if __name__ == '__main__':
    client = BudEFusionClient()
    print("Testing connection to Fusion 360...")
    print(client.ping())
