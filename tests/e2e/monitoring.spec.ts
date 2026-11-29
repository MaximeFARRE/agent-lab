import { expect, test } from '@playwright/test';

const usage = { input: 90, output: 10, cacheRead: null, cacheWrite: null, totalTokens: 100 };
const rows = [
  {
    id: '1',
    workflowId: 'docs',
    agent: 'doc',
    skills: ['check'],
    model: 'model-a',
    harness: 'Pi',
    status: 'succeeded',
    startedAt: '2026-01-01T00:00:00Z',
    finishedAt: '2026-01-01T00:00:10Z',
    usage,
    attemptCount: 1,
  },
  {
    id: '2',
    workflowId: 'docs',
    agent: 'doc',
    skills: ['check'],
    model: 'model-a',
    harness: 'Pi',
    status: 'failed',
    startedAt: '2026-01-01T00:00:00Z',
    finishedAt: '2026-01-01T00:00:10Z',
    usage,
    attemptCount: 2,
  },
  {
    id: '3',
    workflowId: 'git',
    agent: 'git',
    skills: [],
    model: 'Non utilisé',
    harness: 'Git',
    status: 'succeeded',
    startedAt: '2026-01-01T00:00:00Z',
    finishedAt: '2026-01-01T00:00:01Z',
    usage: null,
    attemptCount: 0,
  },
];
test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/library')
      return route.fulfill({ json: { agents: [], workflows: [], skills: [], fixture: null, errors: [] } });
    if (path === '/api/runs') return route.fulfill({ json: { items: [], more: false } });
    if (path === '/api/analytics') return route.fulfill({ json: { items: rows, limit: 500 } });
    if (path === '/api/system')
      return route.fulfill({
        json: {
          sample: {
            timestamp: '2026-01-01T00:00:00Z',
            cpuPercent: 25,
            gpuPercent: null,
            memoryUsedBytes: 1073741824,
            memoryTotalBytes: 2147483648,
            memoryPressurePercent: 30,
            cpuTemperatureC: 42,
            gpuTemperatureC: null,
            systemPowerW: 10,
            chipPowerW: null,
          },
          intervalSeconds: 5,
          error: null,
          processes: { agentLab: { cpuPercent: 1, rssBytes: 1048576 }, pi: null, inference: null },
        },
      });
    return route.fulfill({ status: 404, json: { error: 'Unexpected route' } });
  });
});

test('filtre les statistiques et distingue les mesures indisponibles', async ({ page }) => {
  await page.goto('/?view=analytics');
  await page.getByLabel('Modèle').selectOption('model-a');
  await expect(page.getByText('1 réussies / 2 terminées')).toBeVisible();
  await expect(page.getByRole('strong').filter({ hasText: /^200$/ })).toBeVisible();
  await page.getByRole('button', { name: 'System' }).click();
  await expect(page.getByRole('heading', { name: 'System' })).toBeVisible();
  await expect(page.getByText('25 %', { exact: true })).toBeVisible();
  await expect(page.getByText('Indisponible').first()).toBeVisible();
});
