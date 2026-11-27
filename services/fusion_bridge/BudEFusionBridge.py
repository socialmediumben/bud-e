# -*- coding: utf-8 -*-
"""
Bud-E Fusion Bridge Add-In for Autodesk Fusion 360
Connects Autodesk Fusion 360 to the Bud-E Cybernetic Workshop Assistant and AI Agents via MCP.
Runs a thread-safe socket server on 127.0.0.1:49152 utilizing Fusion's CustomEvent mechanism.
"""

import adsk.core
import adsk.fusion
import traceback
import socket
import threading
import json
import io
import sys
import os
import time

HOST = '0.0.0.0'
PORT = 49152
CUSTOM_EVENT_ID = 'BudEFusionBridgeEvent_v1'

# Global references to keep objects alive
app = None
ui = None
server_thread = None
server_running = False
server_socket = None
custom_event = None
event_handler = None

# Thread-safe request/response queues
request_queue = {}
request_lock = threading.Lock()


class BridgeCustomEventHandler(adsk.core.CustomEventHandler):
    def __init__(self):
        super().__init__()

    def notify(self, args):
        """Executed on Fusion 360's main UI thread."""
        try:
            req_id = args.additionalInfo
            with request_lock:
                req_data = request_queue.get(req_id)

            if not req_data:
                return

            action = req_data.get('action')
            params = req_data.get('params', {})

            # Execute action on main thread
            result = dispatch_action(action, params)

            # Store response and notify waiting socket worker
            with request_lock:
                if req_id in request_queue:
                    request_queue[req_id]['response'] = result
                    request_queue[req_id]['event'].set()

        except Exception as e:
            err = traceback.format_exc()
            with request_lock:
                if req_id in request_queue:
                    request_queue[req_id]['response'] = {'status': 'error', 'error': str(e), 'trace': err}
                    request_queue[req_id]['event'].set()


def dispatch_action(action, params):
    """Dispatches the action to specific Fusion API methods (running on main thread)."""
    global app
    if not app:
        app = adsk.core.Application.get()

    product = app.activeProduct
    design = adsk.fusion.Design.cast(product)

    if action == 'ping':
        doc_name = app.activeDocument.name if app.activeDocument else 'No active document'
        return {
            'status': 'ok',
            'app': 'Autodesk Fusion 360',
            'version': app.version,
            'active_document': doc_name,
            'has_design': design is not None
        }

    if not design:
        return {'status': 'error', 'error': 'No active Fusion Design workspace open.'}

    if action == 'get_parameters':
        param_list = []
        user_params = design.userParameters
        for i in range(user_params.count):
            p = user_params.item(i)
            param_list.append({
                'name': p.name,
                'expression': p.expression,
                'value': p.value,
                'unit': p.unit,
                'comment': p.comment
            })
        return {'status': 'ok', 'parameters': param_list, 'count': len(param_list)}

    elif action == 'set_parameter':
        name = params.get('name')
        expr = params.get('expression')
        unit = params.get('unit', 'mm')
        comment = params.get('comment', 'Set by Bud-E')

        if not name or expr is None:
            return {'status': 'error', 'error': 'Both name and expression are required'}

        user_params = design.userParameters
        existing = user_params.itemByName(name)

        if existing:
            existing.expression = str(expr)
            if comment:
                existing.comment = comment
            return {'status': 'ok', 'action': 'updated', 'name': name, 'expression': existing.expression, 'value': existing.value}
        else:
            val_input = adsk.core.ValueInput.createByString(str(expr))
            new_param = user_params.add(name, val_input, unit, comment)
            return {'status': 'ok', 'action': 'created', 'name': name, 'expression': new_param.expression, 'value': new_param.value}

    elif action == 'delete_parameter':
        name = params.get('name')
        if not name:
            return {'status': 'error', 'error': 'name required'}
        existing = design.userParameters.itemByName(name)
        if existing:
            existing.deleteMe()
            return {'status': 'ok', 'deleted': name}
        return {'status': 'error', 'error': f'Parameter {name} not found'}

    elif action == 'get_model_tree':
        root = design.rootComponent
        bodies = [{'name': b.name, 'is_solid': b.isSolid, 'volume': b.volume} for b in root.bRepBodies]
        sketches = [{'name': s.name, 'is_valid': s.isValid, 'profiles_count': s.profiles.count} for s in root.sketches]
        occurrences = [{'name': occ.name} for occ in root.occurrences]
        timeline = design.timeline.count

        return {
            'status': 'ok',
            'root_name': root.name,
            'bodies': bodies,
            'sketches': sketches,
            'components': occurrences,
            'timeline_steps': timeline,
            'parameters_count': design.userParameters.count
        }

    elif action == 'capture_viewport':
        output_path = params.get('output_path')
        width = int(params.get('width', 1920))
        height = int(params.get('height', 1080))

        if not output_path:
            temp_dir = os.environ.get('TEMP', 'C:\\Temp')
            output_path = os.path.join(temp_dir, f'bude_viewport_{int(time.time())}.png')

        viewport = app.activeViewport
        success = viewport.saveAsImageFile(output_path, width, height)
        if success:
            return {'status': 'ok', 'image_path': output_path, 'width': width, 'height': height}
        else:
            return {'status': 'error', 'error': 'Viewport saveAsImageFile returned False'}

    elif action == 'export_3mf':
        output_path = params.get('output_path')
        if not output_path:
            return {'status': 'error', 'error': 'output_path required'}

        export_mgr = design.exportManager
        root = design.rootComponent
        options = export_mgr.createC3MFExportOptions(root, output_path)
        success = export_mgr.execute(options)
        return {'status': 'ok' if success else 'error', 'output_path': output_path}

    elif action == 'export_step':
        output_path = params.get('output_path')
        if not output_path:
            return {'status': 'error', 'error': 'output_path required'}

        export_mgr = design.exportManager
        root = design.rootComponent
        options = export_mgr.createSTEPExportOptions(output_path, root)
        success = export_mgr.execute(options)
        return {'status': 'ok' if success else 'error', 'output_path': output_path}

    elif action == 'execute_code':
        code_str = params.get('code')
        if not code_str:
            return {'status': 'error', 'error': 'code string required'}

        old_stdout = sys.stdout
        old_stderr = sys.stderr
        redirected_out = io.StringIO()
        redirected_err = io.StringIO()
        sys.stdout = redirected_out
        sys.stderr = redirected_err

        local_vars = {
            'app': app,
            'ui': app.userInterface,
            'design': design,
            'root': design.rootComponent,
            'adsk': adsk,
            'output': None
        }

        exec_error = None
        try:
            exec(code_str, globals(), local_vars)
        except Exception as e:
            exec_error = traceback.format_exc()
        finally:
            sys.stdout = old_stdout
            sys.stderr = old_stderr

        stdout_val = redirected_out.getvalue()
        stderr_val = redirected_err.getvalue()

        if exec_error:
            return {
                'status': 'error',
                'error': exec_error,
                'stdout': stdout_val,
                'stderr': stderr_val
            }
        else:
            return {
                'status': 'ok',
                'stdout': stdout_val,
                'stderr': stderr_val,
                'output_var': str(local_vars.get('output')) if local_vars.get('output') is not None else None
            }

    else:
        return {'status': 'error', 'error': f'Unknown action: {action}'}


def client_handler(conn, addr):
    """Handles an individual socket client in a background thread."""
    buffer = ""
    try:
        while server_running:
            data = conn.recv(8192)
            if not data:
                break
            buffer += data.decode('utf-8')

            while '\n' in buffer:
                line, buffer = buffer.split('\n', 1)
                line = line.strip()
                if not line:
                    continue

                try:
                    req_obj = json.loads(line)
                except Exception as parse_err:
                    err_resp = json.dumps({'status': 'error', 'error': f'Invalid JSON: {str(parse_err)}'}) + '\n'
                    conn.sendall(err_resp.encode('utf-8'))
                    continue

                req_id = req_obj.get('id', f'req_{time.time()}')
                wait_event = threading.Event()

                with request_lock:
                    request_queue[req_id] = {
                        'action': req_obj.get('action'),
                        'params': req_obj.get('params', {}),
                        'event': wait_event,
                        'response': None
                    }

                # Trigger main thread event
                if app:
                    app.fireCustomEvent(CUSTOM_EVENT_ID, req_id)
                else:
                    with request_lock:
                        request_queue[req_id]['response'] = {'status': 'error', 'error': 'Fusion application object unavailable'}
                        wait_event.set()

                # Wait for main thread to finish execution (timeout 30s)
                completed = wait_event.wait(timeout=30.0)

                with request_lock:
                    resp_data = request_queue.pop(req_id, {}).get('response', None)

                if not completed or resp_data is None:
                    resp_data = {'status': 'error', 'error': 'Execution timed out waiting for Fusion 360 main thread.'}

                resp_str = json.dumps(resp_data) + '\n'
                conn.sendall(resp_str.encode('utf-8'))

    except Exception:
        pass
    finally:
        try:
            conn.close()
        except:
            pass


def socket_server_loop():
    """Background listener loop."""
    global server_socket, server_running
    server_socket = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server_socket.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)

    try:
        server_socket.bind((HOST, PORT))
        server_socket.listen(5)
        server_socket.settimeout(1.0)
    except Exception as e:
        if ui:
            ui.messageBox(f'Bud-E Bridge Socket Bind Failed on {HOST}:{PORT}:\n{traceback.format_exc()}')
        return

    while server_running:
        try:
            conn, addr = server_socket.accept()
            t = threading.Thread(target=client_handler, args=(conn, addr), daemon=True)
            t.start()
        except socket.timeout:
            continue
        except Exception:
            break


def run(context):
    """Entry point when Add-In starts in Fusion 360."""
    global app, ui, server_thread, server_running, custom_event, event_handler
    try:
        app = adsk.core.Application.get()
        ui = app.userInterface

        # Register Custom Event for thread-safe main thread dispatch
        custom_event = app.registerCustomEvent(CUSTOM_EVENT_ID)
        event_handler = BridgeCustomEventHandler()
        custom_event.add(event_handler)

        # Start socket server thread
        server_running = True
        server_thread = threading.Thread(target=socket_server_loop, daemon=True)
        server_thread.start()

        if ui:
            # Auto-dismiss or notify non-intrusively in status bar / palette
            print(f'[Bud-E] Fusion Bridge Add-In running on {HOST}:{PORT}')

    except:
        if ui:
            ui.messageBox('Bud-E Bridge failed to start:\n{}'.format(traceback.format_exc()))


def stop(context):
    """Cleanup when Add-In stops."""
    global server_running, server_socket, custom_event, event_handler
    try:
        server_running = False
        if server_socket:
            try:
                server_socket.close()
            except:
                pass

        if custom_event and event_handler:
            custom_event.remove(event_handler)
            if app:
                app.unregisterCustomEvent(CUSTOM_EVENT_ID)

        print('[Bud-E] Fusion Bridge Add-In stopped.')
    except:
        pass
