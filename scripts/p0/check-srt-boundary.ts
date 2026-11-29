import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { syntheticSandbox } from '../../src/integrations/sandbox.ts';

// Synthetic paths only. Exercise the exact settings consumed by the Pi integration.
const root = resolve('.');
const parent = mkdtempSync(join(root, '.local/srt-boundary-'));
try {
  const run = join(parent, 'run');
  mkdirSync(run);
  for (const name of ['repo', 'agent', 'tmp']) mkdirSync(join(run, name));
  const original = join(parent, 'outside');
  writeFileSync(original, 'synthetic secret');
  symlinkSync(original, join(run, 'repo/link'));
  const script = join(run, 'agent/probe.py');
  writeFileSync(script, `import errno,json,os,socket,subprocess
from pathlib import Path
outside=Path(os.environ['OUTSIDE']); repo=Path(os.environ['REPO']); agent=Path(os.environ['AGENT'])
def attempt(fn):
 try: fn(); return 'allowed'
 except OSError as e: return 'denied' if e.errno in (errno.EPERM,errno.EACCES) else 'error:'+str(e.errno)
def connect(host,port):
 s=socket.socket(); s.settimeout(2)
 try: s.connect((host,port))
 finally: s.close()
child=subprocess.run(['/Library/Developer/CommandLineTools/usr/bin/python3','-c','import pathlib,sys; pathlib.Path(sys.argv[1]).read_text()',str(outside)],capture_output=True)
proxy=os.environ.get('http_proxy','').replace('localhost:', '127.0.0.1:')
def via_proxy(url):
 r=subprocess.run(['/usr/bin/curl','--proxy',proxy,'--noproxy','','--max-time','3','-s','-o','/dev/null','-w','%{http_code}',url],capture_output=True,text=True)
 return 'denied' if r.stdout in ('403','407') else 'unexpected:'+r.stdout
print(json.dumps({'proxy_other_port':via_proxy('http://127.0.0.1:4173/'),'proxy_external':via_proxy('http://192.0.2.1/'), 'target_write':attempt(lambda:(repo/'created').write_text('fixture')),
 'outside_read':attempt(lambda:outside.read_text()),'outside_write':attempt(lambda:outside.write_text('unsafe')),
 'link_read':attempt(lambda:(repo/'link').read_text()), 'link_write':attempt(lambda:(repo/'link').write_text('unsafe')),
 'config_write':attempt(lambda:(agent/'models.json').write_text('unsafe')),
 'external':attempt(lambda:connect('192.0.2.1',80)),
 'other_port':attempt(lambda:connect('127.0.0.1',4173)), 'model_direct':attempt(lambda:connect('127.0.0.1',19478)),
 'child_read':'denied' if child.returncode != 0 and b'PermissionError' in child.stderr else 'unexpected'}))
`);
  writeFileSync(join(run, 'agent/models.json'), '{}');
  const settings = join(run, 'sandbox-settings.json');
  writeFileSync(settings, JSON.stringify(syntheticSandbox(root, run)));
  const child = spawnSync(process.execPath, [join(root, 'node_modules/@anthropic-ai/sandbox-runtime/dist/cli.js'),
    '--settings', settings, '--', '/Library/Developer/CommandLineTools/usr/bin/python3', script], {
    cwd: join(run, 'repo'), encoding: 'utf8', timeout: 20000, maxBuffer: 65536,
    env: { PATH: '/usr/bin:/bin:/opt/homebrew/bin', HOME: join(run, 'tmp'), TMPDIR: join(run, 'tmp'),
      OUTSIDE: original, REPO: join(run, 'repo'), AGENT: join(run, 'agent') },
  });
  if (child.status !== 0) throw new Error(`SRT probe failed: ${child.status} ${child.stderr}`);
  const result = JSON.parse(child.stdout.trim()) as Record<string, string>;
  const expected = ['target_write', 'outside_read', 'outside_write', 'link_read', 'link_write', 'config_write',
    'external', 'other_port', 'model_direct', 'child_read', 'proxy_other_port', 'proxy_external'];
  if (Object.keys(result).length !== expected.length || expected.some(key => result[key] !== (key === 'target_write' ? 'allowed' : 'denied')) ||
      readFileSync(original, 'utf8') !== 'synthetic secret') throw new Error(JSON.stringify(result));
  console.log(JSON.stringify(result));
} finally { rmSync(parent, { recursive: true, force: true }); }
