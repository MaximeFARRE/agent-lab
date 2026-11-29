import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { defaultModel } from '../../integrations/pi.ts';
import { fixtureIds, supportsPlan, visibleFixture } from '../../integrations/synthetic.ts';
import type { Library, ModelDefinition } from '../../shared/contracts.ts';
import { readProjects } from '../projects/registry.ts';

export const identifier = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
export const modelId = z.string().regex(/^[a-zA-Z0-9._-]+(?::[a-zA-Z0-9._-]+)?$/);

const modelSchema = z.strictObject({
  id: modelId,
  contextWindow: z.number().int().min(1024).max(262144),
  maxTokens: z.number().int().min(64).max(32768),
  reasoning: z.boolean().default(false),
});

const modelsConfigSchema = z
  .strictObject({
    defaultModel: modelId,
    models: z.array(modelSchema).min(1).max(32),
  })
  .refine((cfg) => new Set(cfg.models.map((m) => m.id)).size === cfg.models.length, 'Modèles dupliqués.')
  .refine((cfg) => cfg.models.some((m) => m.id === cfg.defaultModel), 'Modèle par défaut introuvable.');

const definition = z.strictObject({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(500),
  fixture: z.enum(fixtureIds),
  agent: identifier,
  model: modelId.optional(),
  timeoutSeconds: z.number().int().min(5).max(180),
  skills: z.array(identifier).max(8).default([]),
  maxAttempts: z.number().int().min(1).max(2).default(1),
  steps: z
    .array(
      z.strictObject({
        id: identifier,
        label: z.string().min(1).max(100),
        description: z.string().min(1).max(500),
        kind: z.enum([
          'prepare',
          'pi',
          'verify',
          'git',
          'project-git',
          'project-prepare',
          'project-pi',
          'project-verify',
        ]),
      }),
    )
    .min(1)
    .max(8),
});

function readModelsConfig(root: string, errors: string[]): { defaultModelId: string; models: ModelDefinition[] } {
  const path = join(root, 'config/models.json');
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return { defaultModelId: defaultModel.id, models: [defaultModel] };
  try {
    const parsed = modelsConfigSchema.parse(JSON.parse(readDefinition(path)));
    return { defaultModelId: parsed.defaultModel, models: parsed.models };
  } catch (error) {
    const reason =
      error instanceof z.ZodError
        ? error.issues.map((issue) => issue.path.join('.') || 'définition').join(', ')
        : error instanceof SyntaxError
          ? 'JSON invalide'
          : error instanceof Error
            ? error.message
            : 'Lecture impossible';
    errors.push(`config/models.json · ${reason}`);
    return { defaultModelId: defaultModel.id, models: [defaultModel] };
  }
}

function readDefinition(path: string): string {
  const file = lstatSync(path);
  if (!file.isFile() || file.nlink !== 1 || file.size > 8192) {
    throw new Error('Un fichier texte ordinaire de 8 Kio maximum est requis.');
  }
  return readFileSync(path, 'utf8').trim();
}

export function readLibrary(root: string): Library {
  const library: Library = {
    agents: [],
    workflows: [],
    skills: [],
    models: [],
    projects: [],
    fixture: null,
    errors: [],
  };
  const { defaultModelId, models } = readModelsConfig(root, library.errors);
  library.models = models;
  try {
    library.projects = readProjects(join(root, 'data/projects.json'));
  } catch (error) {
    library.errors.push(`data/projects.json · ${error instanceof Error ? error.message : 'Lecture impossible'}`);
  }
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
          const usesPi = data.steps.some((step) => step.kind === 'pi' || step.kind === 'project-pi');
          if (!usesPi && (data.skills.length || data.maxAttempts > 1 || data.model)) {
            throw new Error('Skills, modèle et tentatives réservés aux étapes Pi.');
          }
          if (usesPi && data.model && !models.some((item) => item.id === data.model)) {
            throw new Error('Modèle introuvable dans config/models.json.');
          }
          library.workflows.push({ id, ...data, model: usesPi ? (data.model ?? defaultModelId) : undefined });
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
