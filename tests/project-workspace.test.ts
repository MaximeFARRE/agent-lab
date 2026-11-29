import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { prepareProjectWorkspace } from '../src/features/projects/workspace.ts';

it('copie les fichiers versionnables synthétiques sans partager le dépôt original', () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'agent-lab-workspace-')));
  const repo = join(base, 'repo');
  const workspace = join(base, 'isolated');
  const git = (...args: string[]) =>
    execFileSync('/usr/bin/git', ['-C', repo, ...args], {
      env: { PATH: '/usr/bin:/bin', HOME: base, GIT_CONFIG_NOSYSTEM: '1' },
      stdio: 'ignore',
    });
  const project = {
    id: 'synthetic',
    path: repo,
    github: 'https://github.com/example/fixture.git',
    permissions: { read: true, isolatedWrite: true, commit: false, push: false },
  };
  try {
    execFileSync('/usr/bin/git', ['init', repo], { stdio: 'ignore' });
    git('remote', 'add', 'origin', project.github);
    writeFileSync(join(repo, 'tracked.txt'), 'staged');
    writeFileSync(join(repo, '.gitignore'), 'private.txt\n');
    git('add', 'tracked.txt', '.gitignore');
    writeFileSync(join(repo, 'tracked.txt'), 'working version');
    writeFileSync(join(repo, 'new.txt'), 'untracked');
    writeFileSync(join(repo, 'private.txt'), 'ignored');
    const cli = fileURLToPath(new URL('../scripts/projects.ts', import.meta.url));
    const command = (args: string[], input?: string) =>
      execFileSync(process.execPath, [cli, ...args], {
        cwd: base,
        input,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    command(['save'], JSON.stringify(project));
    expect(() => command(['prepare', 'synthetic'])).toThrow();
    const cliResult = JSON.parse(command(['prepare', 'synthetic', '--autoriser-pilote']));
    expect(readFileSync(join(cliResult.workspace, 'tracked.txt'), 'utf8')).toBe('working version');
    const result = prepareProjectWorkspace(project, workspace);
    expect(result).toMatchObject({ files: 3, containsGitMetadata: false });
    expect(readFileSync(join(workspace, 'tracked.txt'), 'utf8')).toBe('working version');
    expect(readFileSync(join(workspace, 'new.txt'), 'utf8')).toBe('untracked');
    expect(existsSync(join(workspace, '.git'))).toBe(false);
    expect(existsSync(join(workspace, 'private.txt'))).toBe(false);
    writeFileSync(join(workspace, 'tracked.txt'), 'isolated modification');
    expect(readFileSync(join(repo, 'tracked.txt'), 'utf8')).toBe('working version');
    expect(() => prepareProjectWorkspace(project, workspace)).toThrow();
    expect(readFileSync(join(workspace, 'tracked.txt'), 'utf8')).toBe('isolated modification');
    const refused = join(base, 'refused');
    symlinkSync(join(repo, 'tracked.txt'), join(repo, 'link'));
    expect(() => prepareProjectWorkspace(project, refused)).toThrow();
    expect(existsSync(refused)).toBe(false);
    expect(() =>
      prepareProjectWorkspace({ ...project, permissions: { ...project.permissions, isolatedWrite: false } }, refused),
    ).toThrow();
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

it('refuse une préparation si le dépôt synthétique présente un conflit non résolu', () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'agent-lab-conflict-')));
  const repo = join(base, 'repo');
  const env = {
    PATH: '/usr/bin:/bin',
    HOME: base,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.invalid',
  };
  const git = (...args: string[]) => execFileSync('/usr/bin/git', ['-C', repo, ...args], { env, stdio: 'ignore' });
  const project = {
    id: 'conflict',
    path: repo,
    github: 'https://github.com/example/fixture.git',
    permissions: { read: true, isolatedWrite: true, commit: false, push: false },
  };
  try {
    execFileSync('/usr/bin/git', ['init', '-b', 'main', repo], { env, stdio: 'ignore' });
    git('remote', 'add', 'origin', project.github);
    writeFileSync(join(repo, 'file.txt'), 'base\n');
    git('add', 'file.txt');
    git('commit', '-m', 'base');
    git('checkout', '-b', 'other');
    writeFileSync(join(repo, 'file.txt'), 'other\n');
    git('commit', '-am', 'other');
    git('checkout', 'main');
    writeFileSync(join(repo, 'file.txt'), 'main\n');
    git('commit', '-am', 'main');
    expect(() => git('merge', 'other')).toThrow();
    const before = readFileSync(join(repo, 'file.txt'), 'utf8');
    expect(() => prepareProjectWorkspace(project, join(base, 'isolated'))).toThrow('Conflits Git non résolus');
    expect(readFileSync(join(repo, 'file.txt'), 'utf8')).toBe(before);
    expect(existsSync(join(base, 'isolated'))).toBe(false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
