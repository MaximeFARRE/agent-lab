import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { Store } from '../src/db/store.ts';
import { Execution } from '../src/features/execution/execution.ts';
import { saveProject } from '../src/features/projects/registry.ts';
import { createApp } from '../src/server/app.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'http://127.0.0.1:4173';
const headers = { Host: '127.0.0.1:4173', Origin: origin, 'Content-Type': 'application/json' };

function initRepo(dir: string, remote: string, dirty = false) {
  mkdirSync(dir, { recursive: true });
  const env = { PATH: '/usr/bin:/bin', HOME: dir, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args: string[]) => execFileSync('/usr/bin/git', ['-C', dir, ...args], { env, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  writeFileSync(join(dir, 'README.md'), '# Test\n');
  git('add', 'README.md');
  git('commit', '-qm', 'init');
  git('remote', 'add', 'origin', remote);
  if (dirty) writeFileSync(join(dir, 'untracked.txt'), 'change\n');
  return realpathSync(dir);
}

it('exécute Git Guardian L0 en lecture seule sur les projets enregistrés autorisés', async () => {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'agent-lab-p5-')));
  let store: Store | undefined;
  try {
    for (const entry of [
      'fixtures',
      'agents',
      'workflows',
      'skills',
      'config',
      'src',
      'scripts',
      'package-lock.json',
    ]) {
      cpSync(join(root, entry), join(temp, entry), { recursive: true });
    }
    mkdirSync(join(temp, 'data/runs'), { recursive: true });
    const repoClean = initRepo(join(temp, 'repos/clean'), 'https://github.com/example/clean.git', false);
    const repoDirty = initRepo(join(temp, 'repos/dirty'), 'https://github.com/example/dirty.git', true);
    const repoBlocked = initRepo(join(temp, 'repos/blocked'), 'https://github.com/example/blocked.git', false);

    const registryFile = join(temp, 'data/projects.json');
    saveProject(registryFile, {
      id: 'clean',
      path: repoClean,
      github: 'https://github.com/example/clean.git',
      permissions: { read: true, isolatedWrite: false, commit: false, push: false },
    });
    saveProject(registryFile, {
      id: 'dirty',
      path: repoDirty,
      github: 'https://github.com/example/dirty.git',
      permissions: { read: true, isolatedWrite: false, commit: false, push: false },
    });
    saveProject(registryFile, {
      id: 'blocked',
      path: repoBlocked,
      github: 'https://github.com/example/blocked.git',
      permissions: { read: false, isolatedWrite: false, commit: false, push: false },
    });

    store = new Store(join(temp, 'data/test.sqlite'));
    const execution = new Execution(temp, store);
    const app = createApp(temp, store, execution, new AbortController().signal);

    // Refuses explicitly launching on a project without read permission
    const forbidden = await app.request(`${origin}/api/runs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workflowId: 'project-git', projectId: 'blocked' }),
    });
    expect(forbidden.status).toBe(403);

    // Audits all readable projects (clean + dirty, excluding blocked)
    const launched = await app.request(`${origin}/api/runs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workflowId: 'project-git' }),
    });
    expect(launched.status).toBe(201);
    const { id } = (await launched.json()) as { id: string };
    const deadline = Date.now() + 8000;
    while (store.active(id) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25));

    const run = store.get(id)!;
    expect(run.status).toBe('succeeded');
    expect(run.model).toBe('Non utilisé');
    expect(run.harness).toBe('Git déterministe');
    const projects = run.report?.projects as Record<string, unknown>[];
    expect(projects).toHaveLength(2);
    expect(projects.find((p) => p.projectId === 'clean')).toMatchObject({ ok: true, branch: 'main', dirty: false });
    expect(projects.find((p) => p.projectId === 'dirty')).toMatchObject({ ok: true, branch: 'main', dirty: true });
    await execution.close();
  } finally {
    store?.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
