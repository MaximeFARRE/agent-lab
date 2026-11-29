import { readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const root = resolve('src');
function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(dir, entry.name);
    return entry.isDirectory() ? files(path) : /\.(ts|tsx)$/.test(path) ? [path] : [];
  });
}

const allowedLayers = {
  ui: new Set(['ui', 'shared']),
  shared: new Set(['shared']),
  db: new Set(['db', 'shared']),
  integrations: new Set(['integrations', 'shared']),
};

const modules = files(root);
const graph = new Map(modules.map((file) => [file, []]));
const errors = [];
for (const file of modules) {
  const source = readFileSync(file, 'utf8');
  const imports = source.matchAll(/\b(?:import|export)\s+(?:type\s+)?(?:[^;'"]*?\s+from\s+)?['"]([^'"]+)['"]/g);
  for (const match of imports) {
    const specifier = match[1];
    if (!specifier.startsWith('.')) continue;
    const target = resolve(dirname(file), specifier);
    if (!graph.has(target)) continue;
    graph.get(file).push(target);
    const from = relative(root, file);
    const to = relative(root, target);
    const fromLayer = from.split('/')[0];
    const toLayer = to.split('/')[0];
    if (fromLayer !== 'ui' && toLayer === 'ui') errors.push(`${from} -> ${to}`);
    else if (allowedLayers[fromLayer] && !allowedLayers[fromLayer].has(toLayer)) errors.push(`${from} -> ${to}`);
  }
}

const state = new Map();
function visit(file, path) {
  if (state.get(file) === 1) {
    errors.push(`Cycle: ${[...path, relative(root, file)].join(' -> ')}`);
    return;
  }
  if (state.get(file) === 2) return;
  state.set(file, 1);
  for (const target of graph.get(file)) visit(target, [...path, relative(root, file)]);
  state.set(file, 2);
}
for (const file of modules) visit(file, []);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Frontières et cycles vérifiés : ${modules.length} modules.`);
}
