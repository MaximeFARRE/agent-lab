import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Store } from '../../db/store.ts';
import { endpoint, harness, model, modelsJson, runPi, settingsJson } from '../../integrations/pi.ts';
import type { Workflow } from '../../shared/contracts.ts';
import { evaluateDocumentation, prepareSynthetic } from '../../integrations/synthetic.ts';
import { inspectGitStatus } from '../../integrations/git-guardian.ts';

const inputs = [
  'src/integrations/fixture-tools.mjs',
  'scripts/p0/synthetic.sb', 'scripts/evaluate-p0-documentation.py', 'scripts/create-smoke-fixture.sh',
  'src/features/execution/execution.ts', 'src/features/registry/registry.ts', 'src/integrations/git-guardian.ts',
  'src/integrations/pi.ts', 'src/integrations/sandbox.ts', 'src/integrations/greeting.ts', 'src/integrations/synthetic.ts', 'src/shared/contracts.ts', 'package-lock.json',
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
        cwd: this.root, env: { PATH: '/usr/bin:/bin' }, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8',
      }).trim();
    } catch {
      return null;
    }
  }

  start(workflow: Workflow, instructions: string, skills: { id: string; instructions: string }[] = []) {
    if (this.active || this.closing) return undefined;
    if (skills.length !== (workflow.skills?.length ?? 0) || skills.some((skill, index) => skill.id !== workflow.skills?.[index])) {
      throw new Error('Les skills sélectionnés ne correspondent pas au workflow.');
    }
    const usesPi = workflow.steps.some((step) => step.kind === 'pi');
    const hashes = Object.fromEntries(inputs.map((path) => [path,
      createHash('sha256').update(readFileSync(join(this.root, path))).digest('hex')]));
    let modelManifestSha256: string | null = null;
    if (usesPi) {
      try {
        const manifest = join(homedir(), '.ollama/models/manifests/registry.ollama.ai/library/qwen3.5/4b');
        const stat = lstatSync(manifest);
        if (stat.isFile() && stat.size <= 65536) modelManifestSha256 = createHash('sha256').update(readFileSync(manifest)).digest('hex');
      } catch { /* The model identity is unavailable, never fabricate it. */ }
    }
    const provenance = { node: process.version, modelManifestSha256, files: hashes };
    const fingerprint = createHash('sha256').update(JSON.stringify({ workflow, instructions, modelsJson, settingsJson, provenance }));
    const id = randomUUID();
    this.store.create({ id, workflow, agentInstructions: instructions, revision: this.revision(),
      fingerprint: fingerprint.digest('hex'), harness: usesPi ? harness : 'Git déterministe',
      model: usesPi ? model : 'Non utilisé', provenance });
    const controller = new AbortController();
    const done = Promise.resolve().then(() => this.run(id, workflow, instructions, skills, controller))
      .finally(() => { this.active = undefined; });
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

  private async run(id: string, workflow: Workflow, instructions: string, skills: { id: string; instructions: string }[], controller: AbortController) {
    const signal = controller.signal;
    const stopAt = setTimeout(() => controller.abort(timedOut), workflow.timeoutSeconds * 1000);
    const directory = join(this.root, 'data/runs', id);
    let created = false;
    const evaluate = () => evaluateDocumentation(this.root, directory, signal);
    try {
      signal.throwIfAborted();
      mkdirSync(directory, { mode: 0o700 });
      created = true;
      for (const dir of ['repo', 'agent', 'tmp']) mkdirSync(join(directory, dir), { mode: 0o700 });
      if (skills.length) {
        const skillsDir = join(directory, 'agent', 'skills');
        mkdirSync(skillsDir, { mode: 0o700 });
        for (const skill of skills) {
          if (!/^[a-z][a-z0-9-]{0,47}$/.test(skill.id) || !workflow.skills?.includes(skill.id)) throw new Error('Skill non autorisé.');
          const skillDir = join(skillsDir, skill.id);
          mkdirSync(skillDir, { mode: 0o700 });
          writeFileSync(join(skillDir, 'SKILL.md'), skill.instructions, { flag: 'wx', mode: 0o400 });
        }
      }
      for (const step of workflow.steps) {
        signal.throwIfAborted();
        this.store.step(id, step.id, 'running');
        if (step.kind === 'prepare') {
          await prepareSynthetic(this.root, directory, workflow.fixture, signal);
        } else if (step.kind === 'pi') {
          const availability = await fetch(`${endpoint}/api/show`, {
            method: 'POST', body: JSON.stringify({ model }), headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]), redirect: 'error',
          }).catch(() => null);
          signal.throwIfAborted();
          if (!availability?.ok) throw new Error('Modèle local indisponible. Démarrer npm run model.');
          await availability.body?.cancel();
          for (let attempt = 1; attempt <= (workflow.maxAttempts ?? 1); attempt++) {
            const attemptId = attempt === 1 ? `${id}:pi` : `${id}:pi:${attempt}`;
            if (attempt > 1) this.store.addAttempt(id, step.id, attemptId);
            await runPi({ root: this.root, directory, attempt, skillNames: skills.map((skill) => skill.id),
              instructions: attempt === 1 ? instructions : `${instructions}\n\nThe independent verification failed. Recheck the fixture and correct only README.md.`,
              signal, event: (sequence, type, payload) => {
                this.store.piEvent(id, sequence, type, payload, step.id, attemptId);
              } });
            const outcome = await evaluate();
            this.store.labEvent(id, `validation.attempt-${attempt}`, step.id, { ...outcome, attempt });
            if (outcome.passed || attempt === (workflow.maxAttempts ?? 1)) break;
          }
        } else if (step.kind === 'verify') {
          const { checks, passed, diff } = await evaluate();
          this.store.labEvent(id, 'validation.completed', step.id, { passed, checks, diff });
          if (!passed) throw new Error('La vérification indépendante a échoué.');
        } else if (step.kind === 'git') {
          const report = await inspectGitStatus(join(directory, 'synthetic/repo'), join(directory, 'tmp'), signal);
          const passed = report.branch === 'main' && report.upstream === 'origin/main' &&
            report.ahead === 1 && report.behind === 0 && !report.dirty;
          this.store.labEvent(id, 'git.report', step.id, { ...report });
          this.store.labEvent(id, 'validation.completed', step.id, { passed });
          if (!passed) throw new Error('Le rapport Git ne correspond pas à la fixture attendue.');
        } else {
          throw new Error('Capacité inconnue.');
        }
        signal.throwIfAborted();
        this.store.step(id, step.id, 'succeeded');
      }
      this.store.finish(id, 'succeeded');
    } catch (error) {
      if (signal.reason === userStop) this.store.finish(id, 'cancelled');
      else if (signal.reason === shutdown) this.store.finish(id, 'interrupted', shutdown.message);
      else if (signal.reason === timedOut) this.store.finish(id, 'failed', timedOut.message);
      else this.store.finish(id, 'failed', error instanceof Error ? error.message.slice(0, 1000) : 'Erreur inattendue.');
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
