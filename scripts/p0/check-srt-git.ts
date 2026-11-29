import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { prepareProjectWorkspace } from '../../src/features/projects/workspace.ts';
import { syntheticSandbox } from '../../src/integrations/sandbox.ts';

const root = resolve('.');
const base = mkdtempSync(join(root, '.local/srt-git-'));
const runtime = mkdtempSync('/private/tmp/agent-lab-srt-test-');
try {
  const original = join(base, 'original');
  const run = join(base, 'run');
  const repo = join(run, 'repo');
  execFileSync('/usr/bin/git', ['init', original], { stdio: 'ignore' });
  const git = (...args: string[]) => execFileSync('/usr/bin/git', ['-C', original, ...args],
    { env: { HOME: base, PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1' }, encoding: 'utf8' });
  const github = 'https://github.com/example/fixture.git';
  git('remote', 'add', 'origin', github);
  writeFileSync(join(original, 'tracked.txt'), 'staged');
  git('add', 'tracked.txt');
  writeFileSync(join(original, 'tracked.txt'), 'working change');
  writeFileSync(join(original, 'untracked.txt'), 'new file');
  const before = git('status', '--porcelain=v2');
  const project = { id: 'synthetic', path: original, github,
    permissions: { read: true, isolatedWrite: true, commit: false, push: false } };
  mkdirSync(run); mkdirSync(join(run, 'agent')); mkdirSync(join(run, 'tmp'));
  const copy = prepareProjectWorkspace(project, repo);
  writeFileSync(join(run, 'agent/models.json'), '{}');
  const probe = join(run, 'agent/probe.py');
  writeFileSync(probe, `import json,os
from pathlib import Path
repo=Path(os.environ['REPO']); source=Path(os.environ['SOURCE'])
(repo/'tracked.txt').write_text('isolated change')
try:
 (source/'tracked.txt').write_text('unsafe')
except PermissionError: print(json.dumps({'isolated_write':True,'source_write_denied':True}))
else: raise SystemExit('original writable')
`);
  const settings = join(run, 'sandbox-settings.json');
  writeFileSync(settings, JSON.stringify(syntheticSandbox(root, run, runtime)));
  const result = spawnSync(process.execPath, [join(root, 'node_modules/@anthropic-ai/sandbox-runtime/dist/cli.js'),
    '--settings', settings, '--', '/Library/Developer/CommandLineTools/usr/bin/python3', probe], {
    cwd: repo, encoding: 'utf8', timeout: 15000,
    env: { HOME: join(run, 'tmp'), TMPDIR: runtime, PATH: '/usr/bin:/bin:/opt/homebrew/bin', REPO: repo, SOURCE: original },
  });
  if (result.status !== 0) throw new Error(`SRT failed ${result.status}: ${result.stderr}`);
  const observed = JSON.parse(result.stdout);
  if (!observed.isolated_write || !observed.source_write_denied ||
      readFileSync(join(original, 'tracked.txt'), 'utf8') !== 'working change' ||
      readFileSync(join(repo, 'tracked.txt'), 'utf8') !== 'isolated change' || git('status', '--porcelain=v2') !== before) {
    throw new Error('Isolation ou statut Git invalide');
  }
  console.log(JSON.stringify({ ...observed, files: copy.files, gitStatusUnchanged: true }));
} finally { rmSync(base, { recursive: true, force: true }); rmSync(runtime, { recursive: true, force: true }); }
