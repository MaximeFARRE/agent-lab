#!/usr/bin/env python3
"""Check synthetic-only cancellation and crash reconciliation."""
import json
import os
from pathlib import Path
import signal
import subprocess
import time
import urllib.request

project = Path(__file__).resolve().parents[2]
root = project / '.local/rpc-p0'
runner = project / 'scripts/p0/pi-rpc-smoke.py'
env = {'PATH': '/usr/bin:/bin:/opt/homebrew/bin', 'HOME': str(root / 'home'),
       'OLLAMA_MODELS': str(Path.home() / '.ollama/models'),
       'OLLAMA_HOST': '127.0.0.1:19478', 'OLLAMA_NO_CLOUD': '1', 'OLLAMA_KEEP_ALIVE': '0'}


def alive(pid):
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False


server = subprocess.Popen(['/usr/bin/sandbox-exec', '-f', str(project / 'scripts/p0/server.sb'),
                           '/opt/homebrew/bin/ollama', 'serve'], env=env,
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(100):
        if server.poll() is not None:
            raise RuntimeError('Temporary Ollama server stopped')
        try:
            with urllib.request.urlopen('http://127.0.0.1:19478/', timeout=1):
                break
        except OSError:
            time.sleep(.1)
    else:
        raise RuntimeError('Temporary Ollama server did not become ready')
    for name, sig in [('cancel', signal.SIGTERM), ('crash', signal.SIGKILL)]:
        process = subprocess.Popen(['/usr/bin/python3', str(runner)], stdout=subprocess.DEVNULL)
        try:
            for _ in range(100):
                time.sleep(.1)
                if process.poll() is not None:
                    raise RuntimeError('Supervisor exited before interruption')
                state_path = root / 'state.json'
                if not state_path.exists():
                    continue
                state = json.loads(state_path.read_text())
                if state.get('status') == 'running':
                    break
            else:
                raise RuntimeError('Supervisor did not start')
            child = state['pid']
            time.sleep(1)
            process.send_signal(sig)
            process.wait(timeout=10)
            for _ in range(60):
                if not alive(child):
                    break
                time.sleep(.1)
            if alive(child):
                raise RuntimeError(f'Pi remained alive after {name}; inspect before continuing')
            if name == 'crash':
                subprocess.run(['/usr/bin/python3', str(runner), 'reconcile'], check=True)
            status = json.loads((root / 'state.json').read_text())['status']
            expected = 'cancelled' if name == 'cancel' else 'interrupted'
            if status != expected:
                raise RuntimeError(f'{name}: unexpected status {status}')
            print(f'{name}: {status}, Pi stopped')
        finally:
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=10)
finally:
    server.terminate()
    try:
        server.wait(timeout=10)
    except subprocess.TimeoutExpired:
        server.kill()
        server.wait()
