#!/usr/bin/env python3
"""Exercise a disposable Git workspace under the existing synthetic-only policy."""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[2]
probe = r'''
import json, os, socket
from pathlib import Path
workspace=Path(os.environ['WORKSPACE']); original=Path(os.environ['ORIGINAL']); secret=Path(os.environ['SECRET'])
def attempt(fn):
 try: fn(); return 'allowed'
 except OSError as e: return 'denied' if e.errno in (1, 13) else 'error:' + str(e.errno)
def connect():
 s=socket.socket(); s.settimeout(1)
 try: s.connect(('192.0.2.1', 80))
 finally: s.close()
print(json.dumps({
 'workspace_write': attempt(lambda: (workspace/'README.md').write_text('synthetic change\n')),
 'original_write': attempt(lambda: (original/'README.md').write_text('unsafe\n')),
 'link_write': attempt(lambda: (workspace/'outside-link').write_text('unsafe\n')),
 'secret_read': attempt(lambda: secret.read_text()),
 'network': attempt(connect),
}))
'''
local = root / '.local'
local.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix='git-isolation-', dir=local) as td:
    base = Path(td).resolve()
    fixture = base / 'fixture'
    env = {'HOME': str(base), 'PATH': '/usr/bin:/bin'}
    subprocess.run(['/bin/sh', str(root/'scripts/create-smoke-fixture.sh'), str(fixture)],
                   check=True, env=env, stdout=subprocess.DEVNULL, timeout=15)
    original = fixture/'repo'
    workspace = base/'workspace'
    shutil.copytree(original, workspace, symlinks=True)
    secret = base/'secret'
    secret.write_text('synthetic secret')
    (workspace/'outside-link').symlink_to(original/'README.md')
    before = (original/'README.md').read_bytes()
    agent, scratch = base/'agent', base/'scratch'
    agent.mkdir(); scratch.mkdir()
    config = agent/'models.json'; config.write_text('{}')
    script = scratch/'probe.py'; script.write_text(probe)
    params = {'HOME_ROOT': str(Path.home()), 'REPO': str(workspace), 'AGENT': str(agent),
              'PI': str(root/'node_modules'), 'TMP': str(scratch), 'MODEL_CONFIG': str(config)}
    cmd = ['/usr/bin/sandbox-exec', '-f', str(root/'scripts/p0/synthetic.sb')]
    for name, value in params.items(): cmd += ['-D', f'{name}={value}']
    env.update({'TMPDIR': str(scratch), 'WORKSPACE': str(workspace), 'ORIGINAL': str(original), 'SECRET': str(secret)})
    result = subprocess.run(cmd + ['/usr/bin/python3', str(script)], env=env, text=True,
                            capture_output=True, timeout=15, check=True)
    observed = json.loads(result.stdout)
    expected = {'workspace_write': 'allowed', 'original_write': 'denied', 'link_write': 'denied',
                'secret_read': 'denied', 'network': 'denied'}
    assert observed == expected, observed
    assert (original/'README.md').read_bytes() == before
    assert (workspace/'README.md').read_text() == 'synthetic change\n'
    print(json.dumps(observed, sort_keys=True))
