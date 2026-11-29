import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
      attempt,
      event,
    }: {
      directory: string;
      attempt: number;
      event: (n: number, t: string, p: object) => void;
    }) => {
      event(1, 'agent.started', {});
      if (attempt === 2)
        writeFileSync(
          join(directory, 'repo/README.md'),
          '# Greeting fixture\n\nRun `sh greet.sh` to print a greeting.\n',
        );
    },
  };
});

import { Store } from '../src/db/store.ts';
import { Execution } from '../src/features/execution/execution.ts';
import { readLibrary } from '../src/features/registry/registry.ts';

it('relance une fois après échec de vérification et conserve les deux tentatives', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const temp = mkdtempSync(join(tmpdir(), 'agent-lab-retry-'));
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
  let store: Store | undefined;
  try {
    for (const entry of ['fixtures', 'src', 'scripts', 'package-lock.json'])
      cpSync(join(root, entry), join(temp, entry), { recursive: true });
    mkdirSync(join(temp, 'data/runs'), { recursive: true });
    store = new Store(join(temp, 'test.sqlite'));
    const workflow = readLibrary(root).workflows.find((item) => item.id === 'greeting-doc')!;
    const execution = new Execution(temp, store);
    const id = execution.start({ ...workflow, skills: [] }, 'Synthetic test')!;
    const deadline = Date.now() + 5000;
    while (store.active(id) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(store.get(id)?.status).toBe('succeeded');
    const events = store.events(id, 0, 100);
    expect(events.filter((e) => e.type === 'agent.started').map((e) => e.attemptId)).toEqual([
      `${id}:pi`,
      `${id}:pi:2`,
    ]);
    expect(events.find((e) => e.type === 'validation.attempt-1')?.payload.passed).toBe(false);
    expect(events.find((e) => e.type === 'validation.attempt-2')?.payload.passed).toBe(true);
    await execution.close();
  } finally {
    fetchMock.mockRestore();
    store?.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
