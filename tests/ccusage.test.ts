import { existsSync, mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { readCcusage } from '../src/integrations/ccusage.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const cli = join(root, '.local/p0-tools/node_modules/.bin/ccusage');
it.skipIf(process.platform !== 'darwin' || !existsSync(cli))('lit une fixture ccusage hors réseau sans additionner les doublons', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'agent-lab-ccusage-'));
  try {
    mkdirSync(join(temp, 'data/ccusage/projects/test'), { recursive: true });
    mkdirSync(join(temp, '.local/p0-tools/node_modules/.bin'), { recursive: true });
    symlinkSync(cli, join(temp, '.local/p0-tools/node_modules/.bin/ccusage'));
    const entry = JSON.stringify({ type: 'assistant', uuid: 'e1', requestId: 'r1', timestamp: '2026-11-25T12:00:00Z',
      message: { id: 'm1', model: 'claude-sonnet-4-20250514', usage: { input_tokens: 1000, output_tokens: 50,
        cache_creation_input_tokens: 100, cache_read_input_tokens: 500 } } });
    writeFileSync(join(temp, 'data/ccusage/projects/test/trace.jsonl'), entry + '\n' + entry + '\n');
    const result = await readCcusage(temp);
    expect(result.available).toBe(true);
    expect(result.totals).toMatchObject({ input: 1000, output: 50, cacheRead: 500, cacheWrite: 100, total: 1650 });
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
