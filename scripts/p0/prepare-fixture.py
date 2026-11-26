#!/usr/bin/env python3
"""Create the local P0 fixture without overwriting existing work."""
import json
from shutil import copyfile
from pathlib import Path

project = Path(__file__).resolve().parents[2]
root = project / '.local/rpc-p0'
root.mkdir(parents=True, exist_ok=False)
for name in ('repo', 'agent', 'tmp', 'home'):
    (root / name).mkdir()
for name in ('README.md', 'greet.sh'):
    copyfile(project / 'fixtures/greeting' / name, root / 'repo' / name)
config = {'providers': {'local': {'baseUrl': 'http://127.0.0.1:19478/v1',
          'api': 'openai-completions', 'apiKey': 'local',
          'models': [{'id': 'qwen3.5:4b', 'contextWindow': 8192,
                      'maxTokens': 1024, 'reasoning': False}]}}}
(root / 'agent/models.json').write_text(json.dumps(config))
print(f'Synthetic fixture created: {root}')
