import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { inspectGitStatus } from '../../integrations/git-guardian.ts';
import type { Project } from './registry.ts';

/** Read-only preflight; never a substitute for an isolation gate. */
export function verifyProject(project: Project) {
  if (!project.permissions.read) throw new Error('Lecture non autorisée pour ce projet.');
  const path = realpathSync(project.path);
  // Refuse linked worktrees and indirection into another repository's Git metadata.
  const gitDir = join(path, '.git');
  if (!lstatSync(gitDir).isDirectory()) throw new Error('Le dépôt doit avoir son propre dossier .git.');
  const config = join(gitDir, 'config');
  if (!lstatSync(config).isFile()) throw new Error('Configuration Git locale invalide.');
  const env = {
    HOME: '/dev/null',
    PATH: '/usr/bin:/bin',
    LANG: 'C',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_TERMINAL_PROMPT: '0',
    GIT_NO_REPLACE_OBJECTS: '1',
  };
  const git = (args: string[]) =>
    execFileSync(
      '/usr/bin/git',
      ['-C', path, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args],
      { env, encoding: 'utf8', timeout: 5000, maxBuffer: 65536 },
    );
  const raw = git(['config', '--local', '--no-includes', '--null', '--list']);
  const entries = raw
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const i = line.indexOf('\n');
      return [line.slice(0, i).toLowerCase(), line.slice(i + 1)] as const;
    });
  // Includes, URL rewrites and alternate push URLs make a literal remote comparison insufficient.
  if (
    entries.some(
      ([key]) =>
        key === 'extensions.worktreeconfig' ||
        key.startsWith('include.') ||
        key.startsWith('includeif.') ||
        (key.startsWith('url.') && (key.endsWith('.insteadof') || key.endsWith('.pushinsteadof'))),
    )
  ) {
    throw new Error('Configuration Git avec inclusion ou réécriture URL non prise en charge.');
  }
  const top = git(['rev-parse', '--show-toplevel']).trim();
  if (realpathSync(top) !== path) throw new Error('Le chemin doit être la racine du dépôt.');
  const urls = entries.filter(([key]) => key === 'remote.origin.url').map(([, value]) => value);
  const pushUrls = entries.filter(([key]) => key === 'remote.origin.pushurl').map(([, value]) => value);
  if (
    urls.length !== 1 ||
    urls[0] !== project.github ||
    pushUrls.some((url) => url !== project.github) ||
    pushUrls.length > 1
  ) {
    throw new Error('Remote origin différente ou ambiguë.');
  }
  return {
    id: project.id,
    canonicalPath: path,
    remote: project.github,
    configSha256: createHash('sha256').update(readFileSync(config)).digest('hex'),
    repositoryModified: false,
    networkContacted: false,
    realExecutionAllowed: false,
  };
}

/** Explicit read-only simulation. Never executes a commit, fetch or push. */
export async function simulateVerifiedProject(project: Project) {
  const before = verifyProject(project);
  const status = await inspectGitStatus(before.canonicalPath, '/dev/null', AbortSignal.timeout(5000));
  const after = verifyProject(project);
  if (before.canonicalPath !== after.canonicalPath || before.configSha256 !== after.configSha256) {
    throw new Error('Le dépôt ou sa configuration a changé pendant la simulation.');
  }
  return {
    mode: 'simulation',
    project: project.id,
    permissions: project.permissions,
    status,
    configSha256: after.configSha256,
    repositoryModified: false,
    networkContacted: false,
    realExecutionAllowed: false,
  };
}
