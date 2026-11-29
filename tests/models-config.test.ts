import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it, vi } from 'vitest';
import { Store } from '../src/db/store.ts';
import { Execution } from '../src/features/execution/execution.ts';
import { readLibrary } from '../src/features/registry/registry.ts';
import { OllamaSupervisor } from '../src/integrations/ollama-supervisor.ts';
import { buildModelsJson } from '../src/integrations/pi.ts';
import { createApp } from '../src/server/app.ts';

const root = fileURLToPath(new URL('../', import.meta.url));

it('charge config/models.json, sélectionne le modèle du workflow et refuse un modèle inconnu', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-lab-models-'));
  try {
    for (const entry of ['fixtures', 'agents', 'skills']) {
      cpSync(join(root, entry), join(dir, entry), { recursive: true });
    }
    mkdirSync(join(dir, 'config'));
    mkdirSync(join(dir, 'workflows'));
    writeFileSync(
      join(dir, 'config/models.json'),
      JSON.stringify({
        defaultModel: 'qwen3.5:4b',
        models: [
          { id: 'qwen3.5:4b', contextWindow: 8192, maxTokens: 1024, reasoning: false },
          { id: 'qwen3.5:9b', contextWindow: 16384, maxTokens: 2048, reasoning: false },
        ],
      }),
    );
    const base = {
      title: 'Doc test',
      description: 'Synthetic',
      fixture: 'greeting',
      agent: 'documentation',
      timeoutSeconds: 60,
      steps: [
        { id: 'prepare', label: 'Prep', description: 'Prep', kind: 'prepare' },
        { id: 'document', label: 'Doc', description: 'Doc', kind: 'pi' },
        { id: 'verify', label: 'Verify', description: 'Verify', kind: 'verify' },
      ],
    };
    writeFileSync(join(dir, 'workflows/custom.json'), JSON.stringify({ ...base, model: 'qwen3.5:9b' }));
    writeFileSync(join(dir, 'workflows/invalid.json'), JSON.stringify({ ...base, model: 'unknown:1b' }));

    const library = readLibrary(dir);
    expect(library.models?.map((m) => m.id)).toEqual(['qwen3.5:4b', 'qwen3.5:9b']);
    expect(library.workflows.map((w) => [w.id, w.model])).toEqual([['custom', 'qwen3.5:9b']]);
    expect(library.errors).toHaveLength(1);

    const parsed = JSON.parse(
      buildModelsJson({ id: 'qwen3.5:9b', contextWindow: 16384, maxTokens: 2048, reasoning: false }),
    );
    expect(parsed.providers.local.models[0]).toMatchObject({ id: 'qwen3.5:9b', contextWindow: 16384, maxTokens: 2048 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('désactive la supervision Ollama lorsque AGENT_LAB_OLLAMA=off', async () => {
  const prev = process.env.AGENT_LAB_OLLAMA;
  process.env.AGENT_LAB_OLLAMA = 'off';
  try {
    const supervisor = new OllamaSupervisor(root);
    expect(await supervisor.start()).toBe('disabled');
    await supervisor.close();
  } finally {
    if (prev === undefined) delete process.env.AGENT_LAB_OLLAMA;
    else process.env.AGENT_LAB_OLLAMA = prev;
  }
});

it('autorise la surcharge de modèle à la volée sur un workflow Pi et la refuse sinon', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-lab-model-api-'));
  let store: Store | undefined;
  try {
    store = new Store(join(dir, 'test.sqlite'));
    const execution = new Execution(root, store);
    const start = vi.spyOn(execution, 'start').mockReturnValue('12345678-1234-4123-8123-123456789abc');
    const app = createApp(root, store, execution, new AbortController().signal);
    const origin = 'http://127.0.0.1:4173';
    const headers = { Host: '127.0.0.1:4173', Origin: origin, 'Content-Type': 'application/json' };

    const ok = await app.request(`${origin}/api/runs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workflowId: 'greeting-doc', model: 'qwen3.5:9b' }),
    });
    expect(ok.status).toBe(201);
    expect(start.mock.calls[0][3]?.id).toBe('qwen3.5:9b');

    const unknown = await app.request(`${origin}/api/runs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workflowId: 'greeting-doc', model: 'nonexistent:1b' }),
    });
    expect(unknown.status).toBe(400);

    const deterministic = await app.request(`${origin}/api/runs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ workflowId: 'git-guardian', model: 'qwen3.5:9b' }),
    });
    expect(deterministic.status).toBe(400);
  } finally {
    store?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
