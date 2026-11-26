import { execFile, execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Store } from '../../db/store.ts';
import { endpoint, harness, minimalEnv, model, modelsJson, runPi, settingsJson } from '../../integrations/pi.ts';
import type { Workflow } from '../../shared/contracts.ts';
import { readGreeting } from '../../integrations/greeting.ts';

const exec = promisify(execFile);
const inputs = [
  'src/integrations/fixture-tools.mjs',
  'scripts/p0/synthetic.sb', 'scripts/evaluate-p0-documentation.py', 'package-lock.json',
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

  start(workflow: Workflow, instructions: string) {
    if (this.active || this.closing) return undefined;
    if (workflow.fixture !== 'greeting') throw new Error('Seule la fixture greeting est autorisée.');
    const fingerprint = createHash('sha256').update(JSON.stringify({ workflow, instructions, modelsJson, settingsJson }));
    for (const path of inputs) fingerprint.update(path).update(readFileSync(join(this.root, path)));
    const id = randomUUID();
    this.store.create({ id, workflow, agentInstructions: instructions, revision: this.revision(),
      fingerprint: fingerprint.digest('hex'), harness, model });
    const controller = new AbortController();
    const done = Promise.resolve().then(() => this.run(id, workflow, instructions, controller))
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

  private async run(id: string, workflow: Workflow, instructions: string, controller: AbortController) {
    const signal = controller.signal;
    const stopAt = setTimeout(() => controller.abort(timedOut), workflow.timeoutSeconds * 1000);
    const directory = join(this.root, 'data/runs', id);
    let created = false;
    try {
      this.store.step(id, 'prepare', 'running');
      signal.throwIfAborted();
      mkdirSync(directory, { mode: 0o700 });
      created = true;
      for (const dir of ['repo', 'agent', 'tmp']) mkdirSync(join(directory, dir), { mode: 0o700 });
      for (const { name, bytes } of readGreeting(this.root)) {
        writeFileSync(join(directory, 'repo', name), bytes, { flag: 'wx', mode: 0o600 });
      }
      const agent = join(directory, 'agent');
      copyFileSync(join(this.root, 'src/integrations/fixture-tools.mjs'), join(agent, 'fixture-tools.mjs'));
      writeFileSync(join(agent, 'models.json'), modelsJson, { flag: 'wx', mode: 0o400 });
      writeFileSync(join(agent, 'settings.json'), settingsJson, { flag: 'wx', mode: 0o600 });
      this.store.step(id, 'prepare', 'succeeded');

      this.store.step(id, 'document', 'running');
      const availability = await fetch(`${endpoint}/api/show`, {
        method: 'POST', body: JSON.stringify({ model }), headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]), redirect: 'error',
      }).catch(() => null);
      signal.throwIfAborted();
      if (!availability?.ok) throw new Error('Modèle local indisponible. Démarrer npm run model avec qwen3.5:4b déjà installé.');
      await availability.body?.cancel();
      await runPi({ root: this.root, directory, instructions, signal, event: (sequence, type, payload) => {
        this.store.piEvent(id, sequence, type, payload);
      } });
      signal.throwIfAborted();
      this.store.step(id, 'document', 'succeeded');

      this.store.step(id, 'verify', 'running');
      const { stdout } = await exec('/usr/bin/python3', [
        join(this.root, 'scripts/evaluate-p0-documentation.py'), join(directory, 'repo'),
      ], { signal, timeout: 8000, maxBuffer: 8192, env: minimalEnv(join(directory, 'tmp')) }).catch((error) => {
        if (typeof error.stdout === 'string' && error.stdout.trim()) return { stdout: error.stdout };
        throw error;
      });
      signal.throwIfAborted();
      const checks = JSON.parse(stdout) as Record<string, boolean>;
      const passed = ['files', 'readme', 'script', 'output'].every((key) => checks[key] === true);
      this.store.labEvent(id, 'validation.completed', 'verify', { passed, checks });
      if (!passed) throw new Error('La fixture corrigée a échoué à la vérification indépendante.');
      this.store.step(id, 'verify', 'succeeded');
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
