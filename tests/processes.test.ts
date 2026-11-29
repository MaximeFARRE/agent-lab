import { expect, it } from 'vitest';
import { parseProcessMetrics } from '../src/integrations/processes.ts';

it('identifie le serveur, Pi (pi ou pi-rpc) et l’inférence Ollama dédiée', () => {
  const ps = [
    '  100     1   1.5  50000 /opt/homebrew/bin/node',
    '  101   100   4.2  80000 pi-rpc',
    '  200     1   0.3  40000 /opt/homebrew/bin/ollama',
    '  201   200  95.0 200000 /opt/homebrew/bin/ollama',
  ].join('\n');
  expect(parseProcessMetrics(ps, '200\n', 100)).toEqual({
    agentLab: { cpuPercent: 1.5, rssBytes: 50000 * 1024 },
    pi: { cpuPercent: 4.2, rssBytes: 80000 * 1024 },
    inference: { cpuPercent: 95.0, rssBytes: 200000 * 1024 },
  });
  expect(parseProcessMetrics(ps, '', 100).inference).toBeNull();
});
