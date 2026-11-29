import { constants, readdirSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createEditToolDefinition, createReadToolDefinition } from '@earendil-works/pi-coding-agent';

const maxFileBytes = 256 * 1024;

export default function projectTools(pi) {
  const cwd = process.cwd();
  const readme = join(cwd, 'README.md');
  const skillsDir = process.env.PI_CODING_AGENT_DIR ? join(process.env.PI_CODING_AGENT_DIR, 'skills') : null;
  const skills = new Set();
  try {
    for (const entry of skillsDir ? readdirSync(skillsDir, { withFileTypes: true }) : []) {
      if (entry.isDirectory() && /^[a-z][a-z0-9-]{0,47}$/.test(entry.name)) {
        skills.add(join(skillsDir, entry.name, 'SKILL.md'));
      }
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  function resolveInsideWorkspace(inputPath) {
    const resolved = isAbsolute(inputPath) ? resolve(inputPath) : resolve(cwd, inputPath);
    if (skills.has(resolved)) return resolved;
    const rel = relative(cwd, resolved);
    if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
      throw new Error('Access denied outside the isolated project workspace.');
    }
    const parts = rel.split(sep);
    if (parts.some((part) => part === '.git' || part.startsWith('.env'))) {
      throw new Error('Access denied to Git metadata or environment files.');
    }
    return resolved;
  }

  async function useFile(path, write, operation) {
    const resolved = resolveInsideWorkspace(path);
    if (write && resolved !== readme) {
      throw new Error('Only README.md can be edited in the isolated workspace.');
    }
    const flags = (write ? constants.O_WRONLY : constants.O_RDONLY) | constants.O_NOFOLLOW | constants.O_NONBLOCK;
    const handle = await open(resolved, flags);
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxFileBytes) {
        throw new Error('Invalid or oversized workspace file.');
      }
      return await operation(handle);
    } finally {
      await handle.close();
    }
  }

  const read = createReadToolDefinition(cwd, {
    operations: {
      access: (path) => useFile(path, false, () => {}),
      readFile: (path) => useFile(path, false, (file) => file.readFile()),
    },
  });
  const edit = createEditToolDefinition(cwd, {
    operations: {
      access: (path) => useFile(path, true, () => {}),
      readFile: (path) => useFile(path, false, (file) => file.readFile()),
      async writeFile(path, content) {
        if (Buffer.byteLength(content) > maxFileBytes) throw new Error('README output exceeds 256 KiB.');
        await useFile(path, true, async (file) => {
          await file.truncate(0);
          await file.writeFile(content, 'utf8');
        });
      },
    },
  });

  pi.registerTool({
    ...read,
    name: 'read_project_file',
    executionMode: 'sequential',
    execute(id, input, ...args) {
      resolveInsideWorkspace(input.path);
      return read.execute(id, input, ...args);
    },
  });
  pi.registerTool({
    ...edit,
    name: 'edit_readme',
    executionMode: 'sequential',
    execute(id, input, ...args) {
      if (input.path !== 'README.md') throw new Error('Only README.md can be edited in the isolated workspace.');
      return edit.execute(id, input, ...args);
    },
  });
}
