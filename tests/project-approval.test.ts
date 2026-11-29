import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';

vi.mock('../src/integrations/pi.ts', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/integrations/pi.ts')>();
  return {
    ...original,
    runPi: async ({
      directory,
      event,
    }: {
      directory: string;
      event: (n: number, t: string, p: Record<string, unknown>) => void;
    }) => {
      event(1, 'agent.started', {});
      writeFileSync(join(directory, 'repo/README.md'), '# Demo\n\nUpdated documentation.\n');
    },
  };
});

import { Store } from '../src/db/store.ts';
import { Execution } from '../src/features/execution/execution.ts';
import { saveProject } from '../src/features/projects/registry.ts';
import { createApp } from '../src/server/app.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const origin = 'http://127.0.0.1:4173';
const headers = { Host: '127.0.0.1:4173', Origin: origin, 'Content-Type': 'application/json' };

function initRepo(dir: string, remote: string) {
  mkdirSync(dir, { recursive: true });
  const env = { PATH: '/usr/bin:/bin', HOME: dir, GIT_CONFIG_NOSYSTEM: '1' };
  const git = (...args: string[]) => execFileSync('/usr/bin/git', ['-C', dir, ...args], { env, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  writeFileSync(join(dir, 'README.md'), '# Demo\n\nOld documentation.\n');
  git('add', 'README.md');
  git('commit', '-qm', 'init');
  git('remote', 'add', 'origin', remote);
  return realpathSync(dir);
}

it('met en attente d’approbation, détecte une modification concurrente, et gère rejet puis approbation', async () => {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'agent-lab-p6-')));
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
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
    const repo = initRepo(join(temp, 'repos/demo'), 'https://github.com/example/demo.git');
    const registryFile = join(temp, 'data/projects.json');
    saveProject(registryFile, {
      id: 'readonly',
      path: initRepo(join(temp, 'repos/ro'), 'https://github.com/example/ro.git'),
      github: 'https://github.com/example/ro.git',
      permissions: { read: true, isolatedWrite: false, commit: false, push: false },
    });
    saveProject(registryFile, {
      id: 'demo',
      path: repo,
      github: 'https://github.com/example/demo.git',
      permissions: { read: true, isolatedWrite: true, commit: false, push: false },
    });

    const dbPath = join(temp, 'data/test.sqlite');
    store = new Store(dbPath);
    const execution = new Execution(temp, store);
    const app = createApp(temp, store, execution, new AbortController().signal);

    // Refuses project without isolatedWrite
    const forbidden = await app.request(`${origin}/api/runs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workflowId: 'project-doc', projectId: 'readonly' }),
    });
    expect(forbidden.status).toBe(403);

    // Run 1: reaches awaiting_approval, survives reconcile, blocks on concurrent edit, then rejects cleanly
    const r1 = await app.request(`${origin}/api/runs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workflowId: 'project-doc', projectId: 'demo' }),
    });
    expect(r1.status).toBe(201);
    const { id: id1 } = (await r1.json()) as { id: string };
    const deadline1 = Date.now() + 8000;
    while (store.active(id1) && Date.now() < deadline1) await new Promise((resolve) => setTimeout(resolve, 25));

    expect(store.get(id1)?.status).toBe('awaiting_approval');
    expect(store.get(id1)?.diff).toContain('+Updated documentation.');
    expect(readFileSync(join(repo, 'README.md'), 'utf8')).toBe('# Demo\n\nOld documentation.\n');

    // Reconcile preserves awaiting_approval without auto-applying
    store.reconcile();
    expect(store.get(id1)?.status).toBe('awaiting_approval');

    // Concurrent edit in source repo blocks approve with 409
    writeFileSync(join(repo, 'README.md'), '# Demo\n\nManual edit.\n');
    const conflict = await app.request(`${origin}/api/runs/${id1}/approve`, {
      method: 'POST',
      headers,
      body: '{}',
    });
    expect(conflict.status).toBe(409);
    expect(readFileSync(join(repo, 'README.md'), 'utf8')).toBe('# Demo\n\nManual edit.\n');

    // Reject marks cancelled without touching source
    const rejected = await app.request(`${origin}/api/runs/${id1}/reject`, {
      method: 'POST',
      headers,
      body: '{}',
    });
    expect(rejected.status).toBe(200);
    expect(store.get(id1)?.status).toBe('cancelled');
    expect(store.get(id1)?.approval?.decision).toBe('rejected');

    // Run 2: approve applies atomically to source repo
    const r2 = await app.request(`${origin}/api/runs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workflowId: 'project-doc', projectId: 'demo' }),
    });
    expect(r2.status).toBe(201);
    const { id: id2 } = (await r2.json()) as { id: string };
    const deadline2 = Date.now() + 8000;
    while (store.active(id2) && Date.now() < deadline2) await new Promise((resolve) => setTimeout(resolve, 25));

    expect(store.get(id2)?.status).toBe('awaiting_approval');
    const approved = await app.request(`${origin}/api/runs/${id2}/approve`, {
      method: 'POST',
      headers,
      body: '{}',
    });
    expect(approved.status).toBe(200);
    expect(store.get(id2)?.status).toBe('succeeded');
    expect(store.get(id2)?.approval?.decision).toBe('approved');
    expect(readFileSync(join(repo, 'README.md'), 'utf8')).toBe('# Demo\n\nUpdated documentation.\n');
    await execution.close();
  } finally {
    fetchMock.mockRestore();
    store?.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
