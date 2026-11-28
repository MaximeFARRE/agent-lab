import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Run, RunEvent, RunStatus, RunSummary, StepId, StepStatus, Usage, Workflow } from '../shared/contracts.ts';
import type { HardwareSample } from '../shared/contracts.ts';

const columns = `id, workflow_id AS workflowId, title, status,
  started_at AS startedAt, finished_at AS finishedAt, error`;
const eventColumns = `sequence, 1 AS schemaVersion, event_id AS eventId, run_id AS runId,
  step_id AS stepId, attempt_id AS attemptId, time AS timestamp, source,
  source_sequence AS sourceSequence, type, payload`;

type StoredEvent = Omit<RunEvent, 'sequence' | 'schemaVersion' | 'timestamp'>;
type NewRun = Pick<Run, 'id' | 'workflow' | 'agentInstructions' | 'revision' | 'fingerprint' | 'model' | 'harness'> & {
  provenance?: Record<string, unknown>;
};
type RunRow = RunSummary & Omit<NewRun, 'workflow'> & { definition: string };
type EventRow = Omit<RunEvent, 'payload'> & { payload: string };

export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path, { timeout: 2000 });
    try {
      this.db.exec('PRAGMA foreign_keys = ON;');
      this.transaction(() => {
        const { user_version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
        if (user_version > 2) throw new Error(`Version SQLite inconnue · ${user_version}`);
        if (user_version === 0) this.db.exec(readFileSync(new URL('./001-initial.sql', import.meta.url), 'utf8'));
        if (user_version < 2) this.db.exec(readFileSync(new URL('./002-attempts.sql', import.meta.url), 'utf8'));
        if (user_version < 2) this.db.exec('PRAGMA user_version = 2');
      });
      this.db.exec('PRAGMA journal_mode = WAL;');
    } catch (error) {
      this.close();
      throw error;
    }
  }

  private transaction<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private append(event: StoredEvent, now: string) {
    return this.db.prepare(`INSERT INTO events
      (event_id, run_id, step_id, attempt_id, time, source, source_sequence, type, payload)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (event_id) DO NOTHING`)
      .run(event.eventId, event.runId, event.stepId, event.attemptId, now, event.source, event.sourceSequence,
        event.type, JSON.stringify(event.payload)).changes === 1;
  }

  labEvent(runId: string, type: string, stepId: StepId | null, payload: RunEvent['payload'] = {}) {
    this.append({
      eventId: `${runId}:lab:${stepId ?? 'run'}:${type}`, runId, stepId,
      attemptId: null, source: 'lab', sourceSequence: null, type, payload,
    }, new Date().toISOString());
  }

  piEvent(runId: string, sourceSequence: number, type: string, payload: RunEvent['payload'] = {}, stepId: StepId = 'document', attemptId = `${runId}:pi`) {
    return this.append({
      eventId: `${attemptId}:${sourceSequence}:${type}`, runId, stepId, attemptId,
      source: 'pi', sourceSequence, type, payload,
    }, new Date().toISOString());
  }

  hardwareSample(sample: HardwareSample) {
    const current = this.db.prepare("SELECT id FROM runs WHERE status IN ('running','cancelling') LIMIT 1").get() as { id: string } | undefined;
    if (!current) return;
    const count = this.db.prepare("SELECT COUNT(*) AS count FROM events WHERE run_id = ? AND type = 'hardware.sample'")
      .get(current.id) as { count: number };
    if (count.count >= 40) return;
    this.append({ eventId: `${current.id}:hardware:${sample.timestamp}`, runId: current.id, stepId: null,
      attemptId: null, source: 'lab', sourceSequence: null, type: 'hardware.sample', payload: { ...sample } }, sample.timestamp);
  }

  private hardware(id: string) {
    const events = this.db.prepare("SELECT payload FROM events WHERE run_id = ? AND type = 'hardware.sample' ORDER BY sequence LIMIT 40")
      .all(id) as { payload: string }[];
    const samples = events.map((event) => JSON.parse(event.payload) as HardwareSample);
    let joules = 0, coveredSeconds = 0;
    for (let i = 1; i < samples.length; i++) {
      const seconds = (Date.parse(samples[i].timestamp) - Date.parse(samples[i - 1].timestamp)) / 1000;
      const power = samples[i].systemPowerW;
      if (seconds > 0 && seconds <= 7.5 && power !== null && Number.isFinite(power) && power >= 0) {
        joules += seconds * power;
        coveredSeconds += seconds;
      }
    }
    return { samples: samples.length, coveredSeconds, systemEnergyJoules: coveredSeconds ? joules : null };
  }

  private timing(id: string) {
    const row = this.db.prepare(`SELECT COUNT(*) AS samples,
      AVG(json_extract(payload, '$.firstTokenLatencyMs')) AS firstTokenLatencyMs,
      COUNT(json_extract(payload, '$.firstTokenLatencyMs')) AS latencySamples,
      COUNT(json_extract(payload, '$.tokensPerSecond')) AS speedSamples,
      SUM(CASE WHEN json_extract(payload, '$.tokensPerSecond') IS NOT NULL THEN json_extract(payload, '$.outputTokens') END) AS outputTokens,
      SUM(CASE WHEN json_extract(payload, '$.tokensPerSecond') IS NOT NULL THEN json_extract(payload, '$.generationMs') END) AS generationMs
      FROM events WHERE run_id = ? AND type = 'model.timing'`).get(id) as { samples: number; firstTokenLatencyMs: number | null; latencySamples: number; speedSamples: number; outputTokens: number | null; generationMs: number | null };
    return { samples: row.samples, latencySamples: row.latencySamples, speedSamples: row.speedSamples, firstTokenLatencyMs: row.firstTokenLatencyMs,
      tokensPerSecond: row.outputTokens !== null && row.generationMs ? row.outputTokens * 1000 / row.generationMs : null };
  }

  create(run: NewRun) {
    const now = new Date().toISOString();
    return this.transaction(() => {
      this.db.prepare(`INSERT INTO runs
        (id, workflow_id, title, status, started_at, definition, instructions, revision, fingerprint, model, harness)
        VALUES (?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?)`)
        .run(run.id, run.workflow.id, run.workflow.title, now, JSON.stringify(run.workflow),
          run.agentInstructions, run.revision, run.fingerprint, run.model, run.harness);
      const insertStep = this.db.prepare("INSERT INTO steps (run_id, id, status) VALUES (?, ?, 'pending')");
      for (const step of run.workflow.steps) insertStep.run(run.id, step.id);
      const piStep = run.workflow.steps.find((step) => step.kind === 'pi' || (!step.kind && step.id === 'document'));
      if (piStep) this.db.prepare('INSERT INTO attempts (id, run_id, step_id) VALUES (?, ?, ?)').run(`${run.id}:pi`, run.id, piStep.id);
      this.labEvent(run.id, 'run.started', null);
      if (run.provenance) this.labEvent(run.id, 'run.provenance', null, run.provenance);
    });
  }

  addAttempt(runId: string, stepId: StepId, attemptId: string) {
    this.db.prepare('INSERT INTO attempts (id, run_id, step_id) VALUES (?, ?, ?)').run(attemptId, runId, stepId);
  }

  step(id: string, stepId: StepId, status: Exclude<StepStatus, 'pending'>) {
    const now = new Date().toISOString();
    this.transaction(() => {
      const result = status === 'running'
        ? this.db.prepare("UPDATE steps SET status = 'running', started_at = ? WHERE run_id = ? AND id = ? AND status = 'pending'")
          .run(now, id, stepId)
        : this.db.prepare("UPDATE steps SET status = ?, finished_at = ? WHERE run_id = ? AND id = ? AND status = 'running'")
          .run(status, now, id, stepId);
      if (result.changes === 1) this.labEvent(id, status === 'running' ? 'step.started' : `step.${status}`, stepId);
    });
  }

  requestStop(id: string) {
    return this.transaction(() => {
      const result = this.db.prepare("UPDATE runs SET status = 'cancelling' WHERE id = ? AND status = 'running'").run(id);
      if (result.changes === 1) this.labEvent(id, 'run.cancelling', null);
      return result.changes === 1;
    });
  }

  finish(id: string, status: Exclude<RunStatus, 'running' | 'cancelling'>, error: string | null = null) {
    const now = new Date().toISOString();
    this.transaction(() => {
      const result = this.db.prepare(`UPDATE runs SET status = ?, finished_at = ?, error = ?
        WHERE id = ? AND status IN ('running', 'cancelling')`).run(status, now, error, id);
      if (result.changes === 0) return;
      const unfinished = this.db.prepare("SELECT id FROM steps WHERE run_id = ? AND status = 'running'").all(id) as { id: StepId }[];
      for (const step of unfinished) {
        this.db.prepare('UPDATE steps SET status = ?, finished_at = ? WHERE run_id = ? AND id = ?')
          .run(status, now, id, step.id);
        this.labEvent(id, `step.${status}`, step.id);
      }
      this.labEvent(id, `run.${status}`, null, error ? { error } : {});
    });
  }

  reconcile() {
    const active = this.db.prepare("SELECT id FROM runs WHERE status IN ('running','cancelling')").all() as { id: string }[];
    for (const { id } of active) this.finish(id, 'interrupted', 'Superviseur interrompu. Aucun redémarrage automatique.');
  }

  list(limit = 30, offset = 0): RunSummary[] {
    const rows = this.db.prepare(`SELECT ${columns} FROM runs ORDER BY started_at DESC, id DESC LIMIT ? OFFSET ?`)
      .all(limit, offset) as unknown as RunSummary[];
    const count = this.db.prepare("SELECT COUNT(DISTINCT attempt_id) AS count FROM events WHERE run_id = ? AND type = 'agent.started'");
    return rows.map((row) => ({ ...row, totalTokens: this.usage(row.id)?.totalTokens ?? null,
      attemptCount: (count.get(row.id) as { count: number }).count }));
  }

  analytics() {
    return this.list(500).map(({ id }) => this.get(id)).filter((run): run is Run => run !== undefined)
      .map((run) => {
        return { id: run.id, workflowId: run.workflowId, title: run.title, agent: run.workflow.agent,
          skills: run.workflow.skills ?? [], model: run.model, harness: run.harness, status: run.status,
          startedAt: run.startedAt, finishedAt: run.finishedAt, usage: run.usage, attemptCount: run.attemptCount,
          hardware: run.hardware, stopRequested: this.db.prepare("SELECT 1 FROM events WHERE run_id = ? AND type = 'run.cancelling' LIMIT 1").get(run.id) !== undefined };
      });
  }

  get(id: string): Run | undefined {
    const row = this.db.prepare(`SELECT ${columns}, definition, instructions AS agentInstructions,
      revision, fingerprint, model, harness FROM runs WHERE id = ?`).get(id) as RunRow | undefined;
    if (!row) return;
    const { definition, ...summary } = row;
    const workflow: Workflow = JSON.parse(definition);
    const deterministicGit = workflow.steps.some((step) => step.kind === 'git') &&
      !workflow.steps.some((step) => step.kind === 'pi');
    const steps = this.db.prepare('SELECT id, status, started_at AS startedAt, finished_at AS finishedAt FROM steps WHERE run_id = ?')
      .all(id) as unknown as Pick<Run['steps'][number], 'id' | 'status' | 'startedAt' | 'finishedAt'>[];
    const lastPayload = (type: string) => {
      const event = this.db.prepare('SELECT payload FROM events WHERE run_id = ? AND type = ? ORDER BY sequence DESC LIMIT 1').get(id, type) as { payload: string } | undefined;
      return event ? JSON.parse(event.payload) as Record<string, unknown> : null;
    };
    const diffRow = this.db.prepare(`SELECT payload FROM events WHERE run_id = ? AND type = 'tool.completed'
      AND json_type(payload, '$.diff') = 'text' ORDER BY sequence DESC LIMIT 1`).get(id) as { payload: string } | undefined;
    const validation = lastPayload('validation.completed');
    const diff = validation && 'diff' in validation
      ? typeof validation.diff === 'string' ? validation.diff : null
      : diffRow ? JSON.parse(diffRow.payload).diff as string : null;
    const attemptCount = (this.db.prepare("SELECT COUNT(DISTINCT attempt_id) AS count FROM events WHERE run_id = ? AND type = 'agent.started'").get(id) as { count: number }).count;
    return { ...summary, model: deterministicGit ? 'Non utilisé' : summary.model,
      harness: deterministicGit ? 'Git déterministe' : summary.harness,
      workflow, attemptCount, hardware: this.hardware(id), timing: this.timing(id), verdict: validation, report: lastPayload('git.report'), diff, steps: workflow.steps.map((step) => ({
      ...steps.find((item) => item.id === step.id)!, ...step,
    })), usage: this.usage(id), agentObserved: this.db.prepare(
      "SELECT 1 FROM events WHERE run_id = ? AND type = 'agent.started' LIMIT 1",
    ).get(id) !== undefined };
  }

  active(id: string) {
    return this.db.prepare("SELECT 1 FROM runs WHERE id = ? AND status IN ('running','cancelling')").get(id) !== undefined;
  }

  has(id: string) {
    return this.db.prepare('SELECT 1 FROM runs WHERE id = ?').get(id) !== undefined;
  }

  events(id: string, cursor: number, limit: number, direction: 'after' | 'before' = 'after'): RunEvent[] {
    const condition = direction === 'after' ? 'sequence > ? ORDER BY sequence ASC' : 'sequence < ? ORDER BY sequence DESC';
    const rows = this.db.prepare(`SELECT ${eventColumns} FROM events WHERE run_id = ? AND ${condition} LIMIT ?`)
      .all(id, cursor, limit) as unknown as EventRow[];
    return rows.map((row) => ({ ...row, payload: JSON.parse(row.payload) }));
  }

  private usage(id: string): Usage | null {
    const metrics = ['input', 'output', 'cacheRead', 'cacheWrite', 'totalTokens'] as const;
    const sums = metrics.map((key) => `CASE WHEN COUNT(json_extract(payload, '$.${key}')) = COUNT(*)
      THEN SUM(json_extract(payload, '$.${key}')) ELSE NULL END AS ${key}`).join(', ');
    const usage = this.db.prepare(`SELECT ${sums} FROM events WHERE run_id = ? AND type = 'usage.reported'`).get(id) as unknown as Usage;
    return metrics.some((key) => usage[key] !== null) ? usage : null;
  }

  close() {
    this.db.close();
  }
}
