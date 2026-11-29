import { constants, readdirSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { createEditToolDefinition, createReadToolDefinition } from '@earendil-works/pi-coding-agent';

export default function fixtureTools(pi) {
  const cwd = process.cwd();
  const readme = join(cwd, 'README.md');
  const script = join(cwd, 'greet.sh');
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

  async function useFile(path, write, operation) {
    if (path !== readme && (write || (path !== script && !skills.has(path)))) {
      throw new Error('Access denied outside the synthetic greeting fixture.');
    }
    const flags = (write ? constants.O_WRONLY : constants.O_RDONLY) | constants.O_NOFOLLOW | constants.O_NONBLOCK;
    const handle = await open(path, flags);
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > (skills.has(path) ? 8192 : 4096))
        throw new Error('Invalid fixture file.');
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
        if (Buffer.byteLength(content) > 4096) throw new Error('Fixture output exceeds 4 KiB.');
        await useFile(path, true, async (file) => {
          await file.truncate(0);
          await file.writeFile(content, 'utf8');
        });
      },
    },
  });
  pi.registerTool({
    ...read,
    name: 'read_fixture',
    executionMode: 'sequential',
    execute(id, input, ...args) {
      if (!['README.md', 'greet.sh'].includes(input.path) && !skills.has(input.path))
        throw new Error('Use a fixture file or a selected skill.');
      return read.execute(id, input, ...args);
    },
  });
  pi.registerTool({
    ...edit,
    name: 'edit_fixture',
    executionMode: 'sequential',
    execute(id, input, ...args) {
      if (input.path !== 'README.md') throw new Error('Only README.md can be edited in the fixture.');
      return edit.execute(id, input, ...args);
    },
  });
}
