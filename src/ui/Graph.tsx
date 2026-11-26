import { Background, BackgroundVariant, Controls, Handle, MarkerType, Position, ReactFlow } from '@xyflow/react';
import type { Edge, Node, NodeProps } from '@xyflow/react';
import { Bot, CircleCheck, Folder, ShieldCheck } from 'lucide-react';
import type { Run, StepId } from '../shared/contracts.ts';
import { labels } from './format.ts';

type StepNode = Node<{ step: Run['steps'][number]; inspect: () => void }, 'step'>;
const icons = { prepare: Folder, document: Bot, verify: ShieldCheck };

function StepCard({ data, selected }: NodeProps<StepNode>) {
  const { step, inspect } = data;
  const Icon = icons[step.id];
  return <div className={`step-card ${step.status}${selected ? ' selected' : ''}`}>
    {step.id !== 'prepare' && <Handle type="target" position={Position.Left} />}
    <button className="step-content nopan" onClick={inspect} aria-pressed={selected} aria-label={`${step.label} · ${labels[step.status]}`}>
      <span className="step-top">
        <span className="step-icon"><Icon size={16} /></span>
        <span className={`step-state ${step.status}`}>
          {step.status === 'succeeded' ? <CircleCheck size={13} /> : <span className="dot" />}{labels[step.status]}
        </span>
      </span>
      <strong>{step.label}</strong>
      <span className="step-kind">{step.id === 'document' ? 'Pi RPC' : 'Contrôle local'}</span>
    </button>
    {step.id !== 'verify' && <Handle type="source" position={Position.Right} />}
  </div>;
}

const nodeTypes = { step: StepCard };

export function Graph({ run, selected, onSelect }: { run: Run; selected: StepId | null; onSelect: (id: StepId | null) => void }) {
  const nodes: StepNode[] = run.steps.map((step, position) => ({
    id: step.id, data: { step, inspect: () => onSelect(step.id) }, type: 'step', position: { x: position * 244, y: 0 }, selected: step.id === selected,
    ariaLabel: `${step.label} · ${labels[step.status]}`,
  }));
  const edges: Edge[] = run.steps.slice(1).map((step, i) => ({
    id: step.id, source: run.steps[i].id, target: step.id, animated: step.status === 'running',
    markerEnd: { type: MarkerType.ArrowClosed, color: step.status === 'pending' ? '#53616d' : '#64c9a9' },
    style: { stroke: step.status === 'pending' ? '#53616d' : '#64c9a9', strokeWidth: 1.5 },
  }));
  return <ReactFlow<StepNode> nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.18, maxZoom: 1 }}
    className="dark" minZoom={0.28} maxZoom={1.8} nodesDraggable={false} nodesConnectable={false}
    nodesFocusable={false} elementsSelectable={false} deleteKeyCode={null} zoomOnScroll={false} onPaneClick={() => onSelect(null)}
    ariaLabelConfig={{ 'controls.ariaLabel': 'Commandes du graphe' }}>
    <Background variant={BackgroundVariant.Dots} gap={20} size={1.25} color="#2b3944" />
    <Controls position="bottom-right" showInteractive={false} />
  </ReactFlow>;
}
