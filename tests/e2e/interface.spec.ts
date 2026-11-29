import { expect, test } from '@playwright/test';

const id = '12345678-1234-4123-8123-123456789abc';
const steps = [
  {
    id: 'setup',
    label: 'Préparer le dépôt',
    description: 'Fixture synthétique.',
    kind: 'prepare',
    status: 'succeeded',
    startedAt: null,
    finishedAt: null,
  },
  {
    id: 'audit',
    label: 'Auditer Git',
    description: 'Audit local.',
    kind: 'git',
    status: 'succeeded',
    startedAt: null,
    finishedAt: null,
  },
];
const workflow = {
  id: 'git-guardian',
  title: 'Auditer Git',
  description: 'Fixture synthétique.',
  agent: 'git-guardian',
  fixture: 'git-synthetic',
  timeoutSeconds: 30,
  skills: [],
  steps,
};
const run = {
  id,
  workflowId: workflow.id,
  title: workflow.title,
  status: 'succeeded',
  startedAt: '2026-01-01T10:00:00Z',
  finishedAt: '2026-01-01T10:00:01Z',
  error: null,
  workflow,
  steps,
  agentInstructions: 'Audit synthétique',
  revision: null,
  fingerprint: 'synthetic',
  model: 'Non utilisé',
  harness: 'Git déterministe',
  usage: null,
  agentObserved: false,
  attemptCount: 0,
  verdict: { passed: true },
  diff: null,
  report: { branch: 'main', ahead: 1, behind: 0 },
};
const events = [1, 2].flatMap((attempt) => [
  {
    sequence: attempt * 2 - 1,
    timestamp: '2026-01-01T10:00:00Z',
    source: 'pi',
    stepId: 'audit',
    attemptId: `attempt-${attempt}`,
    type: 'tool.started',
    payload: { callId: 'same-call', tool: 'read_fixture', path: `file-${attempt}` },
  },
  {
    sequence: attempt * 2,
    timestamp: '2026-01-01T10:00:01Z',
    source: 'pi',
    stepId: 'audit',
    attemptId: `attempt-${attempt}`,
    type: 'tool.completed',
    payload: { callId: 'same-call', tool: 'read_fixture', output: `result-${attempt}` },
  },
]);

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/library')
      return route.fulfill({
        json: { workflows: [workflow], agents: [], skills: [], fixture: { id: 'greeting', files: [] }, errors: [] },
      });
    if (path === '/api/runs') return route.fulfill({ json: { items: [run], more: false } });
    if (path.endsWith('/events')) return route.fulfill({ json: { items: events, more: false } });
    if (path.endsWith('/stream'))
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: 'event: caught-up\ndata: {"terminal":true}\n\n',
      });
    if (path === `/api/runs/${id}`) return route.fulfill({ json: run });
    return route.fulfill({ status: 404, json: { error: 'Unexpected API route' } });
  });
});

test('affiche le verdict et les étapes du workflow synthétique', async ({ page }) => {
  await page.goto(`/?run=${id}`);
  await expect(page.getByRole('heading', { name: 'Vérification indépendante : réussie' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Auditer Git · Réussi' })).toBeVisible();
  const toolResults = page.getByRole('button', { name: /Retour outil · read_fixture/ });
  await expect(toolResults).toHaveCount(2);
  await toolResults.first().click();
  await expect(page.getByLabel('Inspecteur')).toContainText('file-2');
  await expect(page.getByLabel('Inspecteur')).toContainText('result-2');
  await page.getByRole('button', { name: 'Library' }).click();
  await expect(page.getByRole('heading', { name: 'Bibliothèque' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Auditer Git' })).toBeVisible();
  await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByRole('heading', { name: 'Historique' })).toBeVisible();
});
