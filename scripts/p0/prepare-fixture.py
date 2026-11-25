#!/usr/bin/env python3
"""Create the local P0 fixture without overwriting existing work."""
import json
from pathlib import Path

project = Path(__file__).resolve().parents[2]
root = project / '.local/rpc-p0'
root.mkdir(parents=True, exist_ok=False)
for name in ('repo', 'agent', 'tmp', 'home'):
    (root / name).mkdir()
(root / 'repo/README.md').write_text('# Greeting fixture\n\nRun `sh hello.sh` to print a greeting.\n')
(root / 'repo/greet.sh').write_text("#!/bin/sh\nprintf 'hello agent lab\\n'\n")
config = {'providers': {'local': {'baseUrl': 'http://127.0.0.1:19478/v1',
          'api': 'openai-completions', 'apiKey': 'local',
          'models': [{'id': 'qwen3.5:4b', 'contextWindow': 8192,
                      'maxTokens': 1024, 'reasoning': False}]}}}
(root / 'agent/models.json').write_text(json.dumps(config))
print(f'Synthetic fixture created: {root}')
