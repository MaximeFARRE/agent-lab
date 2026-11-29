import type { RunStatus, Usage } from './contracts.ts';

export interface AnalyticsRow {
  id: string;
  workflowId: string;
  agent: string;
  skills: string[];
  model: string;
  harness: string;
  status: RunStatus;
  startedAt: string;
  finishedAt: string | null;
  usage: Usage | null;
  attemptCount: number;
  stopRequested?: boolean;
}
export function summarize(rows: AnalyticsRow[]) {
  const completed = rows.filter(
    (row) => row.finishedAt && !['running', 'cancelling', 'awaiting_approval'].includes(row.status),
  );
  const succeeded = completed.filter((row) => row.status === 'succeeded').length;
  const duration = completed.map((row) => (Date.parse(row.finishedAt!) - Date.parse(row.startedAt)) / 1000);
  const seconds = duration.every((n) => Number.isFinite(n) && n >= 0) ? duration.reduce((a, b) => a + b, 0) : null;
  const models = new Set(completed.filter((row) => row.model !== 'Non utilisé').map((row) => row.model));
  const usageRows = completed.filter((row) => row.model !== 'Non utilisé');
  const tokens =
    usageRows.length && usageRows.every((row) => row.usage?.totalTokens != null)
      ? usageRows.reduce((sum, row) => sum + row.usage!.totalTokens!, 0)
      : null;
  return {
    completed: completed.length,
    succeeded,
    successRate: completed.length ? (100 * succeeded) / completed.length : null,
    secondsPerSuccess: succeeded && seconds !== null ? seconds / succeeded : null,
    tokensPerSuccess:
      succeeded && completed.length === usageRows.length && models.size === 1 && tokens !== null
        ? tokens / succeeded
        : null,
  };
}

export function summarizeUsage(rows: AnalyticsRow[]) {
  const completed = rows.filter(
    (row) => row.finishedAt && !['running', 'cancelling', 'awaiting_approval'].includes(row.status),
  );
  const valid =
    completed.length > 0 &&
    completed.every((row) => row.model !== 'Non utilisé') &&
    new Set(completed.map((row) => row.model)).size === 1;
  const total = (field: keyof Usage) =>
    valid && completed.every((row) => row.usage?.[field] != null)
      ? completed.reduce((sum, row) => sum + row.usage![field]!, 0)
      : null;
  return {
    input: total('input'),
    output: total('output'),
    cacheRead: total('cacheRead'),
    cacheWrite: total('cacheWrite'),
  };
}
