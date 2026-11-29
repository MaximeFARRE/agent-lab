import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { verifyProject } from '../src/features/projects/verify.ts';
import { readProjects, removeProject, saveProject, simulateProject } from '../src/features/projects/registry.ts';

const file = resolve('data/projects.json');
const [command, id] = process.argv.slice(2);
try {
  if (command === 'save' && !id) {
    const project: unknown = JSON.parse(readFileSync(0, 'utf8'));
    console.log(JSON.stringify(saveProject(file, project), null, 2));
  } else if (command === 'list' && !id) {
    console.log(JSON.stringify(readProjects(file), null, 2));
  } else if (command === 'remove' && id) {
    removeProject(file, id);
    console.log(JSON.stringify({ removed: id }));
  } else if ((command === 'simulate' || command === 'verify') && id) {
    const project = readProjects(file).find(p => p.id === id);
    if (!project) throw new Error('Projet inconnu');
    console.log(JSON.stringify(command === 'verify' ? verifyProject(project) : simulateProject(project), null, 2));
  } else throw new Error('Usage : node scripts/projects.ts save|list|remove|simulate|verify [id]');
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Erreur');
  process.exitCode = 1;
}
