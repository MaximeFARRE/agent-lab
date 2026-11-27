import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Run, RunEvent, RunStatus, RunSummary, StepId, StepStatus, Usage, Workflow } from '../shared/contracts.ts';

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
    return this.db.prepare(`SELECT ${columns} FROM runs ORDER BY started_at DESC, id DESC LIMIT ? OFFSET ?`)
      .all(limit, offset) as unknown as RunSummary[];
  }

  get(id: string): Run | undefined {
    const row = this.db.prepare(`SELECT ${columns}, definition, instructions AS agentInstructions,
      revision, fingerprint, model, harness FROM runs WHERE id = ?`).get(id) as RunRow | undefined;
    if (!row) return;
    const { definition, ...summary } = row;
    const workflow: Workflow = JSON.parse(definition);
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
    const attemptCount = (this.db.prepare('SELECT COUNT(*) AS count FROM attempts WHERE run_id = ?').get(id) as { count: number }).count;
    return { ...summary, workflow, attemptCount, verdict: validation, report: lastPayload('git.report'), diff, steps: workflow.steps.map((step) => ({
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
