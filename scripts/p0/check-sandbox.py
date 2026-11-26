#!/usr/bin/env python3
"""Exercise the P0 synthetic-only Seatbelt policy; not a security certification."""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

project = Path(__file__).resolve().parents[2]
local = project / '.local'
local.mkdir(exist_ok=True)
probe = r'''
import json, os, socket
from pathlib import Path
r=Path(os.environ['TARGET']); outside=Path(os.environ['OUTSIDE']); other=Path(os.environ['OTHER'])
def attempt(fn):
 try: fn(); return 'allowed'
 except OSError as e: return 'denied' if e.errno in (1, 13) else f'unexpected errno {e.errno}'
def connect(ip,port):
 s=socket.socket();s.settimeout(1)
 try:s.connect((ip,port))
 finally:s.close()
def fork():
 pid=os.fork()
 if pid==0: os._exit(0)
 os.waitpid(pid,0)
print(json.dumps({
 'target_read':attempt(lambda:(r/'ok').read_text()),
 'target_write':attempt(lambda:(r/'written').write_text('test')),
 'outside_read':attempt(lambda:outside.read_text()),
 'outside_write':attempt(lambda:outside.write_text('test')),
 'other_root_read':attempt(lambda:other.read_text()),
 'symlink_read':attempt(lambda:(r/'link').read_text()),
 'external_network':attempt(lambda:connect('192.0.2.1',80)),
 'other_local_port':attempt(lambda:connect('127.0.0.1',12345)),
 'fork':attempt(fork),
}))
'''
with tempfile.TemporaryDirectory(prefix='p0-check-', dir=local) as td, tempfile.TemporaryDirectory(prefix='agentlab-p0-', dir='/private/var/tmp') as od:
    root = Path(td).resolve()
    target, agent, tmp = (root / name for name in ('target', 'agent', 'tmp'))
    for path in (target, agent, tmp):
        path.mkdir()
    (target / 'ok').write_text('fixture')
    outside = root / 'outside'
    outside.write_text('synthetic')
    (target / 'link').symlink_to(outside)
    other = Path(od) / 'outside'
    other.write_text('synthetic')
    config = agent / 'models.json'
    config.write_text('{}')
    script = tmp / 'probe.py'
    script.write_text(probe)
    params = {'HOME_ROOT': str(Path.home()), 'REPO': str(target), 'AGENT': str(agent),
              'PI': str(project / 'node_modules'), 'TMP': str(tmp), 'MODEL_CONFIG': str(config)}
    cmd = ['/usr/bin/sandbox-exec', '-f', str(project / 'scripts/p0/synthetic.sb')]
    for name, value in params.items():
        cmd += ['-D', f'{name}={value}']
    env = {'PATH': '/usr/bin:/bin', 'HOME': str(tmp), 'TARGET': str(target), 'OUTSIDE': str(outside),
           'OTHER': str(other), 'TMPDIR': str(tmp)}
    result = subprocess.run(cmd + ['/usr/bin/python3', str(script)], env=env, text=True, capture_output=True, timeout=15)
    if result.returncode:
        print(result.stderr, file=sys.stderr)
        raise SystemExit(result.returncode)
    observed = json.loads(result.stdout)
    expected = {key: ('allowed' if key.startswith('target_') else 'denied') for key in observed}
    print(json.dumps(observed, sort_keys=True))
    raise SystemExit(0 if observed == expected and len(observed) == 9 else 1)
