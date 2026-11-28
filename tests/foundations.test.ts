import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Store } from '../src/db/store.ts';
import { Execution } from '../src/features/execution/execution.ts';
import { readGreeting } from '../src/integrations/greeting.ts';
import { normalizePi } from '../src/features/monitoring/pi-events.ts';
import { readLibrary } from '../src/features/registry/registry.ts';
import { createApp } from '../src/server/app.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const workflow = readLibrary(root).workflows.find((item) => item.id === 'greeting-doc')!;
let directory: string;
let store: Store;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'agent-lab-tests-'));
  store = new Store(join(directory, 'test.sqlite'));
});

afterEach(() => {
  store.close();
  rmSync(directory, { recursive: true, force: true });
});

function createRun() {
  const id = randomUUID();
  store.create({ id, workflow, agentInstructions: 'Synthetic test', revision: null, fingerprint: 'test', harness: 'Pi RPC', model: 'local' });
  return id;
}

describe('registre synthétique', () => {
  it('découvre un nouveau workflow et écarte les projets, horaires et définitions par lien', () => {
    cpSync(join(root, 'fixtures'), join(directory, 'fixtures'), { recursive: true });
    mkdirSync(join(directory, 'skills/sample'), { recursive: true });
    writeFileSync(join(directory, 'skills/sample/SKILL.md'), '---\nname: sample\ndescription: Synthetic\n---\nVerify the greeting.');
    mkdirSync(join(directory, 'agents'));
    mkdirSync(join(directory, 'workflows'));
    writeFileSync(join(directory, 'agents', 'documentation.md'), 'Synthetic only.');
    const draft = { title: 'Nouveau workflow', description: 'Synthetic only', agent: 'documentation', fixture: 'greeting', timeoutSeconds: 60, steps: workflow.steps };
    for (const [name, definition] of [
      ['new-workflow', draft],
      ['schedule', { ...draft, schedule: '0 3 * * *' }],
      ['project', { ...draft, projectPath: '/synthetic/external' }],
      ['external', { ...draft, fixture: '/synthetic/external' }],
      ['timeout', { ...draft, timeoutSeconds: 181 }],
    ] as const) writeFileSync(join(directory, 'workflows', name + '.json'), JSON.stringify(definition));
    symlinkSync('new-workflow.json', join(directory, 'workflows', 'linked.json'));

    const library = readLibrary(directory);
    expect(library.workflows.map((entry) => entry.id)).toEqual(['new-workflow']);
    expect(library.errors).toHaveLength(5);
    expect(library.skills.map((item) => item.id)).toEqual(['sample']);
    expect(library.fixture?.files).toEqual(['README.md', 'greet.sh']);
    expect(library.workflows[0].steps.map((step) => step.id)).toEqual(['prepare', 'document', 'verify']);
  });

  it('refuse des octets modifiés et les répertoires de fixture redirigés', () => {
    expect(readGreeting(root).map((file) => file.name)).toEqual(['README.md', 'greet.sh']);
    mkdirSync(join(directory, 'fixtures/greeting'), { recursive: true });
    writeFileSync(join(directory, 'fixtures/greeting/README.md'), 'only synthetic data');
    expect(() => readGreeting(directory)).toThrow('Contenu de fixture invalide');
    rmSync(join(directory, 'fixtures/greeting'), { recursive: true });
    symlinkSync(join(root, 'fixtures/greeting'), join(directory, 'fixtures/greeting'));
    expect(() => readGreeting(directory)).toThrow('Répertoire de fixture invalide');
  });

  it('verrouille les chemins au niveau des outils Pi et rejette un lien dans la copie', () => {
    const repo = join(directory, 'repo');
    cpSync(join(root, 'fixtures/greeting'), repo, { recursive: true });
    writeFileSync(join(directory, 'canary.txt'), 'SYNTHETIC CANARY');
    const extension = new URL('../src/integrations/fixture-tools.mjs', import.meta.url).href;
    const program = `
      import assert from 'node:assert/strict';
      import { unlinkSync, symlinkSync } from 'node:fs';
      import install from ${JSON.stringify(extension)};
      const tools = {};
      install({ registerTool: (tool) => { tools[tool.name] = tool; } });
      const input = (path) => ({ path, edits: [{ oldText: "hello.sh", newText: "greet.sh" }] });
      const read = (path) => Promise.resolve().then(() => tools.read_fixture.execute('read', { path }));
      const edit = (path) => Promise.resolve().then(() => tools.edit_fixture.execute('edit', input(path)));
      await assert.rejects(read('../canary.txt'), /fixture/);
      await assert.rejects(edit('greet.sh'), /Only README.md/);
      await assert.rejects(edit('../canary.txt'), /Only README.md/);
      await edit('README.md');
      assert.match((await read('README.md')).content[0].text, /greet.sh/);
      unlinkSync('README.md');
      symlinkSync('../canary.txt', 'README.md');
      await assert.rejects(read('README.md'), /ELOOP/);
      await assert.rejects(edit('README.md'), /ELOOP/);
    `;
    const probe = spawnSync(process.execPath, ['--input-type=module', '-e', program], {
      cwd: repo, env: { HOME: directory, PATH: '/usr/bin:/bin' }, encoding: 'utf8', timeout: 5000,
    });
    expect(probe.status, probe.stderr).toBe(0);
  });

  it('autorise la lecture du skill sélectionné sans autoriser une autre cible', () => {
    const repo = join(directory, 'repo');
    const agent = join(directory, 'agent');
    cpSync(join(root, 'fixtures/greeting'), repo, { recursive: true });
    mkdirSync(join(agent, 'skills/selected'), { recursive: true });
    const skill = join(agent, 'skills/selected/SKILL.md');
    writeFileSync(skill, 'Selected synthetic skill');
    const other = join(directory, 'unselected.md');
    writeFileSync(other, 'Other synthetic text');
    const extension = new URL('../src/integrations/fixture-tools.mjs', import.meta.url).href;
    const program = `
      import assert from 'node:assert/strict';
      import install from ${JSON.stringify(extension)};
      const tools = {};
      install({ registerTool: (tool) => { tools[tool.name] = tool; } });
      const read = (path) => Promise.resolve().then(() => tools.read_fixture.execute('read', { path }));
      assert.match((await read(${JSON.stringify(skill)})).content[0].text, /Selected synthetic skill/);
      await assert.rejects(read(${JSON.stringify(other)}), /selected skill/);
    `;
    const probe = spawnSync(process.execPath, ['--input-type=module', '-e', program], {
      cwd: repo, env: { HOME: directory, PATH: '/usr/bin:/bin', PI_CODING_AGENT_DIR: agent }, encoding: 'utf8', timeout: 5000,
    });
    expect(probe.status, probe.stderr).toBe(0);
  });
});

describe('migration et projection', () => {
  it('déduplique les échantillons et intègre seulement les intervalles observés', () => {
    const id = createRun();
    const sample = { timestamp: '2026-01-01T00:00:00.000Z', cpuPercent: null, gpuPercent: null,
      memoryUsedBytes: null, memoryTotalBytes: null, memoryPressurePercent: null, cpuTemperatureC: null,
      gpuTemperatureC: null, systemPowerW: 10, chipPowerW: null };
    store.hardwareSample(sample);
    store.hardwareSample(sample);
    store.hardwareSample({ ...sample, timestamp: '2026-01-01T00:00:05.000Z', systemPowerW: 20 });
    store.hardwareSample({ ...sample, timestamp: '2026-01-01T00:00:25.000Z' });
    expect(store.get(id)?.hardware).toEqual({ samples: 3, coveredSeconds: 5, systemEnergyJoules: 100 });
    store.finish(id, 'succeeded');
    store.hardwareSample({ ...sample, timestamp: '2026-01-01T00:00:30.000Z' });
    expect(store.get(id)?.hardware.samples).toBe(3);
  });

  it('borne à 40 les échantillons matériels conservés par exécution', () => {
    const id = createRun();
    for (let index = 0; index < 45; index++) store.hardwareSample({ timestamp: new Date(1700000000000 + index * 5000).toISOString(),
      cpuPercent: null, gpuPercent: null, memoryUsedBytes: null, memoryTotalBytes: null, memoryPressurePercent: null,
      cpuTemperatureC: null, gpuTemperatureC: null, systemPowerW: null, chipPowerW: null });
    expect(store.get(id)?.hardware.samples).toBe(40);
  });

  it('borne la projection statistique à 500 exécutions', () => {
    for (let index = 0; index < 501; index++) {
      const id = createRun();
      store.finish(id, 'succeeded');
    }
    expect(store.analytics()).toHaveLength(500);
  });

  it('corrige la projection des anciens runs Git dont le modèle était étiqueté à tort', () => {
    const git = readLibrary(root).workflows.find((item) => item.id === 'git-guardian')!;
    const id = randomUUID();
    store.create({ id, workflow: git, agentInstructions: 'fixture', revision: null,
      fingerprint: 'fixture', model: 'qwen3.5:4b', harness: 'Pi RPC' });
    expect(store.get(id)).toMatchObject({ model: 'Non utilisé', harness: 'Git déterministe' });
    expect(store.analytics()[0]).toMatchObject({ model: 'Non utilisé', harness: 'Git déterministe' });
  });
  it('migre une base V0.1 et conserve ses événements et tentatives', () => {
    const path = join(directory, 'v1.sqlite');
    const old = new DatabaseSync(path);
    old.exec(readFileSync(join(root, 'src/db/001-initial.sql'), 'utf8'));
    old.exec(`PRAGMA user_version = 1;
      INSERT INTO runs VALUES ('old', 'test', 'Ancien', 'succeeded', '2026-01-01', '2026-01-01', NULL, '{}', '', NULL, 'hash', 'model', 'pi');
      INSERT INTO steps VALUES ('old', 'document', 'succeeded', NULL, NULL);
      INSERT INTO attempts VALUES ('old:pi', 'old', 'document');
      INSERT INTO events VALUES (1, 'event', 'old', 'document', 'old:pi', '2026-01-01', 'pi', 1, 'agent.started', '{}');`);
    old.close();
    const migrated = new Store(path);
    expect(migrated.events('old', 0, 10)).toHaveLength(1);
    migrated.addAttempt('old', 'document', 'old:pi:2');
    expect(migrated.piEvent('old', 1, 'agent.started', {}, 'document', 'old:pi:2')).toBe(true);
    expect(migrated.events('old', 0, 10)).toHaveLength(2);
    migrated.close();
  });

  it('supprime le répertoire temporaire après annulation sans supprimer les résultats', async () => {
    for (const entry of ['fixtures', 'src', 'scripts/p0', 'scripts/evaluate-p0-documentation.py', 'scripts/create-smoke-fixture.sh', 'package-lock.json']) {
      const destination = join(directory, entry);
      mkdirSync(join(destination, '..'), { recursive: true });
      cpSync(join(root, entry), destination, { recursive: true });
    }
    mkdirSync(join(directory, 'data/runs'), { recursive: true });
    const execution = new Execution(directory, store);
    const id = execution.start({ ...workflow, skills: [] }, 'Synthetic test')!;
    await Promise.resolve();
    execution.stop(id);
    await execution.close();
    expect(store.get(id)?.status).toBe('cancelled');
    expect(existsSync(join(directory, 'data/runs', id, 'repo/README.md'))).toBe(true);
    expect(existsSync(join(directory, 'data/runs', id, 'tmp'))).toBe(false);
  });
  it('déduplique un événement Pi et agrège les réponses achevées sans recalculer le total natif', () => {
    const id = createRun();
    expect(store.get(id)?.attemptCount).toBe(0);
    store.piEvent(id, 1, 'agent.started');
    expect(store.get(id)?.attemptCount).toBe(1);
    const [done, usage] = normalizePi({ type: 'message_end', message: {
      role: 'assistant', stopReason: 'stop', content: [{ type: 'thinking', thinking: 'private' }, { type: 'text', text: 'result' }],
      usage: { input: 7, output: 2, cacheRead: 3, totalTokens: 12 },
    } });
    expect(done.payload.text).toBe('result');
    expect(store.get(id)?.usage).toBeNull();
    expect(store.piEvent(id, 19, usage.type, usage.payload)).toBe(true);
    expect(store.piEvent(id, 19, usage.type, usage.payload)).toBe(false);
    store.piEvent(id, 26, usage.type, { input: 8, output: 4, cacheRead: 1, cacheWrite: 0, totalTokens: 13 });
    expect(store.get(id)?.usage).toEqual({ input: 15, output: 6, cacheRead: 4, cacheWrite: null, totalTokens: 25 });
    expect(normalizePi({ type: 'message_update', usage: { input: 123 } })).toEqual([]);
    expect(normalizePi({ type: 'message_end', message: { role: 'assistant', usage: { totalTokens: 0 } } }))
      .toHaveLength(1);
  });

  it('agrège les vitesses pondérées sans convertir une mesure absente en zéro', () => {
    const id = createRun();
    expect(store.get(id)?.timing.firstTokenLatencyMs).toBeNull();
    store.piEvent(id, 1, 'model.timing', { firstTokenLatencyMs: 100, generationMs: 1000, outputTokens: 10, tokensPerSecond: 10 });
    store.piEvent(id, 2, 'model.timing', { firstTokenLatencyMs: 300, generationMs: 3000, outputTokens: 60, tokensPerSecond: 20 });
    store.piEvent(id, 3, 'model.timing', { firstTokenLatencyMs: null, generationMs: null, outputTokens: null, tokensPerSecond: null });
    expect(store.get(id)?.timing).toEqual({ samples: 3, latencySamples: 2, speedSamples: 2, firstTokenLatencyMs: 200, tokensPerSecond: 17.5 });
  });

  it('réconcilie un arrêt inachevé après réouverture et empêche les exécutions concurrentes', () => {
    const id = createRun();
    expect(() => createRun()).toThrow();
    store.step(id, 'document', 'running');
    store.piEvent(id, 7, 'agent.started');
    expect(store.requestStop(id)).toBe(true);
    expect(store.requestStop(id)).toBe(false);
    store.close();
    store = new Store(join(directory, 'test.sqlite'));
    store.reconcile();
    store.reconcile();
    const run = store.get(id)!;
    expect(run.status).toBe('interrupted');
    expect(run.agentObserved).toBe(true);
    expect(run.steps.map((step) => step.status)).toEqual(['pending', 'interrupted', 'pending']);
    expect(store.events(id, 0, 75).filter((event) => event.type === 'run.interrupted')).toHaveLength(1);
    expect(createRun()).not.toBe(id);
  });

  it('ne réécrit pas une base provenant d’une migration inconnue', () => {
    const path = join(directory, 'future.sqlite');
    const future = new DatabaseSync(path);
    future.exec('PRAGMA user_version = 9');
    future.close();
    expect(() => new Store(path)).toThrow('Version SQLite inconnue');
  });
});

describe('API locale et flux', () => {
  const origin = 'http://127.0.0.1:4173';
  const headers = { Host: '127.0.0.1:4173', Origin: origin, 'Content-Type': 'application/json' };

  it('transmet au moteur uniquement les skills explicitement sélectionnés', async () => {
    for (const entry of ['fixtures', 'agents', 'workflows', 'skills']) {
      cpSync(join(root, entry), join(directory, entry), { recursive: true });
    }
    mkdirSync(join(directory, 'skills/unused'));
    writeFileSync(join(directory, 'skills/unused/SKILL.md'), 'UNSELECTED_SECRET_SYNTHETIC');
    const execution = new Execution(directory, store);
    const start = vi.spyOn(execution, 'start').mockReturnValue('12345678-1234-4123-8123-123456789abc');
    const app = createApp(directory, store, execution, new AbortController().signal);
    const response = await app.request(origin + '/api/runs', {
      method: 'POST', headers, body: JSON.stringify({ workflowId: 'greeting-doc' }),
    });
    expect(response.status).toBe(201);
    const instructions = start.mock.calls[0][1];
    expect(instructions).toContain('documentation-review');
    expect(instructions).not.toContain('UNSELECTED_SECRET_SYNTHETIC');
    expect(start.mock.calls[0][2]?.map((skill) => skill.id)).toEqual(['documentation-review']);
  });

  it('bloque les origines étrangères, les hôtes étrangers, les chemins, commandes et plannings', async () => {
    const app = createApp(root, store, new Execution(root, store), new AbortController().signal);
    const send = (path: string, body: object, requestHeaders = headers) => app.request(origin + path, {
      method: 'POST', headers: requestHeaders, body: JSON.stringify(body),
    });
    expect((await send('/api/runs', { workflowId: 'greeting-doc' }, { ...headers, Origin: 'https://elsewhere.example' })).status).toBe(403);
    expect((await send('/api/runs', { workflowId: 'greeting-doc' }, { ...headers, Origin: '' })).status).toBe(403);
    expect((await app.request(origin + '/api/library', { headers: { Host: 'elsewhere.example' } })).status).toBe(403);
    expect((await send('/api/runs', { workflowId: 'greeting-doc', command: 'echo ignored' })).status).toBe(400);
    expect((await send('/api/runs', { workflowId: 'greeting-doc', project: '/synthetic/external' })).status).toBe(400);
    expect((await send('/api/runs', { workflowId: '../../external' })).status).toBe(400);
    expect((await send('/api/runs', { workflowId: 'unregistered' })).status).toBe(404);
    expect((await send('/api/schedules', { workflowId: 'greeting-doc' })).status).toBe(404);
    expect(store.list()).toEqual([]);
  });

  it('pagine les traces et reprend strictement après Last-Event-ID jusqu’au terminal', async () => {
    const app = createApp(root, store, new Execution(root, store), new AbortController().signal);
    const id = createRun();
    for (let i = 1; i <= 90; i++) store.piEvent(id, i, 'test.observed', { i });
    store.finish(id, 'cancelled');
    const base = `${origin}/api/runs/${id}`;
    const page = await (await app.request(base + '/events', { headers })).json();
    expect(page.more).toBe(true);
    expect(page.items).toHaveLength(75);
    const before = await (await app.request(base + '/events?before=' + page.items[0].sequence, { headers })).json();
    expect(before.more).toBe(false);
    expect(before.items.at(-1).sequence).toBeLessThan(page.items[0].sequence);
    const after = String(page.items.at(-2).sequence);
    const response = await app.request(base + '/stream?after=0', { headers: { ...headers, 'Last-Event-ID': after } });
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const stream = await response.text();
    expect(stream).not.toContain(`id: ${after}\n`);
    expect(stream).toContain(`id: ${page.items.at(-1).sequence}\n`);
    expect(stream).toContain('run.cancelled');
    expect(stream).toContain('event: caught-up');
  });
});
