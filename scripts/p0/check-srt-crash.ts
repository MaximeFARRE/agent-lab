import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmdirSync, rmSync, symlinkSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join, resolve } from 'node:path';
import { Store } from '../../src/db/store.ts';
import { Execution } from '../../src/features/execution/execution.ts';
import { readLibrary } from '../../src/features/registry/registry.ts';

const source = resolve('.');
if (process.argv[2] === 'child') {
  const root = process.argv[3];
  const store = new Store(join(root, 'data/test.sqlite'));
  const execution = new Execution(root, store);
  const library = readLibrary(root);
  const workflow = library.workflows.find(w => w.id === 'greeting-doc')!;
  const agent = library.agents.find(a => a.id === workflow.agent)!;
  const skills = workflow.skills.map(id => library.skills.find(skill => skill.id === id)!);
  console.log(execution.start(workflow, agent.instructions, skills));
  setInterval(() => {}, 1000);
} else {
  const root = mkdtempSync(join(source, '.local/srt-crash-'));
  let group = 0;
  let supervisor: ReturnType<typeof spawn> | undefined;
  try {
    for (const entry of ['fixtures', 'src', 'scripts', 'package-lock.json', 'agents', 'workflows', 'skills']) {
      cpSync(join(source, entry), join(root, entry), { recursive: true });
    }
    symlinkSync(join(source, 'node_modules'), join(root, 'node_modules'));
    mkdirSync(join(root, 'data/runs'), { recursive: true });
    supervisor = spawn(process.execPath, [join(source, 'scripts/p0/check-srt-crash.ts'), 'child', root],
      { cwd: source, stdio: ['ignore', 'pipe', 'pipe'] });
    const reader = createInterface({ input: supervisor.stdout! });
    const [id] = await Promise.race([once(reader, 'line'), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Superviseur indisponible')), 10000).unref())]);
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline && !group) {
      const list = execFileSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' });
      const line = list.split('\n').find(row => row.includes('sandbox-runtime/dist/cli.js') && row.includes(String(id)));
      if (line) group = Number(line.trim().split(/\s+/)[0]);
      else await new Promise(resolve => setTimeout(resolve, 50));
    }
    if (!group) throw new Error('Processus SRT absent');
    const trace = join(root, 'data/runs', String(id), 'pi.jsonl');
    const readyUntil = Date.now() + 20000;
    while (Date.now() < readyUntil && (!existsSync(trace) || !readFileSync(trace, 'utf8').includes('\"type\":\"agent_start\"'))) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!existsSync(trace) || !readFileSync(trace, 'utf8').includes('\"type\":\"agent_start\"')) throw new Error('Agent Pi non démarré');
    const exited = once(supervisor, 'exit');
    supervisor.kill('SIGKILL');
    await exited;
    const deadlineExit = Date.now() + 8000;
    let remaining = true;
    while (Date.now() < deadlineExit) {
      const list = execFileSync('/bin/ps', ['-axo', 'pgid='], { encoding: 'utf8' });
      remaining = list.split('\n').some(line => Number(line.trim()) === group);
      if (!remaining) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (remaining) throw new Error('Des processus SRT survivent au crash du superviseur');
    group = 0;
    const settings = JSON.parse(readFileSync(join(root, 'data/runs', String(id), 'sandbox-settings.json'), 'utf8'));
    const runtime = settings.filesystem.allowWrite.at(-1) as string;
    if (!/^\/private\/tmp\/agent-lab-srt-[A-Za-z0-9]{6}$/.test(runtime)) throw new Error('Répertoire temporaire inattendu');
    rmdirSync(runtime); // Only remove an empty directory created for this test.
    const store = new Store(join(root, 'data/test.sqlite'));
    try {
      store.reconcile();
      if (store.get(String(id))?.status !== 'interrupted') throw new Error('Réconciliation absente');
    } finally { store.close(); }
    console.log(JSON.stringify({ crash: 'interrupted', processGroup: 'stopped' }));
  } finally {
    if (supervisor && supervisor.exitCode === null && supervisor.signalCode === null) supervisor.kill('SIGKILL');
    if (group) { try { process.kill(-group, 'SIGKILL'); } catch { /* group already gone */ } }
    rmSync(root, { recursive: true, force: true });
  }
}
