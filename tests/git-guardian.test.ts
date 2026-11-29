import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { inspectGitStatus } from '../src/integrations/git-guardian.ts';

it('inspecte une fixture Git créée localement et détecte une modification non suivie', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'agent-lab-git-'));
  try {
    const fixture = join(temp, 'fixture');
    const script = fileURLToPath(new URL('../scripts/create-smoke-fixture.sh', import.meta.url));
    execFileSync('/bin/sh', [script, fixture], { env: { HOME: temp, PATH: '/usr/bin:/bin' }, stdio: 'ignore' });
    const repo = join(fixture, 'repo');
    const inspect = () => inspectGitStatus(repo, temp, new AbortController().signal);
    expect(await inspect()).toEqual({
      branch: 'main',
      upstream: 'origin/main',
      ahead: 1,
      behind: 0,
      dirty: false,
      remoteFreshness: 'last-local-fetch',
    });
    writeFileSync(join(repo, 'untracked.txt'), 'synthetic');
    expect((await inspect()).dirty).toBe(true);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
