#!/usr/bin/env python3
"""P0-only Pi RPC supervisor for the fixed synthetic documentation fixture."""
import fcntl
import json
import os
from pathlib import Path
import queue
import signal
import subprocess
import sys
import threading
import time

PROJECT = Path(__file__).resolve().parents[2]
ROOT = PROJECT / '.local/rpc-p0'
REPO = ROOT / 'repo'
STATE = ROOT / 'state.json'
EVENTS = ROOT / 'events.jsonl'
TOOLS = PROJECT / '.local/p0-tools'
AGENT = ROOT / 'agent'
TMP = ROOT / 'tmp'


def save(status, **details):
    temporary = STATE.with_suffix('.tmp')
    temporary.write_text(json.dumps({'status': status, **details}))
    os.replace(temporary, STATE)


def reconcile():
    if STATE.exists() and json.loads(STATE.read_text())['status'] == 'running':
        save('interrupted', reason='previous supervisor disappeared; effects require review')


def stop_group(process):
    try:
        os.killpg(process.pid, signal.SIGTERM)
    except ProcessLookupError:
        return
    except PermissionError:
        if process.poll() is None:
            raise
        return
    try:
        process.wait(timeout=3)
    except subprocess.TimeoutExpired:
        pass
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    except PermissionError:
        if process.poll() is None:
            raise
    if process.poll() is None:
        process.wait()


def check_fixture():
    if ROOT.is_symlink() or REPO.is_symlink() or not REPO.is_dir():
        raise RuntimeError('Synthetic fixture directory required')
    if {p.name for p in REPO.iterdir()} != {'README.md', 'greet.sh'}:
        raise RuntimeError('Unexpected fixture files')
    readme, script = REPO / 'README.md', REPO / 'greet.sh'
    if readme.is_symlink() or script.is_symlink():
        raise RuntimeError('Synthetic fixture files must not be symlinks')
    if script.read_bytes() != b"#!/bin/sh\nprintf 'hello agent lab\\n'\n":
        raise RuntimeError('Unexpected fixture script')
    if readme.read_bytes() not in (
        b'# Greeting fixture\n\nRun `sh hello.sh` to print a greeting.\n',
        b'# Greeting fixture\n\nRun `sh greet.sh` to print a greeting.\n',
    ):
        raise RuntimeError('Unexpected fixture README')


def run():
    check_fixture()
    reconcile()
    env = {'PATH': '/opt/homebrew/bin:/usr/bin:/bin', 'HOME': str(TMP),
           'TMPDIR': str(TMP), 'PI_CODING_AGENT_DIR': str(AGENT),
           'PI_OFFLINE': '1', 'LANG': 'en_US.UTF-8'}
    params = {'HOME_ROOT': str(Path.home()), 'REPO': str(REPO), 'AGENT': str(AGENT),
              'PI': str(TOOLS), 'TMP': str(TMP), 'MODEL_CONFIG': str(AGENT / 'models.json')}
    cmd = ['/usr/bin/sandbox-exec', '-f', str(Path(__file__).with_name('synthetic.sb'))]
    for name, value in params.items():
        cmd += ['-D', f'{name}={value}']
    cmd += [str(TOOLS / 'node_modules/.bin/pi'), '--provider', 'local', '--model', 'qwen3.5:4b',
            '--mode', 'rpc', '--no-session', '--offline', '--no-mcp', '--no-extensions',
            '--no-skills', '--no-prompt-templates', '--no-context-files', '--tools', 'read,edit',
            '--thinking', 'off']
    with (ROOT / 'stderr.txt').open('w') as errors:
        process = subprocess.Popen(cmd, cwd=REPO, env=env, stdin=subprocess.PIPE,
                                   stdout=subprocess.PIPE, stderr=errors, start_new_session=True,
                                   text=True, bufsize=1)
        save('running', pid=process.pid)
        lines = queue.Queue()

        def read_events():
            for line in process.stdout:
                lines.put(line)
            lines.put(None)

        threading.Thread(target=read_events, daemon=True).start()

        def interrupt(_signum, _frame):
            raise KeyboardInterrupt()

        signal.signal(signal.SIGTERM, interrupt)
        try:
            prompt = {'id': 'p0', 'type': 'prompt', 'message':
                      'Read README.md and greet.sh. Fix README.md so the documented shell command '
                      'actually runs the greeting script. Edit README.md only. Verify your change by reading README.md.'}
            process.stdin.write(json.dumps(prompt) + '\n')
            process.stdin.flush()
            deadline = time.monotonic() + 180
            settled = failed = False
            with EVENTS.open('w') as output:
                while time.monotonic() < deadline:
                    try:
                        line = lines.get(timeout=1)
                    except queue.Empty:
                        continue
                    if line is None:
                        break
                    output.write(line)
                    output.flush()
                    event = json.loads(line)
                    if event.get('type') == 'response' and event.get('success') is False:
                        failed = True
                    if event.get('type') == 'agent_settled':
                        settled = True
                        failed |= bool(event.get('aborted'))
                        break
            if not settled or failed:
                save('failed', reason='no successful settled event')
                return 1
            save('awaiting_evaluation')
            return 0
        except KeyboardInterrupt:
            save('cancelled')
            return 130
        finally:
            stop_group(process)


if __name__ == '__main__':
    with (ROOT / 'supervisor.lock').open('w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print('Another supervisor owns the run', file=sys.stderr)
            raise SystemExit(2)
        if len(sys.argv) > 1 and sys.argv[1] == 'reconcile':
            reconcile()
            print(STATE.read_text() if STATE.exists() else '{}')
        else:
            raise SystemExit(run())
