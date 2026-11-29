import { existsSync, lstatSync, realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRequestListener } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Store } from '../db/store.ts';
import { Execution, localDirectory } from '../features/execution/execution.ts';
import { MacMonitor } from '../integrations/macmon.ts';
import { OllamaSupervisor } from '../integrations/ollama-supervisor.ts';
import { createApp } from './app.ts';

if (process.platform !== 'darwin' || !existsSync('/usr/bin/sandbox-exec')) {
  throw new Error('Agent Lab requiert macOS et sandbox-exec.');
}
process.umask(0o077);
const root = realpathSync(fileURLToPath(new URL('../../', import.meta.url)));
const shutdown = new AbortController();
let listener: ReturnType<typeof getRequestListener> | undefined;
const server = createServer((request, response) => listener?.(request, response));
server.headersTimeout = 10000;
server.requestTimeout = 10000;

server.on('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});

server.listen(4173, '127.0.0.1', () => {
  try {
    const data = join(root, 'data');
    localDirectory(data);
    localDirectory(join(data, 'runs'));
    const database = join(data, 'agent-lab.sqlite');
    for (const path of [database, database + '-wal', database + '-shm', database + '-journal']) {
      const stat = lstatSync(path, { throwIfNoEntry: false });
      if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error('Fichier SQLite local invalide.');
    }
    const store = new Store(database);
    store.reconcile();
    const execution = new Execution(root, store);
    const monitor = new MacMonitor(root);
    monitor.start();
    const ollama = new OllamaSupervisor(root);
    void ollama.start();
    const app = createApp(root, store, execution, shutdown.signal, monitor);
    const dist = join(root, 'dist');
    app.get('/assets/*', serveStatic({ root: dist }));
    app.get('/', serveStatic({ path: join(dist, 'index.html') }));
    app.get('/', (c) => c.text('Compiler l’interface avec npm run build ou démarrer Vite avec npm run dev.', 503));
    app.onError((error, c) => {
      console.error(error.message);
      return c.json({ error: 'Erreur locale du serveur.' }, 500);
    });
    listener = getRequestListener(app.fetch);
    console.log('Agent Lab · http://127.0.0.1:4173');
    const stop = async () => {
      if (shutdown.signal.aborted) return;
      shutdown.abort();
      monitor.close();
      server.close();
      server.closeAllConnections();
      await execution.close();
      await ollama.close();
      store.close();
    };
    process.on('SIGINT', () => void stop());
    process.on('SIGTERM', () => void stop());
  } catch (error) {
    server.close();
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
});
