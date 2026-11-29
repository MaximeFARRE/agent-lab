import { expect, it, vi } from 'vitest';
import { ollamaStatus } from '../src/integrations/ollama-status.ts';

it('accepte des données locales bornées et refuse les réponses trop volumineuses', async () => {
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  try {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ models: [{ name: 'fixture', size: 100, size_vram: null }] })),
    );
    expect(await ollamaStatus()).toEqual([{ name: 'fixture', memoryBytes: 100, gpuMemoryBytes: null }]);
    fetchMock.mockResolvedValueOnce(new Response('x'.repeat(65537)));
    expect(await ollamaStatus()).toBeNull();
  } finally {
    fetchMock.mockRestore();
  }
});
