import { join } from 'node:path';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import type { Store } from '../db/store.ts';
import type { Execution } from '../features/execution/execution.ts';
import { ApprovalConflictError, approveRunPatch, rejectRunPatch } from '../features/projects/approval.ts';
import { type Project, readProjects } from '../features/projects/registry.ts';
import { identifier, modelId, readLibrary } from '../features/registry/registry.ts';
import type { MacMonitor } from '../integrations/macmon.ts';
import { ollamaStatus } from '../integrations/ollama-status.ts';
import { processMetrics } from '../integrations/processes.ts';

const browserOrigins = new Set(['http://127.0.0.1:4173', 'http://127.0.0.1:5173']);
const hosts = new Set(['127.0.0.1:4173', '127.0.0.1:5173']);
const limit = 75;
const cursor = z
  .string()
  .regex(/^\d{1,16}$/)
  .transform(Number)
  .pipe(z.number().int().nonnegative());
const runId = z.uuid();
const projectIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const launch = z.strictObject({
  workflowId: identifier,
  projectId: projectIdSchema.optional(),
  model: modelId.optional(),
});
const stop = z.strictObject({});

export function createApp(
  root: string,
  store: Store,
  execution: Execution,
  shutdown: AbortSignal,
  monitor?: MacMonitor,
) {
  const app = new Hono();
  let systemCache:
    | {
        until: number;
        promise: Promise<[Awaited<ReturnType<typeof processMetrics>>, Awaited<ReturnType<typeof ollamaStatus>>]>;
      }
    | undefined;

  app.use('*', async (c, next) => {
    const host = c.req.header('Host');
    if (!host || !hosts.has(host)) return c.json({ error: 'Hôte local requis.' }, 403);
    const origin = c.req.header('Origin');
    if (origin && !browserOrigins.has(origin)) return c.json({ error: 'Origine refusée.' }, 403);
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'no-referrer');
    c.header('X-Frame-Options', 'DENY');
    if (c.req.path.startsWith('/api/')) c.header('Cache-Control', 'no-store');
    return next();
  });

  app.use('/api/*', async (c, next) => {
    if (c.req.method === 'POST') {
      const origin = c.req.header('Origin');
      if (!origin || !browserOrigins.has(origin)) return c.json({ error: 'Origine locale requise.' }, 403);
      if (c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return c.json({ error: 'Une requête JSON est requise.' }, 415);
      }
      return bodyLimit({ maxSize: 1024 })(c, next);
    }
    return next();
  });

  app.get('/api/library', (c) => c.json(readLibrary(root)));
  app.get('/api/system', async (c) => {
    if (!systemCache || systemCache.until < Date.now()) {
      systemCache = { until: Date.now() + 3000, promise: Promise.all([processMetrics(), ollamaStatus()]) };
    }
    const [processes, ollama] = await systemCache.promise;
    return c.json({
      ...(monitor?.current() ?? { sample: null, error: 'Collecteur indisponible', intervalSeconds: 5 }),
      processes,
      ollama,
    });
  });
  app.get('/api/analytics', (c) => c.json({ items: store.analytics(), limit: 500 }));
  app.get('/api/runs', (c) => {
    const offset = cursor.safeParse(c.req.query('offset') ?? '0');
    if (!offset.success) return c.json({ error: 'Pagination invalide.' }, 400);
    const rows = store.list(31, offset.data);
    return c.json({ items: rows.slice(0, 30), more: rows.length > 30 });
  });

  app.post('/api/runs', async (c) => {
    const result = launch.safeParse(await c.req.json().catch(() => null));
    if (!result.success) return c.json({ error: 'Seul un identifiant de workflow synthétique est accepté.' }, 400);
    const library = readLibrary(root);
    const workflow = library.workflows.find(({ id }) => id === result.data.workflowId);
    if (!workflow) return c.json({ error: 'Workflow synthétique introuvable.' }, 404);
    if (workflow.steps.some((step) => step.kind === 'pi') && !library.fixture)
      return c.json({ error: 'La fixture synthétique est absente ou modifiée.' }, 409);
    const agent = library.agents.find(({ id }) => id === workflow.agent)!;
    const selected = (workflow.skills ?? []).map((id) => library.skills.find((skill) => skill.id === id)!);
    const instructions = [
      agent.instructions,
      ...selected.map((skill) => `Skill ${skill.id}:\n${skill.instructions}`),
    ].join('\n\n');
    const usesPi = workflow.steps.some((step) => step.kind === 'pi' || step.kind === 'project-pi');
    if (result.data.model && !usesPi) {
      return c.json({ error: 'Ce workflow déterministe n’utilise pas de modèle.' }, 400);
    }
    const requestedModel = result.data.model ?? workflow.model;
    const modelConfig = requestedModel ? library.models?.find((item) => item.id === requestedModel) : undefined;
    if (result.data.model && !modelConfig) {
      return c.json({ error: 'Modèle non déclaré dans config/models.json.' }, 400);
    }
    let projects: Project[] = [];
    if (workflow.fixture === 'project') {
      const registered = readProjects(join(root, 'data/projects.json'));
      const needsIsolatedWrite = workflow.steps.some((step) => step.kind === 'project-prepare');
      if (needsIsolatedWrite) {
        if (!result.data.projectId) return c.json({ error: 'Un projet cible doit être sélectionné.' }, 400);
        const target = registered.find((item) => item.id === result.data.projectId);
        if (!target) return c.json({ error: 'Projet enregistré introuvable.' }, 404);
        if (!target.permissions.isolatedWrite) {
          return c.json({ error: 'Écriture isolée non autorisée pour ce projet.' }, 403);
        }
        projects = [target];
      } else if (result.data.projectId) {
        const target = registered.find((item) => item.id === result.data.projectId);
        if (!target) return c.json({ error: 'Projet enregistré introuvable.' }, 404);
        if (!target.permissions.read) return c.json({ error: 'Lecture non autorisée pour ce projet.' }, 403);
        projects = [target];
      } else {
        projects = registered.filter((item) => item.permissions.read);
        if (!projects.length) return c.json({ error: 'Aucun projet enregistré avec permission de lecture.' }, 409);
      }
    } else if (result.data.projectId) {
      return c.json({ error: 'Ce workflow synthétique n’accepte pas de projet.' }, 400);
    }
    const id = execution.start(workflow, instructions, selected, modelConfig, projects);
    if (!id) return c.json({ error: 'Une exécution est déjà active ou le serveur s’arrête.' }, 409);
    return c.json({ id }, 201);
  });

  app.use('/api/runs/:id/*', async (c, next) => {
    const id = c.req.param('id');
    if (!runId.safeParse(id).success || !store.has(id)) return c.json({ error: 'Exécution introuvable.' }, 404);
    return next();
  });

  app.get('/api/runs/:id', (c) => c.json(store.get(c.req.param('id'))));
  app.post('/api/runs/:id/stop', async (c) => {
    if (!stop.safeParse(await c.req.json().catch(() => null)).success) {
      return c.json({ error: 'L’arrêt ne prend aucun paramètre.' }, 400);
    }
    if (!execution.stop(c.req.param('id'))) return c.json({ error: 'Cette exécution est terminée.' }, 409);
    return c.json({ accepted: true }, 202);
  });

  app.post('/api/runs/:id/approve', async (c) => {
    if (!stop.safeParse(await c.req.json().catch(() => null)).success) {
      return c.json({ error: 'L’approbation ne prend aucun paramètre.' }, 400);
    }
    try {
      approveRunPatch(root, store, c.req.param('id'));
      return c.json({ approved: true }, 200);
    } catch (error) {
      if (error instanceof ApprovalConflictError) return c.json({ error: error.message }, 409);
      return c.json({ error: error instanceof Error ? error.message : 'Approbation impossible.' }, 409);
    }
  });

  app.post('/api/runs/:id/reject', async (c) => {
    if (!stop.safeParse(await c.req.json().catch(() => null)).success) {
      return c.json({ error: 'Le rejet ne prend aucun paramètre.' }, 400);
    }
    try {
      rejectRunPatch(store, c.req.param('id'));
      return c.json({ rejected: true }, 200);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : 'Rejet impossible.' }, 409);
    }
  });

  app.get('/api/runs/:id/events', (c) => {
    const before = cursor.safeParse(c.req.query('before') ?? String(Number.MAX_SAFE_INTEGER));
    if (!before.success) return c.json({ error: 'Curseur invalide.' }, 400);
    const items = store.events(c.req.param('id'), before.data, limit + 1, 'before');
    return c.json({ items: items.slice(0, limit).reverse(), more: items.length > limit });
  });

  app.get('/api/runs/:id/stream', (c) => {
    const parsed = cursor.safeParse(c.req.header('Last-Event-ID') || c.req.query('after') || '0');
    if (!parsed.success) return c.json({ error: 'Curseur invalide.' }, 400);
    const id = c.req.param('id');
    c.header('Cache-Control', 'no-cache, no-transform');
    return streamSSE(c, async (stream) => {
      let last = parsed.data;
      let pulse = Date.now();
      await stream.writeSSE({ event: 'ready', data: '{}' });
      while (!stream.aborted && !shutdown.aborted) {
        const events = store.events(id, last, limit);
        for (const event of events) {
          await stream.writeSSE({ id: String(event.sequence), event: 'trace', data: JSON.stringify(event) });
          last = event.sequence;
        }
        if (events.length === limit) continue;
        if (!store.active(id)) {
          if (store.events(id, last, 1).length) continue;
          await stream.writeSSE({ event: 'caught-up', data: '{"terminal":true}' });
          break;
        }
        if (Date.now() - pulse > 10000) {
          await stream.write(': heartbeat\n\n');
          pulse = Date.now();
        }
        await stream.sleep(250);
      }
    });
  });

  app.all('/api/*', (c) => c.json({ error: 'Route introuvable.' }, 404));
  return app;
}
