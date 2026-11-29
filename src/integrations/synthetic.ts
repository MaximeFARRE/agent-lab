import { execFile } from 'node:child_process';
import { copyFileSync, lstatSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { readGreeting } from './greeting.ts';
import { minimalEnv, modelsJson, settingsJson } from './pi.ts';

const exec = promisify(execFile);
export const fixtureIds = ['greeting', 'git-synthetic', 'project'] as const;
export type FixtureId = (typeof fixtureIds)[number];
const plans: Record<FixtureId, string[]> = {
  greeting: ['prepare,pi,verify'],
  'git-synthetic': ['prepare,git'],
  project: ['project-git', 'project-prepare,project-pi,project-verify'],
};
export const supportsPlan = (fixture: FixtureId, kinds: string[]) => plans[fixture].includes(kinds.join(','));

export function visibleFixture(root: string) {
  return { id: 'greeting' as const, files: readGreeting(root).map(({ name }) => name) };
}

export async function prepareSynthetic(
  root: string,
  directory: string,
  fixture: FixtureId,
  signal: AbortSignal,
  modelsConfigJson = modelsJson,
) {
  if (fixture === 'greeting') {
    for (const { name, bytes } of readGreeting(root)) {
      writeFileSync(join(directory, 'repo', name), bytes, { flag: 'wx', mode: 0o600 });
    }
    const agent = join(directory, 'agent');
    copyFileSync(join(root, 'src/integrations/fixture-tools.mjs'), join(agent, 'fixture-tools.mjs'));
    writeFileSync(join(agent, 'models.json'), modelsConfigJson, { flag: 'wx', mode: 0o400 });
    writeFileSync(join(agent, 'settings.json'), settingsJson, { flag: 'wx', mode: 0o600 });
  } else {
    await exec('/bin/sh', [join(root, 'scripts/create-smoke-fixture.sh'), join(directory, 'synthetic')], {
      signal,
      timeout: 10000,
      maxBuffer: 8192,
      env: minimalEnv(join(directory, 'tmp')),
    });
  }
}

export async function evaluateDocumentation(root: string, directory: string, signal: AbortSignal) {
  const { stdout } = await exec(
    '/usr/bin/python3',
    [join(root, 'scripts/evaluate-p0-documentation.py'), join(directory, 'repo')],
    { signal, timeout: 8000, maxBuffer: 8192, env: minimalEnv(join(directory, 'tmp')) },
  ).catch((error) => {
    if (typeof error.stdout === 'string' && error.stdout.trim()) return { stdout: error.stdout };
    throw error;
  });
  signal.throwIfAborted();
  const checks = JSON.parse(stdout) as Record<string, boolean>;
  let diff: string | null = null;
  const target = join(directory, 'repo/README.md');
  const file = lstatSync(target, { throwIfNoEntry: false });
  if (file?.isFile() && file.nlink === 1 && file.size <= 4096) {
    readGreeting(root);
    const result = await exec(
      '/usr/bin/diff',
      ['-u', '-L', 'avant/README.md', '-L', 'apres/README.md', join(root, 'fixtures/greeting/README.md'), target],
      { signal, timeout: 5000, maxBuffer: 16384 },
    ).catch((error) => {
      if (error.code === 1 && typeof error.stdout === 'string') return { stdout: error.stdout };
      throw error;
    });
    diff = result.stdout || null;
  }
  return { checks, diff, passed: ['files', 'readme', 'script', 'output'].every((key) => checks[key] === true) };
}
