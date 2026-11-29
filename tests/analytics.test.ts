import { expect, it } from 'vitest';
import type { AnalyticsRow } from '../src/shared/analytics.ts';
import { summarize, summarizeUsage } from '../src/shared/analytics.ts';

it('inclut les échecs et refuse les comparaisons de tokens incomplètes ou entre modèles', () => {
  const row = (status: AnalyticsRow['status'], total: number | null, model = 'local'): AnalyticsRow => ({
    id: status,
    workflowId: 'w',
    agent: 'a',
    skills: [],
    model,
    harness: 'Pi',
    status,
    startedAt: '2026-01-01T00:00:00Z',
    finishedAt: '2026-01-01T00:00:10Z',
    usage: total === null ? null : { input: total, output: 0, cacheRead: null, cacheWrite: null, totalTokens: total },
    attemptCount: 1,
  });
  expect(summarize([row('succeeded', 100), row('failed', 50)])).toMatchObject({
    completed: 2,
    succeeded: 1,
    successRate: 50,
    tokensPerSuccess: 150,
    secondsPerSuccess: 20,
  });
  expect(summarize([row('succeeded', 100), row('failed', null)]).tokensPerSuccess).toBeNull();
  expect(summarizeUsage([row('succeeded', 100), row('failed', 50)])).toEqual({
    input: 150,
    output: 0,
    cacheRead: null,
    cacheWrite: null,
  });
  expect(summarizeUsage([row('succeeded', 100), row('failed', null)]).input).toBeNull();
  expect(summarize([row('succeeded', 100), row('failed', 50, 'other')]).tokensPerSuccess).toBeNull();
  expect(summarize([]).successRate).toBeNull();
});
