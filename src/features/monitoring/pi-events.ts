import type { RunEvent, Usage } from '../../shared/contracts.ts';

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function plainText(value: unknown, max = 4000) {
  if (!Array.isArray(value)) return undefined;
  const text = value.map(record).filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text).join('\n');
  return text ? text.slice(0, max) : undefined;
}

function metric(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function normalizePi(event: Record<string, unknown>): { type: string; payload: RunEvent['payload'] }[] {
  const message = record(event.message);
  switch (event.type) {
    case 'response':
      return [{
        type: event.success === true ? 'rpc.accepted' : 'rpc.rejected',
        payload: { command: event.command, error: typeof event.error === 'string' ? event.error.slice(0, 1000) : undefined },
      }];
    case 'agent_start':
      return [{ type: 'agent.started', payload: {} }];
    case 'turn_start':
      return [{ type: 'model.started', payload: {} }];
    case 'tool_execution_start':
      return [{
        type: 'tool.started',
        payload: { tool: event.toolName, callId: event.toolCallId, path: record(event.args).path },
      }];
    case 'tool_execution_end': {
      const result = record(event.result);
      return [{
        type: 'tool.completed',
        payload: { tool: event.toolName, callId: event.toolCallId, error: event.isError === true,
          durationMs: event.durationMs, output: plainText(result.content), diff: record(result.details).diff },
      }];
    }
    case 'message_end': {
      if (message.role !== 'assistant') return [];
      const raw = record(message.usage);
      const usage: Usage = {
        input: metric(raw.input), output: metric(raw.output), cacheRead: metric(raw.cacheRead),
        cacheWrite: metric(raw.cacheWrite), totalTokens: metric(raw.totalTokens),
      };
      const events = [{
        type: 'model.completed',
        payload: { stopReason: message.stopReason, text: plainText(message.content),
          error: typeof message.errorMessage === 'string' ? message.errorMessage.slice(0, 1000) : undefined },
      }] as ReturnType<typeof normalizePi>;
      if (Object.values(usage).some((value) => value !== null && value > 0)) {
        events.push({ type: 'usage.reported', payload: { ...usage } });
      }
      return events;
    }
    case 'agent_settled':
      return [{ type: 'agent.settled', payload: { aborted: event.aborted === true } }];
    default:
      return [];
  }
}
