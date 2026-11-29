import { spawn } from 'node:child_process';
import { appendFileSync, closeSync, mkdtempSync, openSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ModelDefinition, RunEvent } from '../shared/contracts.ts';
import { asRecord as record } from '../shared/record.ts';
import { normalizePi } from './pi-events.ts';
import { proxyWrapper, syntheticSandbox } from './sandbox.ts';

export const defaultModel: ModelDefinition = {
  id: 'qwen3.5:4b',
  contextWindow: 8192,
  maxTokens: 1024,
  reasoning: false,
};
export const model = defaultModel.id;
export const harness = 'Pi RPC 1.6.1';
export const endpoint = 'http://127.0.0.1:19478';
const budget = 8 * 1024 * 1024;
export function buildModelsJson(selected: ModelDefinition = defaultModel): string {
  return JSON.stringify({
    providers: {
      local: {
        baseUrl: `${endpoint}/v1`,
        api: 'openai-completions',
        apiKey: 'local',
        models: [
          {
            id: selected.id,
            contextWindow: selected.contextWindow,
            maxTokens: selected.maxTokens,
            reasoning: selected.reasoning,
          },
        ],
      },
    },
  });
}
export const modelsJson = buildModelsJson(defaultModel);
export const settingsJson = JSON.stringify({ retry: { enabled: false }, compaction: { enabled: false } });
export const minimalEnv = (home: string) => ({
  HOME: home,
  TMPDIR: home,
  PATH: '/usr/bin:/bin:/opt/homebrew/bin',
  LANG: 'en_US.UTF-8',
});

interface PiRun {
  root: string;
  directory: string;
  instructions: string;
  modelId?: string;
  extension?: string;
  tools?: string;
  attempt?: number;
  skillNames?: string[];
  signal: AbortSignal;
  event: (sequence: number, type: string, payload: RunEvent['payload']) => void;
}

export async function runPi({
  root,
  directory,
  instructions,
  modelId = model,
  extension = 'fixture-tools.mjs',
  tools = 'read_fixture,edit_fixture',
  attempt = 1,
  skillNames = [],
  signal,
  event,
}: PiRun): Promise<void> {
  signal.throwIfAborted();
  const runtime = mkdtempSync('/private/tmp/agent-lab-srt-');
  try {
    await runPiInSandbox(
      { root, directory, instructions, modelId, extension, tools, attempt, skillNames, signal, event },
      runtime,
    );
  } finally {
    rmSync(runtime, { recursive: true, force: true });
  }
}

async function runPiInSandbox(
  {
    root,
    directory,
    instructions,
    modelId = model,
    extension = 'fixture-tools.mjs',
    tools = 'read_fixture,edit_fixture',
    attempt = 1,
    skillNames = [],
    signal,
    event,
  }: PiRun,
  runtime: string,
) {
  const cwd = join(directory, 'repo');
  const agent = join(directory, 'agent');
  const scratch = join(directory, 'tmp');
  const dependencies = realpathSync(join(root, 'node_modules'));
  const sandboxSettings = join(directory, 'sandbox-settings.json');
  writeFileSync(sandboxSettings, JSON.stringify(syntheticSandbox(root, directory, runtime)), { mode: 0o600 });
  const args = [
    join(dependencies, '@anthropic-ai/sandbox-runtime/dist/cli.js'),
    '--settings',
    sandboxSettings,
    '--',
    '/bin/sh',
    '-c',
    proxyWrapper,
    'sh',
    process.execPath,
    join(dependencies, '@earendil-works/pi-coding-agent/dist/bundle/cli.js'),
    '--provider',
    'local',
    '--model',
    modelId,
    '--mode',
    'rpc',
    '--no-session',
    '--offline',
    '--no-mcp',
    '--no-extensions',
    '--no-skills',
    '--no-prompt-templates',
    '--no-context-files',
    ...skillNames.flatMap((name) => ['--skill', join(agent, 'skills', name, 'SKILL.md')]),
    '--extension',
    join(agent, extension),
    '--no-builtin-tools',
    '--tools',
    tools,
    '--thinking',
    'off',
  ];
  const suffix = attempt === 1 ? '' : `-${attempt}`;
  const raw = openSync(join(directory, `pi${suffix}.jsonl`), 'wx', 0o600);
  try {
    const errors = openSync(join(directory, `pi${suffix}.stderr`), 'wx', 0o600);
    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawn(process.execPath, args, {
          cwd,
          detached: true,
          env: {
            ...minimalEnv(scratch),
            TMPDIR: runtime,
            PI_CODING_AGENT_DIR: agent,
            PI_OFFLINE: '1',
            PI_SKIP_VERSION_CHECK: '1',
            PI_TELEMETRY: '0',
            NODE_USE_ENV_PROXY: '1',
          },
        });
        let exitTimer: NodeJS.Timeout | undefined;
        let killTimer: NodeJS.Timeout | undefined;
        let failure: Error | undefined;
        let success = false;
        let stopReason = '';
        let stopError: string | undefined;
        let buffer = '';
        let sequence = 0;
        let received = 0;
        let stderrBytes = 0;
        let turnStart: number | undefined;
        let firstDelta: number | undefined;
        let chunkNumber = 0;
        let turnStartChunk: number | undefined;
        let firstDeltaChunk: number | undefined;

        function signalGroup(kind: NodeJS.Signals) {
          if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
          try {
            process.kill(-child.pid, kind);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
          }
        }

        function stop(graceMs: number) {
          if (exitTimer || killTimer) return;
          exitTimer = setTimeout(() => {
            signalGroup('SIGTERM');
            killTimer = setTimeout(() => signalGroup('SIGKILL'), 1000);
          }, graceMs);
        }

        function send(command: Record<string, unknown>) {
          if (!child.stdin.destroyed && !child.stdin.writableEnded) child.stdin.write(JSON.stringify(command) + '\n');
        }

        function abort() {
          send({ id: 'stop', type: 'abort' });
          stop(2000);
        }

        function fail(error: Error) {
          failure ??= error;
          child.stdin.end();
          stop(250);
        }

        child.on('error', fail);
        child.stdin.on('error', (error: Error) => {
          if (!signal.aborted && !success) fail(error);
        });
        child.stderr.on('data', (chunk: Buffer) => {
          const limit = 64 * 1024;
          if (stderrBytes >= limit) return;
          try {
            appendFileSync(errors, chunk.subarray(0, limit - stderrBytes));
            stderrBytes += chunk.length;
          } catch (error) {
            fail(error as Error);
          }
        });
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk: string) => {
          if (failure) return;
          chunkNumber++;
          try {
            received += Buffer.byteLength(chunk);
            if (received > budget) throw new Error('La trace Pi dépasse 8 Mio.');
            const lines = (buffer + chunk).split('\n');
            buffer = lines.pop()!;
            for (const line of lines) {
              appendFileSync(raw, line + '\n');
              sequence++;
              const native = record(JSON.parse(line));
              if (native.type === 'turn_start') {
                turnStart = performance.now();
                turnStartChunk = chunkNumber;
                firstDelta = undefined;
                firstDeltaChunk = undefined;
              }
              if (
                native.type === 'message_update' &&
                firstDelta === undefined &&
                turnStart !== undefined &&
                ['text_delta', 'thinking_delta', 'toolcall_delta'].includes(
                  String(record(native.assistantMessageEvent).type),
                )
              ) {
                firstDelta = performance.now();
                firstDeltaChunk = chunkNumber;
              }
              for (const projected of normalizePi(native)) event(sequence, projected.type, projected.payload);
              if (
                native.type === 'message_end' &&
                record(native.message).role === 'assistant' &&
                turnStart !== undefined
              ) {
                const end = performance.now();
                const rawOutput = record(record(native.message).usage).output;
                const outputTokens =
                  typeof rawOutput === 'number' && Number.isSafeInteger(rawOutput) && rawOutput > 0 ? rawOutput : null;
                const generationMs =
                  firstDelta === undefined || firstDeltaChunk === chunkNumber ? null : end - firstDelta;
                const latency =
                  firstDelta === undefined || turnStartChunk === firstDeltaChunk ? null : firstDelta - turnStart;
                event(sequence, 'model.timing', {
                  firstTokenLatencyMs: latency,
                  generationMs,
                  outputTokens,
                  tokensPerSecond: generationMs && outputTokens ? (outputTokens * 1000) / generationMs : null,
                });
                turnStart = undefined;
                firstDelta = undefined;
              }
              if (native.type === 'response' && native.id === 'skills') {
                const commands = record(native.data).commands;
                if (native.success !== true || !Array.isArray(commands))
                  throw new Error('Inventaire des skills Pi indisponible.');
                const loaded = commands
                  .map(record)
                  .filter((item) => item.source === 'skill')
                  .map((item) => String(item.name).replace(/^skill:/, ''))
                  .sort();
                if (JSON.stringify(loaded) !== JSON.stringify([...skillNames].sort())) {
                  throw new Error('Les skills chargés par Pi ne correspondent pas à la sélection.');
                }
                event(sequence, 'skills.loaded', { skills: loaded });
                if (!signal.aborted) send({ id: 'document', type: 'prompt', message: instructions });
              }
              if (native.type === 'response' && native.id === 'document') {
                if (native.success !== true || record(native.data).disposition === 'handled') {
                  throw new Error('Pi a refusé la consigne documentaire.');
                }
              }
              if (native.type === 'message_end' && record(native.message).role === 'assistant') {
                const message = record(native.message);
                stopReason = String(message.stopReason);
                stopError = typeof message.errorMessage === 'string' ? message.errorMessage.slice(0, 500) : undefined;
              }
              if (native.type === 'agent_settled') {
                if (signal.aborted) {
                  child.stdin.end();
                  stop(500);
                } else if (native.aborted === true || stopReason !== 'stop') {
                  throw new Error(stopError || 'Pi s’est arrêté sans réponse finale.');
                } else {
                  success = true;
                  child.stdin.end();
                  stop(1500);
                }
              }
            }
          } catch (error) {
            fail(error instanceof Error ? error : new Error('Trace Pi invalide.'));
          }
        });
        child.on('close', (code, kind) => {
          clearTimeout(exitTimer);
          clearTimeout(killTimer);
          signal.removeEventListener('abort', abort);
          if (signal.aborted) reject(signal.reason);
          else if (failure) reject(failure);
          else if (!success || code !== 0)
            reject(new Error(`Pi s’est arrêté (${kind ?? code}) avant une fin RPC valide. Voir pi${suffix}.stderr.`));
          else resolve();
        });
        signal.addEventListener('abort', abort, { once: true });
        send({ id: 'skills', type: 'get_commands' });
      });
    } finally {
      closeSync(errors);
    }
  } finally {
    closeSync(raw);
  }
}
