import { join } from 'node:path';
import type { Store } from '../../db/store.ts';
import { inspectGitStatus } from '../../integrations/git-guardian.ts';
import { buildModelsJson, defaultModel, endpoint, runPi } from '../../integrations/pi.ts';
import { evaluateDocumentation, prepareSynthetic } from '../../integrations/synthetic.ts';
import type { ModelDefinition, StepDefinition, Workflow } from '../../shared/contracts.ts';
import type { Project } from '../projects/registry.ts';
import { verifyProject } from '../projects/verify.ts';

export interface StepContext {
  root: string;
  store: Store;
  runId: string;
  directory: string;
  workflow: Workflow;
  modelConfig: ModelDefinition;
  instructions: string;
  skills: { id: string; instructions: string }[];
  projects: Project[];
  signal: AbortSignal;
}

const retryInstructionSuffix = 'The independent verification failed. Recheck the fixture and correct only README.md.';

async function runPiStep(ctx: StepContext, step: StepDefinition) {
  const selectedModel = ctx.modelConfig ?? defaultModel;
  const availability = await fetch(`${endpoint}/api/show`, {
    method: 'POST',
    body: JSON.stringify({ model: selectedModel.id }),
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(3000)]),
    redirect: 'error',
  }).catch(() => null);
  ctx.signal.throwIfAborted();
  if (!availability?.ok) throw new Error('Modèle local indisponible. Démarrer npm run model.');
  await availability.body?.cancel();

  const maxAttempts = ctx.workflow.maxAttempts ?? 1;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const attemptId = attempt === 1 ? `${ctx.runId}:pi` : `${ctx.runId}:pi:${attempt}`;
    if (attempt > 1) ctx.store.addAttempt(ctx.runId, step.id, attemptId);
    await runPi({
      root: ctx.root,
      directory: ctx.directory,
      modelId: selectedModel.id,
      attempt,
      skillNames: ctx.skills.map((skill) => skill.id),
      instructions: attempt === 1 ? ctx.instructions : `${ctx.instructions}\n\n${retryInstructionSuffix}`,
      signal: ctx.signal,
      event: (sequence, type, payload) => {
        ctx.store.piEvent(ctx.runId, sequence, type, payload, step.id, attemptId);
      },
    });
    const outcome = await evaluateDocumentation(ctx.root, ctx.directory, ctx.signal);
    ctx.store.labEvent(ctx.runId, `validation.attempt-${attempt}`, step.id, { ...outcome, attempt });
    if (outcome.passed || attempt === maxAttempts) break;
  }
}

async function runVerifyStep(ctx: StepContext, step: StepDefinition) {
  const { checks, passed, diff } = await evaluateDocumentation(ctx.root, ctx.directory, ctx.signal);
  ctx.store.labEvent(ctx.runId, 'validation.completed', step.id, { passed, checks, diff });
  if (!passed) throw new Error('La vérification indépendante a échoué.');
}

async function runSyntheticGitStep(ctx: StepContext, step: StepDefinition) {
  const report = await inspectGitStatus(join(ctx.directory, 'synthetic/repo'), join(ctx.directory, 'tmp'), ctx.signal);
  const passed =
    report.branch === 'main' &&
    report.upstream === 'origin/main' &&
    report.ahead === 1 &&
    report.behind === 0 &&
    !report.dirty;
  ctx.store.labEvent(ctx.runId, 'git.report', step.id, { ...report });
  ctx.store.labEvent(ctx.runId, 'validation.completed', step.id, { passed });
  if (!passed) throw new Error('Le rapport Git ne correspond pas à la fixture attendue.');
}

async function runProjectGitStep(ctx: StepContext, step: StepDefinition) {
  if (ctx.projects.length === 0) throw new Error('Aucun projet enregistré autorisé en lecture.');
  const entries = [];
  for (const project of ctx.projects) {
    ctx.signal.throwIfAborted();
    try {
      const before = verifyProject(project);
      const status = await inspectGitStatus(before.canonicalPath, join(ctx.directory, 'tmp'), ctx.signal);
      const after = verifyProject(project);
      if (before.canonicalPath !== after.canonicalPath || before.configSha256 !== after.configSha256) {
        throw new Error('Le dépôt ou sa configuration a changé pendant l’audit.');
      }
      entries.push({
        projectId: project.id,
        path: before.canonicalPath,
        ok: true,
        ...status,
      });
    } catch (error) {
      entries.push({
        projectId: project.id,
        path: project.path,
        ok: false,
        error: error instanceof Error ? error.message.slice(0, 300) : 'Erreur d’audit Git.',
      });
    }
  }
  const passed = entries.every((entry) => entry.ok);
  ctx.store.labEvent(ctx.runId, 'git.report', step.id, {
    projects: entries,
    remoteFreshness: 'last-local-fetch',
  });
  ctx.store.labEvent(ctx.runId, 'validation.completed', step.id, { passed });
  if (!passed) {
    const failed = entries.filter((entry) => !entry.ok).length;
    throw new Error(`${failed} dépôt(s) sur ${entries.length} n’ont pas pu être vérifiés.`);
  }
}

export async function executeStep(ctx: StepContext, step: StepDefinition) {
  switch (step.kind) {
    case 'prepare':
      await prepareSynthetic(
        ctx.root,
        ctx.directory,
        ctx.workflow.fixture,
        ctx.signal,
        buildModelsJson(ctx.modelConfig),
      );
      return;
    case 'pi':
      await runPiStep(ctx, step);
      return;
    case 'verify':
      await runVerifyStep(ctx, step);
      return;
    case 'git':
      await runSyntheticGitStep(ctx, step);
      return;
    case 'project-git':
      await runProjectGitStep(ctx, step);
      return;
    default:
      throw new Error('Capacité inconnue.');
  }
}
