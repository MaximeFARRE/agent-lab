import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readProjects, removeProject, saveProject, simulateProject } from '../src/features/projects/registry.ts';
import { simulateVerifiedProject, verifyProject } from '../src/features/projects/verify.ts';
import { prepareProjectWorkspace } from '../src/features/projects/workspace.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const dataDir = process.env.AGENT_LAB_DATA_DIR ? resolve(process.env.AGENT_LAB_DATA_DIR) : join(root, 'data');
const workspacesDir = join(dataDir, 'workspaces');
const file = join(dataDir, 'projects.json');
const [command, id, approval, ...extra] = process.argv.slice(2);
try {
  if (extra.length) throw new Error('Arguments supplémentaires interdits');
  if (command === 'save' && !id) {
    const project: unknown = JSON.parse(readFileSync(0, 'utf8'));
    console.log(JSON.stringify(saveProject(file, project), null, 2));
  } else if (command === 'list' && !id) {
    console.log(JSON.stringify(readProjects(file), null, 2));
  } else if (command === 'remove' && id && !approval) {
    removeProject(file, id);
    console.log(JSON.stringify({ removed: id }));
  } else if (
    id &&
    ['plan', 'simulate', 'verify', 'prepare'].includes(command) &&
    (command === 'prepare' ? approval === '--autoriser-pilote' : !approval)
  ) {
    const project = readProjects(file).find((p) => p.id === id);
    if (!project) throw new Error('Projet inconnu');
    if (command === 'prepare') {
      // Explicit invocation is the gate: never prepare a registered project automatically.
      for (const dir of [dataDir, workspacesDir]) {
        try {
          mkdirSync(dir, { mode: 0o700 });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        }
        if (!lstatSync(dir).isDirectory()) throw new Error('Répertoire de travail local invalide.');
      }
      const destination = join(workspacesDir, randomUUID());
      console.log(
        JSON.stringify({ workspace: destination, ...prepareProjectWorkspace(project, destination) }, null, 2),
      );
    } else {
      console.log(
        JSON.stringify(
          command === 'verify'
            ? verifyProject(project)
            : command === 'plan'
              ? simulateProject(project)
              : await simulateVerifiedProject(project),
          null,
          2,
        ),
      );
    }
  } else
    throw new Error(
      'Usage : node scripts/projects.ts save|list|remove|plan|simulate|verify [id], ou prepare <id> --autoriser-pilote',
    );
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Erreur');
  process.exitCode = 1;
}
