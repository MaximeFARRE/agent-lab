import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readProjects, removeProject, saveProject, simulateProject } from '../src/features/projects/registry.ts';

it('enregistre les permissions et simule sans accéder au dépôt ni au réseau', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-lab-projects-'));
  const file = join(dir, 'registry.json');
  const project = {
    id: 'fixture',
    path: '/synthetic/absent',
    github: 'https://github.com/example/fixture.git',
    permissions: { read: true, isolatedWrite: true, commit: false, push: false },
  };
  try {
    saveProject(file, project);
    expect(readProjects(file)).toEqual([project]);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(simulateProject(readProjects(file)[0])).toMatchObject({
      operationsExecuted: false,
      repositoryInspected: false,
    });
    expect(() => saveProject(file, { ...project, id: 'other' })).toThrow();
    expect(() => saveProject(file, { ...project, path: '/synthetic/absent/' })).toThrow();
    expect(() => saveProject(file, { ...project, path: '/synthetic/bad\0path' })).toThrow();
    expect(() => saveProject(file, { ...project, github: 'https://token@github.com/a/b' })).toThrow();
    expect(() => saveProject(file, { ...project, github: 'https://github.com/owner/..' })).toThrow();
    expect(() => saveProject(file, { ...project, github: 'https://github.com/owner/.git' })).toThrow();
    saveProject(file, { ...project, github: 'git@github.com:example/fixture.git' });
    expect(readProjects(file)[0].github).toBe('git@github.com:example/fixture.git');
    saveProject(file, project);
    expect(() => saveProject(file, { ...project, permissions: { ...project.permissions, push: true } })).toThrow();
    expect(readProjects(file)).toEqual([project]);
    writeFileSync(`${file}.lock`, 'lock');
    expect(() => removeProject(file, 'fixture')).toThrow();
    expect(readProjects(file)).toEqual([project]);
    rmSync(`${file}.lock`);
    removeProject(file, 'fixture');
    expect(readProjects(file)).toEqual([]);
    expect(() => removeProject(file, 'fixture')).toThrow('Projet inconnu');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
