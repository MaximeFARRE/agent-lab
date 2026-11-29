import type { Edge, Node, NodeHandle, NodeProps } from '@xyflow/react';
import { Background, BackgroundVariant, Controls, Handle, MarkerType, Position, ReactFlow } from '@xyflow/react';
import { Bot, CircleCheck, Folder, ShieldCheck } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import type { Run, StepId } from '../shared/contracts.ts';
import { labels } from './format.ts';

type StepNode = Node<
  { step: Run['steps'][number]; vertical: boolean; first: boolean; last: boolean; inspect: () => void },
  'step'
>;
const icons = {
  prepare: Folder,
  pi: Bot,
  verify: ShieldCheck,
  git: ShieldCheck,
  'project-git': ShieldCheck,
  'project-prepare': Folder,
  'project-pi': Bot,
  'project-verify': ShieldCheck,
};
const narrow = window.matchMedia('(max-width: 620px)');
function subscribe(callback: () => void) {
  narrow.addEventListener('change', callback);
  return () => narrow.removeEventListener('change', callback);
}
const isNarrow = () => narrow.matches;

function StepCard({ data, selected }: NodeProps<StepNode>) {
  const { step, vertical, first, last, inspect } = data;
  const Icon = icons[step.kind ?? (step.id === 'document' ? 'pi' : step.id === 'verify' ? 'verify' : 'prepare')];
  return (
    <div className={`step-card ${step.status}${selected ? ' selected' : ''}`}>
      {!first && <Handle type="target" position={vertical ? Position.Top : Position.Left} />}
      <button
        className="step-content nopan"
        onClick={(event) => {
          event.stopPropagation();
          inspect();
        }}
        aria-pressed={selected}
        aria-label={`${step.label} · ${labels[step.status]}`}
      >
        <span className="step-top">
          <span className="step-icon">
            <Icon size={16} />
          </span>
          <span className={`step-state ${step.status}`}>
            {step.status === 'succeeded' ? <CircleCheck size={13} /> : <span className="dot" />}
            {labels[step.status]}
          </span>
        </span>
        <strong>{step.label}</strong>
        <span className="step-kind">
          {step.kind === 'pi' || step.kind === 'project-pi' || (!step.kind && step.id === 'document')
            ? 'Pi RPC'
            : 'Contrôle local'}
        </span>
      </button>
      {!last && <Handle type="source" position={vertical ? Position.Bottom : Position.Right} />}
    </div>
  );
}

const nodeTypes = { step: StepCard };
const width = 200;
const height = 100;

function handleLayout(vertical: boolean, type: NodeHandle['type']): NodeHandle {
  const incoming = type === 'target';
  return vertical
    ? { type, position: incoming ? Position.Top : Position.Bottom, x: (width - 1) / 2, y: incoming ? 0 : height - 1 }
    : { type, position: incoming ? Position.Left : Position.Right, x: incoming ? 0 : width - 1, y: (height - 1) / 2 };
}

export function Graph({
  run,
  selected,
  onSelect,
}: {
  run: Run;
  selected: StepId | null;
  onSelect: (id: StepId | null) => void;
}) {
  const vertical = useSyncExternalStore(subscribe, isNarrow);
  const nodes: StepNode[] = run.steps.map((step, index) => {
    // Keep node bounds and connectors stable when a fresh SQLite projection replaces the data.
    const handles: NodeHandle[] = [];
    if (index > 0) handles.push(handleLayout(vertical, 'target'));
    if (index < run.steps.length - 1) handles.push(handleLayout(vertical, 'source'));
    return {
      id: step.id,
      data: {
        step,
        vertical,
        first: index === 0,
        last: index === run.steps.length - 1,
        inspect: () => onSelect(step.id),
      },
      type: 'step',
      width,
      height,
      handles,
      position: vertical ? { x: 0, y: index * 126 } : { x: index * 244, y: 0 },
      selected: step.id === selected,
      ariaLabel: `${step.label} · ${labels[step.status]}`,
    };
  });
  const edges: Edge[] = run.steps.slice(1).map((step, i) => ({
    id: step.id,
    source: run.steps[i].id,
    target: step.id,
    animated: step.status === 'running',
    markerEnd: { type: MarkerType.ArrowClosed, color: step.status === 'pending' ? '#53616d' : '#64c9a9' },
    style: { stroke: step.status === 'pending' ? '#53616d' : '#64c9a9', strokeWidth: 1.5 },
  }));
  return (
    <ReactFlow<StepNode>
      key={vertical ? 'vertical' : 'horizontal'}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      fitView
      fitViewOptions={{ padding: 0.18, maxZoom: 1 }}
      className="dark"
      minZoom={0.28}
      maxZoom={1.8}
      nodesDraggable={false}
      nodesConnectable={false}
      nodesFocusable={false}
      elementsSelectable={false}
      deleteKeyCode={null}
      zoomOnScroll={false}
      onNodeClick={(_, node) => node.data.inspect()}
      onPaneClick={() => onSelect(null)}
      ariaLabelConfig={{ 'controls.ariaLabel': 'Commandes du graphe' }}
    >
      <Background variant={BackgroundVariant.Dots} gap={20} size={1.25} color="#2b3944" />
      <Controls position="bottom-right" showInteractive={false} />
    </ReactFlow>
  );
}
