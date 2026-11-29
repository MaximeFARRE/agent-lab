import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { AnalyticsRow } from '../shared/analytics.ts';
import type { Run, RunEvent, RunStatus, RunSummary, StepId, StepStatus, Usage, Workflow } from '../shared/contracts.ts';

const columns = `r.id, r.workflow_id AS workflowId, r.title, r.status,
  r.started_at AS startedAt, r.finished_at AS finishedAt, r.error`;
const eventColumns = `sequence, 1 AS schemaVersion, event_id AS eventId, run_id AS runId,
  step_id AS stepId, attempt_id AS attemptId, time AS timestamp, source,
  source_sequence AS sourceSequence, type, payload`;

type StoredEvent = Omit<RunEvent, 'sequence' | 'schemaVersion' | 'timestamp'>;
type NewRun = Pick<Run, 'id' | 'workflow' | 'agentInstructions' | 'revision' | 'fingerprint' | 'model' | 'harness'> & {
  provenance?: Record<string, unknown>;
};
type RunRow = RunSummary & Omit<NewRun, 'workflow'> & { definition: string };
type EventRow = Omit<RunEvent, 'payload'> & { payload: string };
type AnalyticsQueryRow = {
  id: string;
  workflowId: string;
  title: string;
  definition: string;
  model: string;
  harness: string;
  status: RunStatus;
  startedAt: string;
  finishedAt: string | null;
  input: number | null;
  output: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
  totalTokens: number | null;
  attemptCount: number;
  stopRequested: number;
};

function isDeterministicGit(workflow: Workflow): boolean {
  return (
    workflow.steps.some((step) => step.kind === 'git' || step.kind === 'project-git') &&
    !workflow.steps.some((step) => step.kind === 'pi' || step.kind === 'project-pi')
  );
}

function buildUsage(
  row: Pick<AnalyticsQueryRow, 'input' | 'output' | 'cacheRead' | 'cacheWrite' | 'totalTokens'>,
): Usage | null {
  const usage: Usage = {
    input: row.input,
    output: row.output,
    cacheRead: row.cacheRead,
    cacheWrite: row.cacheWrite,
    totalTokens: row.totalTokens,
  };
  return Object.values(usage).some((value) => value !== null) ? usage : null;
}

export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path, { timeout: 2000 });
    try {
      this.db.exec('PRAGMA foreign_keys = ON;');
      this.transaction(() => {
        const { user_version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
        if (user_version > 4) throw new Error(`Version SQLite inconnue · ${user_version}`);
        if (user_version === 0) this.db.exec(readFileSync(new URL('./001-initial.sql', import.meta.url), 'utf8'));
        if (user_version < 2) this.db.exec(readFileSync(new URL('./002-attempts.sql', import.meta.url), 'utf8'));
        if (user_version < 3) this.db.exec(readFileSync(new URL('./003-run-metrics.sql', import.meta.url), 'utf8'));
        if (user_version < 4) this.db.exec(readFileSync(new URL('./004-approval.sql', import.meta.url), 'utf8'));
        if (user_version < 4) this.db.exec('PRAGMA user_version = 4');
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
    return (
      this.db
        .prepare(`INSERT INTO events
        (event_id, run_id, step_id, attempt_id, time, source, source_sequence, type, payload)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (event_id) DO NOTHING`)
        .run(
          event.eventId,
          event.runId,
          event.stepId,
          event.attemptId,
          now,
          event.source,
          event.sourceSequence,
          event.type,
          JSON.stringify(event.payload),
        ).changes === 1
    );
  }

  private refreshMetrics(runId: string) {
    const usage = this.usage(runId);
    const attempts = (
      this.db
        .prepare("SELECT COUNT(DISTINCT attempt_id) AS count FROM events WHERE run_id = ? AND type = 'agent.started'")
        .get(runId) as { count: number }
    ).count;
    this.db
      .prepare(`UPDATE run_metrics
        SET input_tokens = ?, output_tokens = ?, cache_read_tokens = ?, cache_write_tokens = ?,
            total_tokens = ?, attempt_count = ?
        WHERE run_id = ?`)
      .run(
        usage?.input ?? null,
        usage?.output ?? null,
        usage?.cacheRead ?? null,
        usage?.cacheWrite ?? null,
        usage?.totalTokens ?? null,
        attempts,
        runId,
      );
  }

  labEvent(runId: string, type: string, stepId: StepId | null, payload: RunEvent['payload'] = {}) {
    this.append(
      {
        eventId: `${runId}:lab:${stepId ?? 'run'}:${type}`,
        runId,
        stepId,
        attemptId: null,
        source: 'lab',
        sourceSequence: null,
        type,
        payload,
      },
      new Date().toISOString(),
    );
  }

  piEvent(
    runId: string,
    sourceSequence: number,
    type: string,
    payload: RunEvent['payload'] = {},
    stepId: StepId = 'document',
    attemptId = `${runId}:pi`,
  ) {
    const inserted = this.append(
      {
        eventId: `${attemptId}:${sourceSequence}:${type}`,
        runId,
        stepId,
        attemptId,
        source: 'pi',
        sourceSequence,
        type,
        payload,
      },
      new Date().toISOString(),
    );
    if (inserted && (type === 'agent.started' || type === 'usage.reported')) {
      this.refreshMetrics(runId);
    }
    return inserted;
  }

  private timing(id: string) {
    const row = this.db
      .prepare(`SELECT COUNT(*) AS samples,
        AVG(json_extract(payload, '$.firstTokenLatencyMs')) AS firstTokenLatencyMs,
        COUNT(json_extract(payload, '$.firstTokenLatencyMs')) AS latencySamples,
        COUNT(json_extract(payload, '$.tokensPerSecond')) AS speedSamples,
        SUM(CASE WHEN json_extract(payload, '$.tokensPerSecond') IS NOT NULL THEN json_extract(payload, '$.outputTokens') END) AS outputTokens,
        SUM(CASE WHEN json_extract(payload, '$.tokensPerSecond') IS NOT NULL THEN json_extract(payload, '$.generationMs') END) AS generationMs
        FROM events WHERE run_id = ? AND type = 'model.timing'`)
      .get(id) as {
      samples: number;
      firstTokenLatencyMs: number | null;
      latencySamples: number;
      speedSamples: number;
      outputTokens: number | null;
      generationMs: number | null;
    };
    return {
      samples: row.samples,
      latencySamples: row.latencySamples,
      speedSamples: row.speedSamples,
      firstTokenLatencyMs: row.firstTokenLatencyMs,
      tokensPerSecond:
        row.outputTokens !== null && row.generationMs ? (row.outputTokens * 1000) / row.generationMs : null,
    };
  }

  create(run: NewRun) {
    const now = new Date().toISOString();
    const deterministicGit = isDeterministicGit(run.workflow);
    const model = deterministicGit ? 'Non utilisé' : run.model;
    const harness = deterministicGit ? 'Git déterministe' : run.harness;
    return this.transaction(() => {
      this.db
        .prepare(`INSERT INTO runs
          (id, workflow_id, title, status, started_at, definition, instructions, revision, fingerprint, model, harness)
          VALUES (?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?)`)
        .run(
          run.id,
          run.workflow.id,
          run.workflow.title,
          now,
          JSON.stringify(run.workflow),
          run.agentInstructions,
          run.revision,
          run.fingerprint,
          model,
          harness,
        );
      this.db.prepare('INSERT INTO run_metrics (run_id) VALUES (?)').run(run.id);
      const insertStep = this.db.prepare("INSERT INTO steps (run_id, id, status) VALUES (?, ?, 'pending')");
      for (const step of run.workflow.steps) insertStep.run(run.id, step.id);
      const piStep = run.workflow.steps.find(
        (step) => step.kind === 'pi' || step.kind === 'project-pi' || (!step.kind && step.id === 'document'),
      );
      if (piStep) {
        this.db
          .prepare('INSERT INTO attempts (id, run_id, step_id) VALUES (?, ?, ?)')
          .run(`${run.id}:pi`, run.id, piStep.id);
      }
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
      const result =
        status === 'running'
          ? this.db
              .prepare(
                "UPDATE steps SET status = 'running', started_at = ? WHERE run_id = ? AND id = ? AND status = 'pending'",
              )
              .run(now, id, stepId)
          : this.db
              .prepare(
                "UPDATE steps SET status = ?, finished_at = ? WHERE run_id = ? AND id = ? AND status = 'running'",
              )
              .run(status, now, id, stepId);
      if (result.changes === 1) this.labEvent(id, status === 'running' ? 'step.started' : `step.${status}`, stepId);
    });
  }

  requestStop(id: string) {
    return this.transaction(() => {
      const result = this.db
        .prepare("UPDATE runs SET status = 'cancelling' WHERE id = ? AND status = 'running'")
        .run(id);
      if (result.changes === 1) {
        this.db.prepare('UPDATE run_metrics SET stop_requested = 1 WHERE run_id = ?').run(id);
        this.labEvent(id, 'run.cancelling', null);
      }
      return result.changes === 1;
    });
  }

  awaitApproval(
    id: string,
    approval: {
      projectId: string;
      projectPath: string;
      targetFile: string;
      baseSha256: string;
      proposedPath: string;
      proposedSha256: string;
      diff: string;
    },
  ) {
    this.transaction(() => {
      const result = this.db
        .prepare("UPDATE runs SET status = 'awaiting_approval' WHERE id = ? AND status = 'running'")
        .run(id);
      if (result.changes === 0) return;
      this.db
        .prepare(`INSERT INTO approvals
          (run_id, project_id, project_path, target_file, base_sha256, proposed_path, proposed_sha256, diff)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(
          id,
          approval.projectId,
          approval.projectPath,
          approval.targetFile,
          approval.baseSha256,
          approval.proposedPath,
          approval.proposedSha256,
          approval.diff,
        );
      this.labEvent(id, 'run.awaiting_approval', null, {
        projectId: approval.projectId,
        targetFile: approval.targetFile,
      });
      this.refreshMetrics(id);
    });
  }

  getApproval(id: string) {
    return this.db
      .prepare(`SELECT run_id AS runId, project_id AS projectId, project_path AS projectPath,
          target_file AS targetFile, base_sha256 AS baseSha256, proposed_path AS proposedPath,
          proposed_sha256 AS proposedSha256, diff, decision, decided_at AS decidedAt
        FROM approvals WHERE run_id = ?`)
      .get(id) as
      | {
          runId: string;
          projectId: string;
          projectPath: string;
          targetFile: string;
          baseSha256: string;
          proposedPath: string;
          proposedSha256: string;
          diff: string;
          decision: 'approved' | 'rejected' | null;
          decidedAt: string | null;
        }
      | undefined;
  }

  resolveApproval(id: string, decision: 'approved' | 'rejected') {
    const now = new Date().toISOString();
    const finalStatus = decision === 'approved' ? 'succeeded' : 'cancelled';
    return this.transaction(() => {
      const updated = this.db
        .prepare('UPDATE approvals SET decision = ?, decided_at = ? WHERE run_id = ? AND decision IS NULL')
        .run(decision, now, id);
      if (updated.changes === 0) return false;
      this.db
        .prepare("UPDATE runs SET status = ?, finished_at = ? WHERE id = ? AND status = 'awaiting_approval'")
        .run(finalStatus, now, id);
      this.labEvent(id, `run.${decision}`, null);
      this.labEvent(id, `run.${finalStatus}`, null);
      this.refreshMetrics(id);
      return true;
    });
  }

  finish(
    id: string,
    status: Exclude<RunStatus, 'running' | 'cancelling' | 'awaiting_approval'>,
    error: string | null = null,
  ) {
    const now = new Date().toISOString();
    this.transaction(() => {
      const result = this.db
        .prepare(`UPDATE runs SET status = ?, finished_at = ?, error = ?
          WHERE id = ? AND status IN ('running', 'cancelling')`)
        .run(status, now, error, id);
      if (result.changes === 0) return;
      const unfinished = this.db.prepare("SELECT id FROM steps WHERE run_id = ? AND status = 'running'").all(id) as {
        id: StepId;
      }[];
      for (const step of unfinished) {
        this.db
          .prepare('UPDATE steps SET status = ?, finished_at = ? WHERE run_id = ? AND id = ?')
          .run(status, now, id, step.id);
        this.labEvent(id, `step.${status}`, step.id);
      }
      this.labEvent(id, `run.${status}`, null, error ? { error } : {});
      this.refreshMetrics(id);
    });
  }

  reconcile() {
    const active = this.db.prepare("SELECT id FROM runs WHERE status IN ('running','cancelling')").all() as {
      id: string;
    }[];
    for (const { id } of active)
      this.finish(id, 'interrupted', 'Superviseur interrompu. Aucun redémarrage automatique.');
  }

  list(limit = 30, offset = 0): RunSummary[] {
    return this.db
      .prepare(`SELECT ${columns}, m.total_tokens AS totalTokens, COALESCE(m.attempt_count, 0) AS attemptCount
        FROM runs r
        LEFT JOIN run_metrics m ON m.run_id = r.id
        ORDER BY r.started_at DESC, r.id DESC
        LIMIT ? OFFSET ?`)
      .all(limit, offset) as unknown as RunSummary[];
  }

  analytics(): (AnalyticsRow & { title: string })[] {
    const rows = this.db
      .prepare(`SELECT r.id, r.workflow_id AS workflowId, r.title, r.definition, r.model, r.harness,
          r.status, r.started_at AS startedAt, r.finished_at AS finishedAt,
          m.input_tokens AS input, m.output_tokens AS output, m.cache_read_tokens AS cacheRead,
          m.cache_write_tokens AS cacheWrite, m.total_tokens AS totalTokens,
          COALESCE(m.attempt_count, 0) AS attemptCount, COALESCE(m.stop_requested, 0) AS stopRequested
        FROM runs r
        LEFT JOIN run_metrics m ON m.run_id = r.id
        ORDER BY r.started_at DESC, r.id DESC
        LIMIT 500`)
      .all() as unknown as AnalyticsQueryRow[];
    return rows.map((row) => {
      const workflow = JSON.parse(row.definition) as Workflow;
      return {
        id: row.id,
        workflowId: row.workflowId,
        title: row.title,
        agent: workflow.agent,
        skills: workflow.skills ?? [],
        model: row.model,
        harness: row.harness,
        status: row.status,
        startedAt: row.startedAt,
        finishedAt: row.finishedAt,
        usage: buildUsage(row),
        attemptCount: row.attemptCount,
        stopRequested: row.stopRequested === 1,
      };
    });
  }

  get(id: string): Run | undefined {
    const row = this.db
      .prepare(`SELECT ${columns}, r.definition, r.instructions AS agentInstructions,
          r.revision, r.fingerprint, r.model, r.harness
        FROM runs r WHERE r.id = ?`)
      .get(id) as RunRow | undefined;
    if (!row) return;
    const { definition, ...summary } = row;
    const workflow: Workflow = JSON.parse(definition);
    const steps = this.db
      .prepare('SELECT id, status, started_at AS startedAt, finished_at AS finishedAt FROM steps WHERE run_id = ?')
      .all(id) as unknown as Pick<Run['steps'][number], 'id' | 'status' | 'startedAt' | 'finishedAt'>[];
    const lastPayload = (type: string) => {
      const event = this.db
        .prepare('SELECT payload FROM events WHERE run_id = ? AND type = ? ORDER BY sequence DESC LIMIT 1')
        .get(id, type) as { payload: string } | undefined;
      return event ? (JSON.parse(event.payload) as Record<string, unknown>) : null;
    };
    const diffRow = this.db
      .prepare(`SELECT payload FROM events WHERE run_id = ? AND type = 'tool.completed'
        AND json_type(payload, '$.diff') = 'text' ORDER BY sequence DESC LIMIT 1`)
      .get(id) as { payload: string } | undefined;
    const validation = lastPayload('validation.completed');
    const diff =
      validation && 'diff' in validation
        ? typeof validation.diff === 'string'
          ? validation.diff
          : null
        : diffRow
          ? (JSON.parse(diffRow.payload).diff as string)
          : null;
    const metricsRow = this.db
      .prepare(`SELECT input_tokens AS input, output_tokens AS output, cache_read_tokens AS cacheRead,
          cache_write_tokens AS cacheWrite, total_tokens AS totalTokens, attempt_count AS attemptCount
        FROM run_metrics WHERE run_id = ?`)
      .get(id) as
      | Pick<AnalyticsQueryRow, 'input' | 'output' | 'cacheRead' | 'cacheWrite' | 'totalTokens' | 'attemptCount'>
      | undefined;
    const attemptCount = metricsRow?.attemptCount ?? 0;
    const approvalRow = this.getApproval(id);
    return {
      ...summary,
      workflow,
      attemptCount,
      timing: this.timing(id),
      verdict: validation,
      report: lastPayload('git.report'),
      diff,
      approval: approvalRow
        ? {
            projectId: approvalRow.projectId,
            targetFile: approvalRow.targetFile,
            diff: approvalRow.diff,
            decision: approvalRow.decision,
            decidedAt: approvalRow.decidedAt,
          }
        : null,
      steps: workflow.steps.map((step) => ({
        ...steps.find((item) => item.id === step.id)!,
        ...step,
      })),
      usage: metricsRow ? buildUsage(metricsRow) : null,
      agentObserved: attemptCount > 0,
    };
  }

  active(id: string) {
    return (
      this.db.prepare("SELECT 1 FROM runs WHERE id = ? AND status IN ('running','cancelling')").get(id) !== undefined
    );
  }

  has(id: string) {
    return this.db.prepare('SELECT 1 FROM runs WHERE id = ?').get(id) !== undefined;
  }

  events(id: string, cursor: number, limit: number, direction: 'after' | 'before' = 'after'): RunEvent[] {
    const condition =
      direction === 'after' ? 'sequence > ? ORDER BY sequence ASC' : 'sequence < ? ORDER BY sequence DESC';
    const rows = this.db
      .prepare(`SELECT ${eventColumns} FROM events WHERE run_id = ? AND ${condition} LIMIT ?`)
      .all(id, cursor, limit) as unknown as EventRow[];
    return rows.map((row) => ({ ...row, payload: JSON.parse(row.payload) }));
  }

  private usage(id: string): Usage | null {
    const metrics = ['input', 'output', 'cacheRead', 'cacheWrite', 'totalTokens'] as const;
    const sums = metrics
      .map(
        (key) => `CASE WHEN COUNT(*) > 0 AND COUNT(json_extract(payload, '$.${key}')) = COUNT(*)
        THEN SUM(json_extract(payload, '$.${key}')) ELSE NULL END AS ${key}`,
      )
      .join(', ');
    const usage = this.db
      .prepare(`SELECT ${sums} FROM events WHERE run_id = ? AND type = 'usage.reported'`)
      .get(id) as unknown as Usage;
    return metrics.some((key) => usage[key] !== null) ? usage : null;
  }

  close() {
    this.db.close();
  }
}
