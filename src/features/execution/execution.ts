import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Store } from '../../db/store.ts';
import { buildModelsJson, defaultModel, harness, settingsJson } from '../../integrations/pi.ts';
import type { ModelDefinition, Workflow } from '../../shared/contracts.ts';
import type { Project } from '../projects/registry.ts';
import { executeStep } from './steps.ts';

const inputs = [
  'src/integrations/fixture-tools.mjs',
  'scripts/p0/synthetic.sb',
  'scripts/evaluate-p0-documentation.py',
  'scripts/create-smoke-fixture.sh',
  'src/features/execution/execution.ts',
  'src/features/execution/steps.ts',
  'src/features/registry/registry.ts',
  'src/integrations/git-guardian.ts',
  'src/integrations/pi.ts',
  'src/integrations/sandbox.ts',
  'src/integrations/greeting.ts',
  'src/integrations/synthetic.ts',
  'src/shared/contracts.ts',
  'package-lock.json',
];
const userStop = new Error('Arrêt demandé.');
const shutdown = new Error('Serveur arrêté pendant l’exécution.');
const timedOut = new Error('Le délai du workflow a été dépassé.');

export function localDirectory(path: string) {
  try {
    mkdirSync(path, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  if (!lstatSync(path).isDirectory()) throw new Error('Un répertoire local sans lien symbolique est requis.');
}

function ollamaManifestPath(modelId: string): string | null {
  const [name, tag = 'latest'] = modelId.split(':');
  if (!/^[a-zA-Z0-9._-]+$/.test(name) || !/^[a-zA-Z0-9._-]+$/.test(tag)) return null;
  return join(homedir(), '.ollama/models/manifests/registry.ollama.ai/library', name, tag);
}

export class Execution {
  private active?: { id: string; controller: AbortController; done: Promise<void> };
  private closing = false;
  private root: string;
  private store: Store;

  constructor(root: string, store: Store) {
    this.root = root;
    this.store = store;
  }

  private revision() {
    try {
      return execFileSync('/usr/bin/git', ['rev-parse', 'HEAD'], {
        cwd: this.root,
        env: { PATH: '/usr/bin:/bin' },
        stdio: ['ignore', 'pipe', 'ignore'],
        encoding: 'utf8',
      }).trim();
    } catch {
      return null;
    }
  }

  start(
    workflow: Workflow,
    instructions: string,
    skills: { id: string; instructions: string }[] = [],
    modelConfig: ModelDefinition = defaultModel,
    projects: Project[] = [],
  ) {
    if (this.active || this.closing) return undefined;
    if (
      skills.length !== (workflow.skills?.length ?? 0) ||
      skills.some((skill, index) => skill.id !== workflow.skills?.[index])
    ) {
      throw new Error('Les skills sélectionnés ne correspondent pas au workflow.');
    }
    const usesPi = workflow.steps.some((step) => step.kind === 'pi' || step.kind === 'project-pi');
    const selectedModelsJson = buildModelsJson(modelConfig);
    const hashes = Object.fromEntries(
      inputs.map((path) => [
        path,
        createHash('sha256')
          .update(readFileSync(join(this.root, path)))
          .digest('hex'),
      ]),
    );
    let modelManifestSha256: string | null = null;
    if (usesPi) {
      try {
        const manifest = ollamaManifestPath(modelConfig.id);
        if (manifest) {
          const stat = lstatSync(manifest);
          if (stat.isFile() && stat.size <= 65536) {
            modelManifestSha256 = createHash('sha256').update(readFileSync(manifest)).digest('hex');
          }
        }
      } catch {
        /* The model identity is unavailable, never fabricate it. */
      }
    }
    const provenance = { node: process.version, modelManifestSha256, files: hashes };
    const fingerprint = createHash('sha256').update(
      JSON.stringify({ workflow, instructions, modelsJson: selectedModelsJson, settingsJson, provenance }),
    );
    const id = randomUUID();
    this.store.create({
      id,
      workflow,
      agentInstructions: instructions,
      revision: this.revision(),
      fingerprint: fingerprint.digest('hex'),
      harness: usesPi ? harness : 'Git déterministe',
      model: usesPi ? modelConfig.id : 'Non utilisé',
      provenance,
    });
    const controller = new AbortController();
    const done = Promise.resolve()
      .then(() => this.run(id, workflow, instructions, skills, modelConfig, projects, controller))
      .finally(() => {
        this.active = undefined;
      });
    this.active = { id, controller, done };
    return id;
  }

  stop(id: string) {
    if (this.active?.id !== id) return false;
    if (this.store.requestStop(id)) this.active.controller.abort(userStop);
    return true;
  }

  async close() {
    this.closing = true;
    this.active?.controller.abort(shutdown);
    await this.active?.done;
  }

  private async run(
    id: string,
    workflow: Workflow,
    instructions: string,
    skills: { id: string; instructions: string }[],
    modelConfig: ModelDefinition,
    projects: Project[],
    controller: AbortController,
  ) {
    const signal = controller.signal;
    const stopAt = setTimeout(() => controller.abort(timedOut), workflow.timeoutSeconds * 1000);
    const directory = join(this.root, 'data/runs', id);
    let created = false;
    try {
      signal.throwIfAborted();
      mkdirSync(directory, { mode: 0o700 });
      created = true;
      const prepareCreatesRepo = workflow.steps.some((step) => step.kind === 'project-prepare');
      for (const dir of prepareCreatesRepo ? ['agent', 'tmp'] : ['repo', 'agent', 'tmp']) {
        mkdirSync(join(directory, dir), { mode: 0o700 });
      }
      if (skills.length) {
        const skillsDir = join(directory, 'agent', 'skills');
        mkdirSync(skillsDir, { mode: 0o700 });
        for (const skill of skills) {
          if (!/^[a-z][a-z0-9-]{0,47}$/.test(skill.id) || !workflow.skills?.includes(skill.id)) {
            throw new Error('Skill non autorisé.');
          }
          const skillDir = join(skillsDir, skill.id);
          mkdirSync(skillDir, { mode: 0o700 });
          writeFileSync(join(skillDir, 'SKILL.md'), skill.instructions, { flag: 'wx', mode: 0o400 });
        }
      }
      const ctx: import('./steps.ts').StepContext = {
        root: this.root,
        store: this.store,
        runId: id,
        directory,
        workflow,
        modelConfig,
        instructions,
        skills,
        projects,
        signal,
      };
      for (const step of workflow.steps) {
        signal.throwIfAborted();
        this.store.step(id, step.id, 'running');
        await executeStep(ctx, step);
        signal.throwIfAborted();
        this.store.step(id, step.id, 'succeeded');
      }
      if (!ctx.awaitingApproval) this.store.finish(id, 'succeeded');
    } catch (error) {
      if (signal.reason === userStop) this.store.finish(id, 'cancelled');
      else if (signal.reason === shutdown) this.store.finish(id, 'interrupted', shutdown.message);
      else if (signal.reason === timedOut) this.store.finish(id, 'failed', timedOut.message);
      else
        this.store.finish(id, 'failed', error instanceof Error ? error.message.slice(0, 1000) : 'Erreur inattendue.');
    } finally {
      clearTimeout(stopAt);
      if (created) {
        try {
          rmSync(join(directory, 'tmp'), { recursive: true, force: true });
        } catch (error) {
          console.error('Nettoyage temporaire impossible :', error instanceof Error ? error.message : error);
        }
      }
    }
  }
}
