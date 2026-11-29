import { createHash, randomUUID } from 'node:crypto';
import { closeSync, constants, fstatSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Store } from '../../db/store.ts';
import { readProjects } from './registry.ts';
import { verifyProject } from './verify.ts';

const maxTargetBytes = 256 * 1024;

function readOrdinaryFile(path: string): Buffer {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxTargetBytes) {
      throw new Error('Fichier cible invalide ou trop volumineux.');
    }
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}

export class ApprovalConflictError extends Error {}

export function approveRunPatch(root: string, store: Store, runId: string) {
  const run = store.get(runId);
  if (run?.status !== 'awaiting_approval') {
    throw new ApprovalConflictError('Cette exécution n’est pas en attente d’approbation.');
  }
  const approval = store.getApproval(runId);
  if (!approval || approval.decision !== null) {
    throw new ApprovalConflictError('Cette proposition a déjà été traitée.');
  }
  if (approval.targetFile !== 'README.md') {
    throw new ApprovalConflictError('Seul README.md peut être appliqué automatiquement.');
  }
  const projects = readProjects(join(root, 'data/projects.json'));
  const project = projects.find((item) => item.id === approval.projectId);
  if (!project?.permissions.isolatedWrite) {
    throw new ApprovalConflictError('Le projet n’est plus autorisé en écriture isolée.');
  }
  const verified = verifyProject(project);
  if (verified.canonicalPath !== approval.projectPath) {
    throw new ApprovalConflictError('Le chemin canonique du projet a changé.');
  }

  const destination = join(verified.canonicalPath, approval.targetFile);
  const currentBytes = readOrdinaryFile(destination);
  const currentHash = createHash('sha256').update(currentBytes).digest('hex');
  if (currentHash !== approval.baseSha256) {
    throw new ApprovalConflictError(
      'Le fichier cible a été modifié depuis la préparation : application refusée pour éviter tout écrasement.',
    );
  }

  const proposedBytes = readOrdinaryFile(approval.proposedPath);
  const proposedHash = createHash('sha256').update(proposedBytes).digest('hex');
  if (proposedHash !== approval.proposedSha256) {
    throw new ApprovalConflictError('La proposition isolée a été altérée : application refusée.');
  }

  const temp = join(verified.canonicalPath, `.agent-lab-${randomUUID()}.tmp`);
  try {
    writeFileSync(temp, proposedBytes, { flag: 'wx', mode: 0o600 });
    renameSync(temp, destination);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }

  if (!store.resolveApproval(runId, 'approved')) {
    throw new ApprovalConflictError('Cette proposition a déjà été traitée.');
  }
}

export function rejectRunPatch(store: Store, runId: string) {
  const run = store.get(runId);
  if (run?.status !== 'awaiting_approval') {
    throw new ApprovalConflictError('Cette exécution n’est pas en attente d’approbation.');
  }
  if (!store.resolveApproval(runId, 'rejected')) {
    throw new ApprovalConflictError('Cette proposition a déjà été traitée.');
  }
}
