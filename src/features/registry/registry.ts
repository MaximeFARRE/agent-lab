import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { fixtureIds, supportsPlan, visibleFixture } from '../../integrations/synthetic.ts';
import type { Library } from '../../shared/contracts.ts';

export const identifier = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);

const definition = z.strictObject({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(500),
  fixture: z.enum(fixtureIds),
  agent: identifier,
  timeoutSeconds: z.number().int().min(5).max(180),
  skills: z.array(identifier).max(8).default([]),
  maxAttempts: z.number().int().min(1).max(2).default(1),
  steps: z
    .array(
      z.strictObject({
        id: identifier,
        label: z.string().min(1).max(100),
        description: z.string().min(1).max(500),
        kind: z.enum(['prepare', 'pi', 'verify', 'git']),
      }),
    )
    .min(2)
    .max(8),
});

function readDefinition(path: string): string {
  const file = lstatSync(path);
  if (!file.isFile() || file.nlink !== 1 || file.size > 8192) {
    throw new Error('Un fichier texte ordinaire de 8 Kio maximum est requis.');
  }
  return readFileSync(path, 'utf8').trim();
}

export function readLibrary(root: string): Library {
  const library: Library = { agents: [], workflows: [], skills: [], fixture: null, errors: [] };
  try {
    library.fixture = visibleFixture(root);
  } catch {
    library.errors.push('Fixture documentaire synthétique absente ou modifiée.');
  }
  const skillsDir = join(root, 'skills');
  const skills = lstatSync(skillsDir, { throwIfNoEntry: false });
  if (skills && !skills.isDirectory()) {
    library.errors.push('skills · Un répertoire local est requis.');
  } else if (skills) {
    for (const entry of readdirSync(skillsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory() || !identifier.safeParse(entry.name).success) continue;
      try {
        const instructions = readDefinition(join(skillsDir, entry.name, 'SKILL.md'));
        library.skills.push({ id: entry.name, instructions: z.string().min(1).parse(instructions) });
      } catch {
        library.errors.push(`skills/${entry.name} · SKILL.md local manquant ou invalide.`);
      }
    }
  }
  for (const [folder, extension] of [
    ['agents', '.md'],
    ['workflows', '.json'],
  ]) {
    const dir = join(root, folder);
    if (!lstatSync(dir).isDirectory()) throw new Error(`${folder} doit être un répertoire local.`);
    for (const name of readdirSync(dir)
      .filter((name) => name.endsWith(extension))
      .sort()) {
      try {
        const id = identifier.parse(name.slice(0, -extension.length));
        const text = readDefinition(join(dir, name));
        if (folder === 'agents') {
          library.agents.push({ id, instructions: z.string().min(1).parse(text) });
        } else {
          const data = definition.parse(JSON.parse(text));
          if (!library.agents.some((agent) => agent.id === data.agent)) throw new Error('Agent introuvable.');
          if (new Set(data.steps.map((step) => step.id)).size !== data.steps.length)
            throw new Error('Étapes dupliquées.');
          if (new Set(data.skills).size !== data.skills.length) throw new Error('Skills dupliqués.');
          if (data.skills.some((skill) => !library.skills.some((item) => item.id === skill)))
            throw new Error('Skill introuvable.');
          if (
            !supportsPlan(
              data.fixture,
              data.steps.map((step) => step.kind),
            )
          )
            throw new Error('Combinaison de capacités synthétiques non prise en charge.');
          if (!data.steps.some((step) => step.kind === 'pi') && (data.skills.length || data.maxAttempts > 1)) {
            throw new Error('Skills et tentatives réservés aux étapes Pi.');
          }
          library.workflows.push({ id, ...data });
        }
      } catch (error) {
        const reason =
          error instanceof z.ZodError
            ? error.issues.map((issue) => issue.path.join('.') || 'définition').join(', ')
            : error instanceof SyntaxError
              ? 'JSON invalide'
              : error instanceof Error
                ? error.message
                : 'Lecture impossible';
        library.errors.push(`${folder}/${name} · ${reason}`);
      }
    }
  }
  return library;
}
