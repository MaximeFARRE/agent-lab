import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { createEditToolDefinition, createReadToolDefinition } from '@earendil-works/pi-coding-agent';

export default function fixtureTools(pi) {
  const cwd = process.cwd();
  const readme = join(cwd, 'README.md');
  const script = join(cwd, 'greet.sh');

  async function useFile(path, write, operation) {
    if (path !== readme && (write || path !== script)) {
      throw new Error('Access denied outside the synthetic greeting fixture.');
    }
    const flags = (write ? constants.O_WRONLY : constants.O_RDONLY) | constants.O_NOFOLLOW | constants.O_NONBLOCK;
    const handle = await open(path, flags);
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 4096) throw new Error('Invalid fixture file.');
      return await operation(handle);
    } finally {
      await handle.close();
    }
  }

  const read = createReadToolDefinition(cwd, { operations: {
    access: (path) => useFile(path, false, () => {}),
    readFile: (path) => useFile(path, false, (file) => file.readFile()),
  } });
  const edit = createEditToolDefinition(cwd, { operations: {
    access: (path) => useFile(path, true, () => {}),
    readFile: (path) => useFile(path, false, (file) => file.readFile()),
    async writeFile(path, content) {
      if (Buffer.byteLength(content) > 4096) throw new Error('Fixture output exceeds 4 KiB.');
      await useFile(path, true, async (file) => {
        await file.truncate(0);
        await file.writeFile(content, 'utf8');
      });
    },
  } });
  pi.registerTool({
    ...read, name: 'read_fixture', executionMode: 'sequential',
    execute(id, input, ...args) {
      if (!['README.md', 'greet.sh'].includes(input.path)) throw new Error('Use README.md or greet.sh in the fixture.');
      return read.execute(id, input, ...args);
    },
  });
  pi.registerTool({
    ...edit, name: 'edit_fixture', executionMode: 'sequential',
    execute(id, input, ...args) {
      if (input.path !== 'README.md') throw new Error('Only README.md can be edited in the fixture.');
      return edit.execute(id, input, ...args);
    },
  });
}
