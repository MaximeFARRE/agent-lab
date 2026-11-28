import { execFile } from 'node:child_process';
import { existsSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
const exec = promisify(execFile);
function record(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
function positive(value: unknown) { return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null; }

/** Read an explicitly populated local export only; no native run is merged with it. */
export async function readCcusage(root: string) {
  const data = join(root, 'data'), input = join(data, 'ccusage');
  const directory = lstatSync(input, { throwIfNoEntry: false });
  if (!directory?.isDirectory()) return { available: false, error: 'Aucun historique ccusage local configuré.', totals: null };
  const cli = [...(process.env.PATH ?? '').split(':').filter(Boolean).map((part) => join(part, 'ccusage')),
    join(root, '.local/p0-tools/node_modules/.bin/ccusage')].find((path) => existsSync(path));
  if (!cli) return { available: false, error: 'ccusage indisponible.', totals: null };
  try {
    const { stdout } = await exec('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)(deny network*)', cli,
      'claude', 'daily', '--json', '--offline', '--no-color'], {
      env: { HOME: data, CLAUDE_CONFIG_DIR: input, PATH: '/usr/bin:/bin:/opt/homebrew/bin', LANG: 'C' }, timeout: 8000, maxBuffer: 256 * 1024,
    });
    const result = record(JSON.parse(stdout)), totals = record(result.totals);
    if (!Array.isArray(result.daily) || result.daily.length === 0) return { available: false, error: 'Aucune donnée compatible détectée.', totals: null };
    return { available: true, error: null, totals: { input: positive(totals.inputTokens), output: positive(totals.outputTokens),
      cacheRead: positive(totals.cacheReadTokens), cacheWrite: positive(totals.cacheCreationTokens), total: positive(totals.totalTokens),
      estimatedCostUsd: positive(totals.totalCost) } };
  } catch { return { available: false, error: 'Lecture ccusage impossible ou format non reconnu.', totals: null }; }
}
