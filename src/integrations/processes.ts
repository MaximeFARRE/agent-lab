import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
type Process = { pid: number; parent: number; cpuPercent: number; rssBytes: number; command: string };
export type ProcessMetric = { cpuPercent: number; rssBytes: number } | null;

/** Parse ps + lsof outputs into server, Pi child, and local Ollama inference metrics. */
export function parseProcessMetrics(psStdout: string, listenerStdout: string, serverPid: number) {
  const processes: Process[] = [];
  for (const line of psStdout.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(.+)$/.exec(line);
    if (match) {
      processes.push({
        pid: Number(match[1]),
        parent: Number(match[2]),
        cpuPercent: Number(match[3]),
        rssBytes: Number(match[4]) * 1024,
        command: match[5],
      });
    }
  }
  const metric = (p: Process | undefined): ProcessMetric =>
    p ? { cpuPercent: p.cpuPercent, rssBytes: p.rssBytes } : null;
  const listenerPids = listenerStdout
    .trim()
    .split(/\s+/)
    .filter((p) => /^\d+$/.test(p))
    .map(Number);
  const server = processes.find((p) => p.pid === serverPid);
  const piCandidates = processes.filter((p) => p.parent === serverPid && /(?:^|\/)pi(?:-rpc)?$/.test(p.command));
  const pi = piCandidates.length === 1 ? piCandidates[0] : undefined;
  const listenerProcess = listenerPids.length === 1 ? processes.find((p) => p.pid === listenerPids[0]) : undefined;
  const candidates =
    listenerProcess && /(?:^|\/)ollama$/.test(listenerProcess.command)
      ? processes.filter((p) => p.parent === listenerProcess.pid && /(?:^|\/)(?:llama-server|ollama)$/.test(p.command))
      : [];
  const inference = candidates.length === 1 ? candidates[0] : undefined;
  return { agentLab: metric(server), pi: metric(pi), inference: metric(inference) };
}

/** Expose only this server, its Pi child, and children of the dedicated local Ollama listener. */
export async function processMetrics() {
  try {
    const env = { PATH: '/usr/bin:/bin:/usr/sbin', LANG: 'C' };
    const [ps, listener] = await Promise.all([
      exec('/bin/ps', ['-axo', 'pid=,ppid=,%cpu=,rss=,comm='], { env, timeout: 2000, maxBuffer: 512 * 1024 }),
      exec('/usr/sbin/lsof', ['-nP', '-iTCP:19478', '-sTCP:LISTEN', '-t'], {
        env,
        timeout: 2000,
        maxBuffer: 4096,
      }).catch(() => ({ stdout: '' })),
    ]);
    return parseProcessMetrics(ps.stdout, listener.stdout, process.pid);
  } catch {
    return { agentLab: null, pi: null, inference: null };
  }
}
