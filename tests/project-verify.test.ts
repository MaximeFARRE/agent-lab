import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { verifyProject } from '../src/features/projects/verify.ts';

it('vérifie le dépôt synthétique, la permission et la configuration de origin', () => {
  const path = realpathSync(mkdtempSync(join(tmpdir(), 'agent-lab-verify-')));
  const git = (...args: string[]) =>
    execFileSync('/usr/bin/git', ['-C', path, ...args], {
      env: { PATH: '/usr/bin:/bin', HOME: path, GIT_CONFIG_NOSYSTEM: '1' },
      stdio: 'ignore',
    });
  const github = 'https://github.com/example/fixture.git';
  const project = {
    id: 'fixture',
    path,
    github,
    permissions: { read: true, isolatedWrite: false, commit: false, push: false },
  };
  try {
    git('init');
    git('remote', 'add', 'origin', github);
    const cli = fileURLToPath(new URL('../scripts/projects.ts', import.meta.url));
    const command = (args: string[], input?: string) =>
      execFileSync(process.execPath, [cli, ...args], {
        cwd: path,
        env: { ...process.env, AGENT_LAB_DATA_DIR: join(path, 'data') },
        input,
        encoding: 'utf8',
      });
    command(['save'], JSON.stringify(project));
    expect(JSON.parse(command(['verify', 'fixture']))).toMatchObject({
      canonicalPath: path,
      realExecutionAllowed: false,
    });
    expect(JSON.parse(command(['plan', 'fixture'])).repositoryInspected).toBe(false);
    expect(JSON.parse(command(['simulate', 'fixture']))).toMatchObject({
      mode: 'simulation',
      repositoryModified: false,
      networkContacted: false,
      status: { dirty: true },
    });
    command(['remove', 'fixture']);
    const verified = verifyProject(project);
    expect(verified).toMatchObject({ canonicalPath: path, remote: github, realExecutionAllowed: false });
    expect(() => verifyProject({ ...project, permissions: { ...project.permissions, read: false } })).toThrow();
    git('config', '--add', 'remote.origin.url', github);
    expect(() => verifyProject(project)).toThrow('Remote');
    git('config', '--unset-all', 'remote.origin.url');
    git('config', 'remote.origin.url', github);
    git('config', 'include.path', '/nonexistent');
    expect(() => verifyProject(project)).toThrow('inclusion');
    git('config', '--unset', 'include.path');
    git('config', 'remote.origin.pushurl', 'https://github.com/other/repo.git');
    expect(() => verifyProject(project)).toThrow('Remote');
    git('config', '--unset', 'remote.origin.pushurl');
    git('config', 'url.https://bad.example/.insteadOf', 'https://github.com/');
    expect(() => verifyProject(project)).toThrow('réécriture');
    git('config', '--unset', 'url.https://bad.example/.insteadOf');
    git('config', 'test.marker', 'changed');
    expect(verifyProject(project).configSha256).not.toBe(verified.configSha256);
    const link = join(path, 'alias');
    symlinkSync(path, link);
    expect(verifyProject({ ...project, path: link }).canonicalPath).toBe(path);
  } finally {
    rmSync(path, { recursive: true, force: true });
  }
});
