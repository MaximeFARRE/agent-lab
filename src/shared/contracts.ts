export type StepId = string;
export type RunStatus =
  | 'running'
  | 'cancelling'
  | 'awaiting_approval'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'interrupted';
export type StepStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'interrupted';

export type StepKind =
  | 'prepare'
  | 'pi'
  | 'verify'
  | 'git'
  | 'project-git'
  | 'project-prepare'
  | 'project-pi'
  | 'project-verify';

export interface Approval {
  projectId: string;
  targetFile: string;
  diff: string;
  decision: 'approved' | 'rejected' | null;
  decidedAt: string | null;
}

export interface StepDefinition {
  id: StepId;
  label: string;
  description: string;
  kind?: StepKind;
}

export interface ProjectSummary {
  id: string;
  path: string;
  github: string;
  permissions: {
    read: boolean;
    isolatedWrite: boolean;
    commit: boolean;
    push: boolean;
  };
}

export interface ModelDefinition {
  id: string;
  contextWindow: number;
  maxTokens: number;
  reasoning: boolean;
}

export interface Workflow {
  id: string;
  title: string;
  description: string;
  fixture: 'greeting' | 'git-synthetic' | 'project';
  agent: string;
  model?: string;
  timeoutSeconds: number;
  skills?: string[];
  maxAttempts?: number;
  steps: StepDefinition[];
}

export interface Library {
  workflows: Workflow[];
  agents: { id: string; instructions: string }[];
  skills: { id: string; instructions: string }[];
  models?: ModelDefinition[];
  projects?: ProjectSummary[];
  fixture: { id: 'greeting'; files: string[] } | null;
  errors: string[];
}

export interface Usage {
  input: number | null;
  output: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
  totalTokens: number | null;
}

export interface RunSummary {
  id: string;
  workflowId: string;
  title: string;
  status: RunStatus;
  startedAt: string;
  finishedAt: string | null;
  error: string | null;
  totalTokens?: number | null;
  attemptCount?: number;
}

export interface Run extends RunSummary {
  workflow: Workflow;
  agentInstructions: string;
  revision: string | null;
  fingerprint: string;
  model: string;
  harness: string;
  usage: Usage | null;
  agentObserved: boolean;
  attemptCount: number;
  timing: {
    samples: number;
    latencySamples: number;
    speedSamples: number;
    firstTokenLatencyMs: number | null;
    tokensPerSecond: number | null;
  };
  verdict: Record<string, unknown> | null;
  diff: string | null;
  report: Record<string, unknown> | null;
  approval?: Approval | null;
  steps: (StepDefinition & { status: StepStatus; startedAt: string | null; finishedAt: string | null })[];
}

export interface RunEvent {
  sequence: number;
  schemaVersion: 1;
  eventId: string;
  runId: string;
  stepId: StepId | null;
  attemptId: string | null;
  timestamp: string;
  source: 'lab' | 'pi';
  sourceSequence: number | null;
  type: string;
  payload: Record<string, unknown>;
}

export function isActive(status: RunStatus) {
  return status === 'running' || status === 'cancelling';
}

export interface HardwareSample {
  timestamp: string;
  cpuPercent: number | null;
  gpuPercent: number | null;
  memoryUsedBytes: number | null;
  memoryTotalBytes: number | null;
  memoryPressurePercent: number | null;
  cpuTemperatureC: number | null;
  gpuTemperatureC: number | null;
  systemPowerW: number | null;
  chipPowerW: number | null;
}
