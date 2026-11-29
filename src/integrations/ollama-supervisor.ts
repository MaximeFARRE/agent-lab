import { type ChildProcess, spawn } from 'node:child_process';
import { accessSync, constants, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { endpoint } from './pi.ts';

function isExecutableFile(path: string): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export class OllamaSupervisor {
  private root: string;
  private child?: ChildProcess;
  private runtime?: string;
  private closed = false;

  constructor(root: string) {
    this.root = root;
  }

  async start(): Promise<'disabled' | 'external' | 'started' | 'unavailable'> {
    if (process.env.AGENT_LAB_OLLAMA === 'off') return 'disabled';
    if (await this.isReachable()) return 'external';
    const candidates = (process.env.PATH ?? '')
      .split(':')
      .filter(Boolean)
      .map((part) => join(part, 'ollama'));
    const ollama = candidates.find(isExecutableFile);
    const modelStore = join(homedir(), '.ollama', 'models');
    if (!ollama || !existsSync(modelStore)) return 'unavailable';
    if (this.closed) return 'disabled';

    const runtime = mkdtempSync(join(tmpdir(), 'agent-lab-ollama-'));
    this.runtime = runtime;
    const keepAlive = process.env.AGENT_LAB_KEEP_ALIVE || '2m';
    this.child = spawn('/usr/bin/sandbox-exec', ['-f', join(this.root, 'scripts/p0/server.sb'), ollama, 'serve'], {
      stdio: 'ignore',
      env: {
        PATH: '/usr/bin:/bin:/opt/homebrew/bin',
        HOME: runtime,
        OLLAMA_MODELS: modelStore,
        OLLAMA_HOST: '127.0.0.1:19478',
        OLLAMA_NO_CLOUD: '1',
        OLLAMA_KEEP_ALIVE: keepAlive,
      },
    });
    this.child.on('exit', () => {
      this.child = undefined;
      this.cleanupRuntime();
    });
    this.child.on('error', () => {
      this.child = undefined;
      this.cleanupRuntime();
    });
    return 'started';
  }

  private async isReachable(): Promise<boolean> {
    try {
      const response = await fetch(`${endpoint}/api/version`, {
        signal: AbortSignal.timeout(500),
        redirect: 'error',
      });
      await response.body?.cancel();
      return response.ok;
    } catch {
      return false;
    }
  }

  private cleanupRuntime() {
    if (!this.runtime) return;
    const dir = this.runtime;
    this.runtime = undefined;
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* ignore cleanup error */
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    const child = this.child;
    if (!child) {
      this.cleanupRuntime();
      return;
    }
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(killTimer);
        this.cleanupRuntime();
        resolve();
      };
      child.once('exit', done);
      child.kill('SIGTERM');
      const killTimer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
        done();
      }, 1500);
      killTimer.unref();
    });
  }
}
