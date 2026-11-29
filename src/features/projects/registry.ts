import { randomUUID } from 'node:crypto';
import { chmodSync, closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, normalize } from 'node:path';
import { z } from 'zod';

const githubUrl =
  /^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;

function isValidPath(value: string): boolean {
  if (value.includes('\0')) return false;
  if (value.length > 1 && value.endsWith('/')) return false;
  return isAbsolute(value) && normalize(value) === value;
}

function isValidGithubUrl(value: string): boolean {
  const match = githubUrl.exec(value);
  if (!match) return false;
  const [, owner, rawRepo] = match;
  const repo = rawRepo.endsWith('.git') ? rawRepo.slice(0, -4) : rawRepo;
  return owner !== '.' && owner !== '..' && repo !== '.' && repo !== '..' && repo.length > 0;
}

const projectSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    path: z.string().min(1).refine(isValidPath, 'Chemin absolu normalisé requis'),
    github: z.string().refine(isValidGithubUrl, 'URL GitHub valide requise'),
    permissions: z.strictObject({
      read: z.boolean(),
      isolatedWrite: z.boolean(),
      commit: z.boolean(),
      push: z.boolean(),
    }),
  })
  .refine((p) => !p.permissions.isolatedWrite || p.permissions.read, 'Lecture requise pour écrire')
  .refine((p) => !p.permissions.commit || p.permissions.isolatedWrite, 'Écriture isolée requise pour commiter')
  .refine((p) => !p.permissions.push || p.permissions.commit, 'Commit requis pour pousser');
export type Project = z.infer<typeof projectSchema>;
const registrySchema = z
  .strictObject({ version: z.literal(1), projects: z.array(projectSchema).max(1000) })
  .refine((r) => new Set(r.projects.map((p) => p.id)).size === r.projects.length, 'Identifiant déjà utilisé')
  .refine((r) => new Set(r.projects.map((p) => p.path)).size === r.projects.length, 'Chemin déjà enregistré');

export function readProjects(file: string): Project[] {
  try {
    return registrySchema.parse(JSON.parse(readFileSync(file, 'utf8'))).projects;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

function updateProjects(file: string, update: (projects: Project[]) => Project[]): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const lock = `${file}.lock`;
  // An existing lock fails closed; it is never automatically removed after a crash.
  const fd = openSync(lock, 'wx', 0o600);
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    const next = registrySchema.parse({ version: 1, projects: update(readProjects(file)) });
    writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    renameSync(temp, file);
    chmodSync(file, 0o600);
  } finally {
    rmSync(temp, { force: true });
    closeSync(fd);
    rmSync(lock, { force: true });
  }
}

export function saveProject(file: string, input: unknown): Project {
  const project = projectSchema.parse(input);
  updateProjects(file, (projects) => [...projects.filter((p) => p.id !== project.id), project]);
  return project;
}

export function removeProject(file: string, id: string): void {
  updateProjects(file, (projects) => {
    if (!projects.some((p) => p.id === id)) throw new Error('Projet inconnu');
    return projects.filter((p) => p.id !== id);
  });
}

/** Simulation deliberately does not inspect the repository or contact the remote. */
export function simulateProject(project: Project) {
  return {
    project: project.id,
    permissions: project.permissions,
    mode: 'simulation' as const,
    repositoryInspected: false,
    operationsExecuted: false,
    blocked: 'Gate projets réels non validé',
  };
}
