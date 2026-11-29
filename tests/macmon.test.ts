import { expect, it } from 'vitest';
import { parseMacmon } from '../src/integrations/macmon.ts';

it('normalise les unités macmon sans inventer les champs absents', () => {
  const sample = parseMacmon({
    timestamp: '2026-01-01T00:00:00Z',
    cpu_scaled_ratio: 0.25,
    gpu_scaled_ratio: 0.5,
    sys_power: 12.5,
    memory: { ram_usage: 4096, pressure_percent: 30 },
    temp: { cpu_temp_avg: 42 },
  });
  expect(sample).toEqual({
    timestamp: '2026-01-01T00:00:00.000Z',
    cpuPercent: 25,
    gpuPercent: 50,
    memoryUsedBytes: 4096,
    memoryTotalBytes: null,
    memoryPressurePercent: 30,
    cpuTemperatureC: 42,
    gpuTemperatureC: null,
    systemPowerW: 12.5,
    chipPowerW: null,
  });
  expect(parseMacmon({ timestamp: 'invalid' })).toBeNull();
  expect(parseMacmon({ timestamp: '2026-01-01T00:00:00Z', cpu_scaled_ratio: 2 })?.cpuPercent).toBeNull();
});
