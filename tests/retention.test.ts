import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { Store } from '../src/db/store.ts';
import { readLibrary } from '../src/features/registry/registry.ts';

it('prévisualise puis supprime uniquement les anciennes traces ordinaires', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const temp = mkdtempSync(join(tmpdir(), 'agent-lab-retention-'));
  try {
    mkdirSync(join(temp, 'scripts'));
    cpSync(join(root, 'scripts/prune-traces.mjs'), join(temp, 'scripts/prune-traces.mjs'));
    mkdirSync(join(temp, 'data/runs'), { recursive: true });
    const path = join(temp, 'data/agent-lab.sqlite');
    const store = new Store(path);
    const workflow = readLibrary(root).workflows.find((item) => item.id === 'greeting-doc')!;
    const old = randomUUID(),
      recent = randomUUID();
    for (const id of [old, recent]) {
      store.create({
        id,
        workflow,
        agentInstructions: 'fixture',
        revision: null,
        fingerprint: 'x',
        model: 'x',
        harness: 'x',
      });
      store.finish(id, 'succeeded');
      mkdirSync(join(temp, 'data/runs', id));
      writeFileSync(join(temp, 'data/runs', id, 'pi.jsonl'), 'synthetic');
    }
    store.close();
    const db = new DatabaseSync(path);
    db.prepare('UPDATE runs SET finished_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', old);
    db.close();
    writeFileSync(join(temp, 'data/runs', old, 'result.txt'), 'preserve');
    symlinkSync('result.txt', join(temp, 'data/runs', old, 'pi.stderr'));
    const script = join(temp, 'scripts/prune-traces.mjs');
    const run = (...args: string[]) => execFileSync(process.execPath, [script, ...args], { encoding: 'utf8' });
    expect(run()).toContain('1 fichiers');
    expect(existsSync(join(temp, 'data/runs', old, 'pi.jsonl'))).toBe(true);
    expect(run('--apply')).toContain('1 fichiers');
    expect(existsSync(join(temp, 'data/runs', old, 'pi.jsonl'))).toBe(false);
    expect(existsSync(join(temp, 'data/runs', old, 'result.txt'))).toBe(true);
    expect(existsSync(join(temp, 'data/runs', recent, 'pi.jsonl'))).toBe(true);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
