import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Store } from '../../src/db/store.ts';
import { Execution } from '../../src/features/execution/execution.ts';
import { readLibrary } from '../../src/features/registry/registry.ts';

const source = resolve('.');
const root = mkdtempSync(join(source, '.local/srt-engine-'));
let store: Store | undefined;
let execution: Execution | undefined;
try {
  for (const entry of ['fixtures', 'src', 'scripts', 'package-lock.json', 'agents', 'workflows', 'skills']) {
    cpSync(join(source, entry), join(root, entry), { recursive: true });
  }
  symlinkSync(join(source, 'node_modules'), join(root, 'node_modules'));
  mkdirSync(join(root, 'data/runs'), { recursive: true });
  store = new Store(join(root, 'data/test.sqlite'));
  execution = new Execution(root, store);
  const library = readLibrary(root);
  const workflow = library.workflows.find(item => item.id === 'greeting-doc');
  if (!workflow) throw new Error(JSON.stringify(library.errors));
  const agent = library.agents.find(item => item.id === workflow.agent)!;
  const skills = workflow.skills.map(id => library.skills.find(item => item.id === id)!);
  const awaitRun = async (id: string) => {
    const end = Date.now() + 180_000;
    while (store!.active(id) && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 100));
    if (store!.active(id)) throw new Error('Délai dépassé');
    return store!.get(id)!;
  };
  const successId = execution.start(workflow, agent.instructions, skills)!;
  const success = await awaitRun(successId);
  if (success.status !== 'succeeded') throw new Error(`Échec du workflow: ${success.error} ${readFileSync(join(root, "data/runs", successId, "pi.stderr"), "utf8").slice(-3000)}`);
  const successEvents = store.events(successId, 0, 1000);
  if (!successEvents.some(event => event.type === 'validation.completed' && event.payload.passed === true)) {
    throw new Error('Validation absente');
  }
  const stopId = execution.start(workflow, agent.instructions, skills)!;
  const until = Date.now() + 15000;
  while (!store.events(stopId, 0, 1000).some(event => event.type === 'agent.started') && Date.now() < until && store.active(stopId)) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  if (!store.events(stopId, 0, 1000).some(event => event.type === 'agent.started')) throw new Error('Agent non démarré avant l’arrêt');
  const processList = execFileSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' });
  const match = processList.split('\n').find(line => line.includes('sandbox-runtime/dist/cli.js') && line.includes(stopId));
  if (!match) throw new Error('Processus SRT introuvable pour le test d’arrêt');
  const sandboxPid = Number(match.trim().split(/\s+/)[0]);
  if (!execution.stop(stopId)) throw new Error('Arrêt non accepté');
  const stopped = await awaitRun(stopId);
  if (stopped.status !== 'cancelled') throw new Error(`Arrêt inattendu: ${JSON.stringify(stopped)}`);
  const groupRemaining = execFileSync('/bin/ps', ['-axo', 'pgid='], { encoding: 'utf8' })
    .split('\n').some(line => Number(line.trim()) === sandboxPid);
  if (groupRemaining) throw new Error('Un processus du groupe SRT reste actif après arrêt');
  console.log(JSON.stringify({ workflow: success.status, validation: true, stop: stopped.status }));
} finally {
  await execution?.close();
  store?.close();
  rmSync(root, { recursive: true, force: true });
}
