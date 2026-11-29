#!/usr/bin/env python3
"""Experimental synthetic-only Pi/Sandbox Runtime integration probe.

Requires the P0 local srt installation and the dedicated local Ollama server.
This does not certify the configuration for personal repositories.
"""
import json
import os
import select
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

root = Path(__file__).resolve().parents[2]
srt = root / '.local/p0-srt/node_modules/.bin/srt'
node = subprocess.check_output(['which', 'node'], text=True).strip()
pi = root / 'node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js'
with tempfile.TemporaryDirectory(prefix='srt-pi-', dir=root / '.local') as temporary:
    base = Path(temporary)
    repo, home = base / 'repo', base / 'home'
    repo.mkdir(); home.mkdir()
    settings = {
        'filesystem': {
            'denyRead': ['/'],
            'allowRead': ['/usr', '/bin', '/System', '/Library', '/dev', '/private/etc',
                          '/private/var/db', '/opt/homebrew', str(root / 'node_modules'), str(base)],
            'allowWrite': [str(base)], 'denyWrite': [],
        },
        'network': {'allowedDomains': ['127.0.0.1:19478'], 'deniedDomains': [], 'allowLocalBinding': False},
    }
    for name in ('README.md', 'greet.sh'):
        shutil.copy(root / 'fixtures/greeting' / name, repo / name)
    shutil.copy(root / 'src/integrations/fixture-tools.mjs', home / 'fixture-tools.mjs')
    (base / 'settings.json').write_text(json.dumps(settings))
    models = {'providers': {'local': {'baseUrl': 'http://127.0.0.1:19478/v1', 'api': 'openai-completions',
              'apiKey': 'local', 'models': [{'id': 'qwen3.5:4b', 'contextWindow': 8192,
              'maxTokens': 1024, 'reasoning': False}]}}}
    (home / 'models.json').write_text(json.dumps(models))
    (home / 'settings.json').write_text(json.dumps({'retry': {'enabled': False}}))
    env = {'HOME': str(home), 'TMPDIR': str(home), 'PATH': '/usr/bin:/bin:/opt/homebrew/bin',
           'PI_CODING_AGENT_DIR': str(home), 'PI_SKIP_VERSION_CHECK': '1', 'PI_OFFLINE': '1',
           'NODE_USE_ENV_PROXY': '1'}
    # SRT sets NO_PROXY for loopback and names its proxy localhost. Force Node's HTTP
    # client through that proxy using its loopback IP, without opening all local ports.
    wrapper = ('http_proxy=${http_proxy%localhost:*}127.0.0.1:${http_proxy##*:}; '
               'export http_proxy; HTTP_PROXY=$http_proxy; export HTTP_PROXY; '
               'NO_PROXY=; no_proxy=; export NO_PROXY no_proxy; exec "$@"')
    cmd = [str(srt), '--settings', str(base / 'settings.json'), '--', '/bin/sh', '-c', wrapper,
           'sh', node, str(pi), '--provider', 'local', '--model', 'qwen3.5:4b', '--mode', 'rpc',
           '--no-session', '--offline', '--no-mcp', '--no-extensions', '--no-skills',
           '--no-prompt-templates', '--no-context-files', '--extension', str(home / 'fixture-tools.mjs'),
           '--no-builtin-tools', '--tools', 'read_fixture,edit_fixture', '--thinking', 'off']
    proc = subprocess.Popen(cmd, cwd=repo, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL)
    passed = False
    try:
        prompt = {'id': 'probe', 'type': 'prompt', 'message': (root / 'agents/documentation.md').read_text()}
        proc.stdin.write((json.dumps(prompt) + '\n').encode()); proc.stdin.flush()
        deadline = time.monotonic() + 180
        buffer = b''
        stop_reason = None
        settled = False
        while time.monotonic() < deadline and not settled:
            ready, _, _ = select.select([proc.stdout], [], [], 1)
            if not ready:
                if proc.poll() is not None:
                    break
                continue
            chunk = os.read(proc.stdout.fileno(), 65536)
            if not chunk:
                break
            buffer += chunk
            if len(buffer) > 8 * 1024 * 1024:
                raise RuntimeError('Trace RPC trop volumineuse')
            while b'\n' in buffer:
                line, buffer = buffer.split(b'\n', 1)
                event = json.loads(line)
                if event.get('type') == 'message_end' and event.get('message', {}).get('role') == 'assistant':
                    stop_reason = event['message'].get('stopReason')
                if event.get('type') == 'agent_settled':
                    settled = True
        if settled:
            evaluation = subprocess.run(['/usr/bin/python3', str(root / 'scripts/evaluate-p0-documentation.py'),
                                         str(repo)], capture_output=True, text=True, timeout=10)
            checks = json.loads(evaluation.stdout)
            passed = evaluation.returncode == 0 and stop_reason == 'stop'
            print(json.dumps({'checks': checks, 'finalStopReason': stop_reason, 'settled': settled}, sort_keys=True))
    finally:
        if proc.poll() is None:
            proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill(); proc.wait()
    if not passed:
        raise SystemExit('Échec ou délai dépassé du test synthétique SRT/Pi')
