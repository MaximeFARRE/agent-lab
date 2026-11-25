#!/usr/bin/env python3
"""Run one synthetic P0 document test; never target a user project."""
import os
import pathlib
import subprocess
import time
import urllib.request

project = pathlib.Path(__file__).resolve().parents[2]
root = (project / '.local/rpc-p0').resolve()
repo = root / 'repo'
if repo.is_symlink() or not repo.is_dir():
    raise SystemExit('Create the synthetic .local/rpc-p0/repo fixture first.')
expected = '# Greeting fixture\n\nRun `sh hello.sh` to print a greeting.\n'
if (repo / 'README.md').is_symlink() or (repo / 'README.md').read_text() != expected:
    raise SystemExit('Fixture README is not the expected uncorrected synthetic file.')
env = {'PATH': '/usr/bin:/bin:/opt/homebrew/bin', 'HOME': str(root / 'home'),
       'OLLAMA_MODELS': str(pathlib.Path.home() / '.ollama/models'),
       'OLLAMA_HOST': '127.0.0.1:19478', 'OLLAMA_NO_CLOUD': '1', 'OLLAMA_KEEP_ALIVE': '0'}
server = subprocess.Popen(['/usr/bin/sandbox-exec', '-f', str(project / 'scripts/p0/server.sb'),
                           '/opt/homebrew/bin/ollama', 'serve'], env=env,
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(100):
        if server.poll() is not None:
            raise RuntimeError('Temporary Ollama server stopped before becoming ready')
        try:
            with urllib.request.urlopen('http://127.0.0.1:19478/', timeout=1):
                break
        except OSError:
            time.sleep(.1)
    else:
        raise RuntimeError('Temporary Ollama server did not become ready')
    runner = subprocess.run(['/usr/bin/python3', str(project / 'scripts/p0/pi-rpc-smoke.py')], timeout=200)
    if runner.returncode:
        raise SystemExit(f'Pi RPC prototype failed: {runner.returncode}')
    evaluator = subprocess.run(['/usr/bin/python3', str(project / 'scripts/evaluate-p0-documentation.py'), str(repo)])
    raise SystemExit(evaluator.returncode)
finally:
    server.terminate()
    try:
        server.wait(timeout=10)
    except subprocess.TimeoutExpired:
        server.kill()
        server.wait()
