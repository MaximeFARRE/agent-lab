import type { RunEvent, RunStatus, StepStatus } from '../shared/contracts.ts';

export const labels: Record<RunStatus | StepStatus, string> = {
  running: 'En cours',
  cancelling: 'Arrêt en cours',
  awaiting_approval: 'En attente d’approbation',
  succeeded: 'Réussi',
  failed: 'Échec',
  cancelled: 'Annulé',
  interrupted: 'Interrompu',
  pending: 'En attente',
};

const eventLabels: Record<string, string> = {
  'run.started': 'Exécution lancée',
  'run.cancelling': 'Arrêt demandé',
  'run.awaiting_approval': 'En attente d’approbation',
  'run.approved': 'Proposition approuvée',
  'run.rejected': 'Proposition rejetée',
  'run.succeeded': 'Exécution réussie',
  'run.failed': 'Exécution échouée',
  'run.cancelled': 'Exécution annulée',
  'run.interrupted': 'Exécution interrompue',
  'run.provenance': 'Provenance enregistrée',
  'step.started': 'Étape démarrée',
  'step.succeeded': 'Étape terminée',
  'step.failed': 'Étape échouée',
  'step.cancelled': 'Étape annulée',
  'step.interrupted': 'Étape interrompue',
  'rpc.accepted': 'Commande RPC acceptée',
  'rpc.rejected': 'Commande RPC refusée',
  'agent.started': 'Agent démarré',
  'skills.loaded': 'Skills sélectionnés chargés',
  'model.timing': 'Durée observée du modèle',
  'hardware.sample': 'Mesure matérielle globale',
  'agent.settled': 'Agent arrêté',
  'model.started': 'Tour du modèle',
  'model.completed': 'Réponse du modèle',
  'tool.started': 'Appel outil',
  'tool.completed': 'Retour outil',
  'usage.reported': 'Tokens rapportés',
  'validation.completed': 'Vérification indépendante',
  'git.report': 'Rapport Git local',
  'validation.attempt-1': 'Vérification · tentative 1',
  'validation.attempt-2': 'Vérification · tentative 2',
};

export function eventLabel(event: RunEvent) {
  const label = eventLabels[event.type] ?? event.type;
  return typeof event.payload.tool === 'string' ? `${label} · ${event.payload.tool}` : label;
}

export const clock = (date: string) => new Date(date).toLocaleTimeString('fr-FR', { hour12: false });
export const dateTime = (date: string) =>
  new Date(date).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
export const number = (value: number | null | undefined) => (value == null ? '—' : value.toLocaleString('fr-FR'));
export function metric(value: number | null | undefined, unit: string, maximumFractionDigits = 1) {
  return value == null ? '—' : `${value.toLocaleString('fr-FR', { maximumFractionDigits })} ${unit}`;
}

export function duration(start: string, end: string | null, now = Date.now()) {
  const seconds = Math.max(0, Math.floor(((end ? new Date(end).getTime() : now) - new Date(start).getTime()) / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}
