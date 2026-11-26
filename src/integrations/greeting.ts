import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Pin the initial synthetic bytes from P0 so a local path can never become an execution target.
const fixtureFiles = {
  'README.md': '4abf405a8c87d0228b7dd85ae57312b672031cb1b58ef4b467d547f1236be68b',
  'greet.sh': '27a3bbb7bd1eabda85e444ca7628972bb5db369fd26b2160c00d6f46b16a6c1e',
};

export function readGreeting(root: string) {
  for (const directory of ['fixtures', 'fixtures/greeting']) {
    if (!lstatSync(join(root, directory)).isDirectory()) throw new Error('Répertoire de fixture invalide.');
  }
  return Object.entries(fixtureFiles).map(([name, sha256]) => {
    const path = join(root, 'fixtures/greeting', name);
    const file = lstatSync(path);
    if (!file.isFile() || file.nlink !== 1 || file.size > 4096) throw new Error('Fichier de fixture invalide.');
    const bytes = readFileSync(path);
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('Contenu de fixture invalide.');
    return { name, bytes };
  });
}
