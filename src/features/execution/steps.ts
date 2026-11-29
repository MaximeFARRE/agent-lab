import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Store } from '../../db/store.ts';
import { inspectGitStatus } from '../../integrations/git-guardian.ts';
import { buildModelsJson, defaultModel, endpoint, runPi, settingsJson } from '../../integrations/pi.ts';
import { evaluateDocumentation, prepareSynthetic } from '../../integrations/synthetic.ts';
import type { ModelDefinition, StepDefinition, Workflow } from '../../shared/contracts.ts';
import type { Project } from '../projects/registry.ts';
import { verifyProject } from '../projects/verify.ts';
import { prepareProjectWorkspace } from '../projects/workspace.ts';

const exec = promisify(execFile);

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
  projectDoc?: { projectId: string; canonicalPath: string; baseSha256: string };
  awaitingApproval?: boolean;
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

async function runProjectPrepareStep(ctx: StepContext) {
  const project = ctx.projects[0];
  if (!project) throw new Error('Un projet cible enregistré est requis.');
  const destination = join(ctx.directory, 'repo');
  const prepared = prepareProjectWorkspace(project, destination);
  const readmePath = join(destination, 'README.md');
  const stat = lstatSync(readmePath, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.nlink !== 1 || stat.size > 256 * 1024) {
    throw new Error('README.md absent ou invalide dans le projet cible.');
  }
  const baseSha256 = createHash('sha256').update(readFileSync(readmePath)).digest('hex');
  const agent = join(ctx.directory, 'agent');
  copyFileSync(join(ctx.root, 'src/integrations/project-tools.mjs'), join(agent, 'project-tools.mjs'));
  writeFileSync(join(agent, 'models.json'), buildModelsJson(ctx.modelConfig), { flag: 'wx', mode: 0o400 });
  writeFileSync(join(agent, 'settings.json'), settingsJson, { flag: 'wx', mode: 0o600 });
  ctx.projectDoc = { projectId: project.id, canonicalPath: prepared.canonicalPath, baseSha256 };
}

async function runProjectPiStep(ctx: StepContext, step: StepDefinition) {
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

  const attemptId = `${ctx.runId}:pi`;
  await runPi({
    root: ctx.root,
    directory: ctx.directory,
    modelId: selectedModel.id,
    extension: 'project-tools.mjs',
    tools: 'list_project_files,read_project_file,edit_readme',
    attempt: 1,
    skillNames: ctx.skills.map((skill) => skill.id),
    instructions: ctx.instructions,
    signal: ctx.signal,
    event: (sequence, type, payload) => {
      ctx.store.piEvent(ctx.runId, sequence, type, payload, step.id, attemptId);
    },
  });
}

async function runProjectVerifyStep(ctx: StepContext, step: StepDefinition) {
  if (!ctx.projectDoc) throw new Error('Contexte de préparation projet manquant.');
  const sourceReadme = join(ctx.projectDoc.canonicalPath, 'README.md');
  const proposedPath = join(ctx.directory, 'repo/README.md');
  const stat = lstatSync(proposedPath, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.nlink !== 1 || stat.size > 256 * 1024) {
    throw new Error('README.md proposé absent ou invalide.');
  }
  const proposedSha256 = createHash('sha256').update(readFileSync(proposedPath)).digest('hex');
  if (proposedSha256 === ctx.projectDoc.baseSha256) {
    ctx.store.labEvent(ctx.runId, 'validation.completed', step.id, { passed: true, unchanged: true });
    return;
  }
  const result = await exec(
    '/usr/bin/diff',
    ['-u', '-L', 'avant/README.md', '-L', 'apres/README.md', sourceReadme, proposedPath],
    { signal: ctx.signal, timeout: 5000, maxBuffer: 256 * 1024 },
  ).catch((error) => {
    if (error.code === 1 && typeof error.stdout === 'string') return { stdout: error.stdout };
    throw error;
  });
  const diff = result.stdout;
  ctx.store.labEvent(ctx.runId, 'validation.completed', step.id, {
    passed: true,
    diff,
    awaitingApproval: true,
  });
  ctx.store.awaitApproval(ctx.runId, {
    projectId: ctx.projectDoc.projectId,
    projectPath: ctx.projectDoc.canonicalPath,
    targetFile: 'README.md',
    baseSha256: ctx.projectDoc.baseSha256,
    proposedPath,
    proposedSha256,
    diff,
  });
  ctx.awaitingApproval = true;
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
    case 'project-prepare':
      await runProjectPrepareStep(ctx);
      return;
    case 'project-pi':
      await runProjectPiStep(ctx, step);
      return;
    case 'project-verify':
      await runProjectVerifyStep(ctx, step);
      return;
    default:
      throw new Error('Capacité inconnue.');
  }
}
