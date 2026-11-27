import { lstatSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = fileURLToPath(new URL('../', import.meta.url));
const data = join(root, 'data');
const runs = join(data, 'runs');
const database = join(data, 'agent-lab.sqlite');
const apply = process.argv.slice(2).length === 1 && process.argv[2] === '--apply';
if (process.argv.length > 2 && !apply) throw new Error('Usage: node scripts/prune-traces.mjs [--apply]');
for (const path of [data, runs]) if (!lstatSync(path).isDirectory()) throw new Error('Répertoire local requis.');
const stat = lstatSync(database);
if (!stat.isFile() || stat.nlink !== 1) throw new Error('Base locale invalide.');
const db = new DatabaseSync(database, { readOnly: true });
let count = 0;
let bytes = 0;
try {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const rows = db.prepare("SELECT id FROM runs WHERE finished_at < ? AND status IN ('succeeded','failed','cancelled','interrupted')").all(cutoff);
  for (const row of rows) {
    if (typeof row.id !== 'string' || !/^[a-f0-9-]{36}$/.test(row.id)) continue;
    const dir = join(runs, row.id);
    const folder = lstatSync(dir, { throwIfNoEntry: false });
    if (!folder?.isDirectory()) continue;
    for (const name of readdirSync(dir)) {
      if (!/^pi(?:-[2-9][0-9]*)?\.(?:jsonl|stderr)$/.test(name)) continue;
      const path = join(dir, name);
      const file = lstatSync(path);
      if (!file.isFile() || file.nlink !== 1) continue;
      count++; bytes += file.size;
      if (apply) unlinkSync(path);
    }
  }
} finally { db.close(); }
console.log(`${apply ? 'Supprimés' : 'Éligibles après 30 jours'} : ${count} fichiers, ${bytes} octets.`);
