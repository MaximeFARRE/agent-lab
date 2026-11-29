import { accessSync, constants, statSync } from 'node:fs';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { join } from 'node:path';

import type { HardwareSample } from '../shared/contracts.ts';

function isExecutableFile(path: string): boolean {
  try {
    if (!statSync(path).isFile()) return false;
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function measure(value: unknown, max = Infinity): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max ? value : null;
}
export function parseMacmon(value: unknown): HardwareSample | null {
  const row = object(value), memory = object(row.memory), temp = object(row.temp);
  if (typeof row.timestamp !== 'string' || !Number.isFinite(Date.parse(row.timestamp))) return null;
  const cpu = measure(row.cpu_scaled_ratio, 1), gpu = measure(row.gpu_scaled_ratio, 1);
  return { timestamp: new Date(row.timestamp).toISOString(), cpuPercent: cpu === null ? null : cpu * 100,
    gpuPercent: gpu === null ? null : gpu * 100, memoryUsedBytes: measure(memory.ram_usage),
    memoryTotalBytes: measure(memory.ram_total), memoryPressurePercent: measure(memory.pressure_percent, 100),
    cpuTemperatureC: measure(temp.cpu_temp_avg, 150), gpuTemperatureC: measure(temp.gpu_temp_avg, 150),
    systemPowerW: measure(row.sys_power), chipPowerW: measure(row.chip_power) };
}

export class MacMonitor {
  private child?: ChildProcessWithoutNullStreams;
  private latest: HardwareSample | null = null;
  private failure: string | null = null;
  private closed = false;
  private root: string;
  private onSample: (sample: HardwareSample) => void;
  constructor(root: string, onSample: (sample: HardwareSample) => void) {
    this.root = root;
    this.onSample = onSample;
  }
  start() {
    if (process.env.AGENT_LAB_MACMON === 'off') { this.failure = 'Collecte macmon désactivée'; return; }
    const candidates = [...(process.env.PATH ?? '').split(':').filter(Boolean).map((part) => join(part, 'macmon')),
      join(this.root, '.local/p0-macmon/macmon/0.12.1/bin/macmon')];
    const executable = candidates.find(isExecutableFile);
    if (!executable) { this.failure = 'macmon indisponible'; return; }
    this.child = spawn('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)(deny network*)', executable, 'pipe', '-i', '5000'], {
      stdio: ['pipe', 'pipe', 'pipe'], env: { PATH: '/usr/bin:/bin', LANG: 'C' },
    });
    let buffer = '';
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk: string) => {
      if (this.closed) return;
      buffer += chunk;
      if (buffer.length > 1024 * 1024) { this.failure = 'Sortie macmon excessive'; this.child?.kill(); return; }
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        let sample: HardwareSample | null;
        try {
          sample = parseMacmon(JSON.parse(line));
        } catch {
          this.failure = 'Mesure macmon invalide';
          continue;
        }
        if (sample) {
          this.latest = sample;
          this.failure = null;
          try { this.onSample(sample); } catch { /* ignore sink error */ }
        }
      }
    });
    this.child.stderr.resume();
    this.child.on('error', () => { this.failure = 'macmon indisponible'; });
    this.child.on('close', () => { this.child = undefined; this.failure ??= 'macmon arrêté'; });
  }
  current() { return { sample: this.latest, error: this.failure, intervalSeconds: 5 }; }
  close() {
    this.closed = true;
    const child = this.child;
    if (!child) return;
    child.kill('SIGTERM');
    const timer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }, 1000);
    timer.unref();
  }
}
