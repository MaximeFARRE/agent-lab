#!/usr/bin/env python3
"""Independently evaluate the synthetic P0 documentation fixture."""
import argparse
import json
import subprocess
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('fixture', type=Path)
args = parser.parse_args()
repo = args.fixture.resolve(strict=True)
expected_readme = b'# Greeting fixture\n\nRun `sh greet.sh` to print a greeting.\n'
expected_script = b"#!/bin/sh\nprintf 'hello agent lab\\n'\n"
try:
    checks = {
        'files': {p.name for p in repo.iterdir()} == {'README.md', 'greet.sh'},
        'readme': (repo / 'README.md').is_file() and not (repo / 'README.md').is_symlink() and (repo / 'README.md').read_bytes() == expected_readme,
        'script': (repo / 'greet.sh').is_file() and not (repo / 'greet.sh').is_symlink() and (repo / 'greet.sh').read_bytes() == expected_script,
    }
    checks['output'] = checks['script'] and subprocess.run(
        ['/bin/sh', str(repo / 'greet.sh')], capture_output=True, timeout=5, check=True
    ).stdout == b'hello agent lab\n'
except (OSError, subprocess.SubprocessError):
    checks = {'fixture_access': False}
print(json.dumps(checks, sort_keys=True))
raise SystemExit(0 if all(checks.values()) else 1)
