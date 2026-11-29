import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

export interface GitReport {
  branch: string | null;
  upstream: string | null;
  ahead: number | null;
  behind: number | null;
  dirty: boolean;
  remoteFreshness: 'last-local-fetch';
}

/** Fixed, read-only local Git status; callers must authorize and validate the repository. */
export async function inspectGitStatus(repo: string, home: string, signal: AbortSignal): Promise<GitReport> {
  const { stdout } = await exec(
    '/usr/bin/git',
    [
      '-C',
      repo,
      '-c',
      'core.fsmonitor=false',
      '-c',
      'core.hooksPath=/dev/null',
      'status',
      '--porcelain=v2',
      '--branch',
      '--untracked-files=normal',
      '--ignore-submodules=all',
    ],
    {
      signal,
      timeout: 5000,
      maxBuffer: 65536,
      env: {
        HOME: home,
        PATH: '/usr/bin:/bin',
        LANG: 'C',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_OPTIONAL_LOCKS: '0',
        GIT_ALLOW_PROTOCOL: 'file',
      },
    },
  );
  let branch: string | null = null;
  let upstream: string | null = null;
  let ahead: number | null = null;
  let behind: number | null = null;
  let dirty = false;
  for (const line of stdout.split('\n')) {
    if (line.startsWith('# branch.head ')) branch = line.slice(14);
    else if (line.startsWith('# branch.upstream ')) upstream = line.slice(18);
    else if (line.startsWith('# branch.ab ')) {
      const match = /^# branch\.ab \+(\d+) -(\d+)$/.exec(line);
      if (!match) throw new Error('Statut Git synthétique invalide.');
      ahead = Number(match[1]);
      behind = Number(match[2]);
    } else if (line && !line.startsWith('# ')) dirty = true;
  }
  return { branch, upstream, ahead, behind, dirty, remoteFreshness: 'last-local-fetch' };
}
