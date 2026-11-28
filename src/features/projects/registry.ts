import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, normalize } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const projectSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  path: z.string().min(1).refine(p => isAbsolute(p) && normalize(p) === p, 'Chemin absolu normalisé requis'),
  github: z.string().regex(/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\.git)?$/),
  permissions: z.strictObject({ read: z.boolean(), isolatedWrite: z.boolean(), commit: z.boolean(), push: z.boolean() }),
}).refine(p => !p.permissions.isolatedWrite || p.permissions.read, 'Lecture requise pour écrire')
  .refine(p => !p.permissions.commit || p.permissions.isolatedWrite, 'Écriture isolée requise pour commiter')
  .refine(p => !p.permissions.push || p.permissions.commit, 'Commit requis pour pousser');
export type Project = z.infer<typeof projectSchema>;
const registrySchema = z.strictObject({ version: z.literal(1), projects: z.array(projectSchema).max(1000) })
  .refine(r => new Set(r.projects.map(p => p.id)).size === r.projects.length, 'Identifiant déjà utilisé')
  .refine(r => new Set(r.projects.map(p => p.path)).size === r.projects.length, 'Chemin déjà enregistré');

export function readProjects(file: string): Project[] {
  try { return registrySchema.parse(JSON.parse(readFileSync(file, 'utf8'))).projects; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export function saveProject(file: string, input: unknown): Project {
  const project = projectSchema.parse(input);
  const projects = readProjects(file);
  const next = registrySchema.parse({ version: 1, projects: [...projects.filter(p => p.id !== project.id), project] });
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    renameSync(temp, file);
    chmodSync(file, 0o600);
  } finally {
    rmSync(temp, { force: true });
  }
  return project;
}

/** Simulation deliberately does not inspect the repository or contact the remote. */
export function simulateProject(project: Project) {
  return { project: project.id, permissions: project.permissions, mode: 'simulation' as const,
    repositoryInspected: false, operationsExecuted: false, blocked: 'Gate projets réels non validé' };
}
