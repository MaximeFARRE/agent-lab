import { endpoint } from './pi.ts';
function record(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
export async function ollamaStatus() {
  try {
    const response = await fetch(`${endpoint}/api/ps`, { signal: AbortSignal.timeout(1500), redirect: 'error' });
    if (!response.ok) return null;
    if (!response.body) return null;
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 65536) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
    const data = record(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if (!Array.isArray(data.models)) return null;
    return data.models.slice(0, 8).map((item) => {
      const model = record(item);
      return { name: typeof model.name === 'string' ? model.name.slice(0, 200) : null,
        memoryBytes: typeof model.size === 'number' && Number.isSafeInteger(model.size) && model.size >= 0 ? model.size : null,
        gpuMemoryBytes: typeof model.size_vram === 'number' && Number.isSafeInteger(model.size_vram) && model.size_vram >= 0 ? model.size_vram : null };
    });
  } catch { return null; }
}
