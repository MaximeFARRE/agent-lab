import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('liste les fichiers du projet sans exposer .env, .git ni symlinks et limite l’édition à README.md', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agent-lab-ptools-'));
  try {
    const repo = join(dir, 'repo');
    mkdirSync(join(repo, 'src'), { recursive: true });
    mkdirSync(join(repo, '.git'), { recursive: true });
    writeFileSync(join(repo, 'README.md'), '# Demo\n\nOld text.\n');
    writeFileSync(join(repo, 'src/index.ts'), 'export const ok = true;\n');
    writeFileSync(join(repo, '.env'), 'SECRET=1\n');
    writeFileSync(join(repo, '.git/config'), '[core]\n');
    writeFileSync(join(dir, 'outside.txt'), 'OUTSIDE\n');
    symlinkSync(join(dir, 'outside.txt'), join(repo, 'link.txt'));

    const extension = new URL('../src/integrations/project-tools.mjs', import.meta.url).href;
    const program = `
      import assert from 'node:assert/strict';
      import install from ${JSON.stringify(extension)};
      const tools = {};
      install({ registerTool: (tool) => { tools[tool.name] = tool; } });
      const listed = (await tools.list_project_files.execute('list', {})).content[0].text;
      assert.match(listed, /README\\.md/);
      assert.match(listed, /src\\/index\\.ts/);
      assert.doesNotMatch(listed, /\\.env/);
      assert.doesNotMatch(listed, /\\.git/);
      assert.doesNotMatch(listed, /link\\.txt/);
      await assert.rejects(Promise.resolve().then(() => tools.list_project_files.execute('bad', { directory: '..' })), /outside/);
      await assert.rejects(Promise.resolve().then(() => tools.read_project_file.execute('r1', { path: '.env' })), /environment/);
      await assert.rejects(Promise.resolve().then(() => tools.read_project_file.execute('r2', { path: '../outside.txt' })), /outside/);
      await assert.rejects(Promise.resolve().then(() => tools.edit_readme.execute('e1', { path: 'src/index.ts', edits: [{ oldText: 'ok', newText: 'no' }] })), /Only README\\.md/);
      await tools.edit_readme.execute('e2', { path: 'README.md', edits: [{ oldText: 'Old text.', newText: 'New text.' }] });
      const updated = (await tools.read_project_file.execute('r3', { path: 'README.md' })).content[0].text;
      assert.match(updated, /New text\\./);
    `;
    const probe = spawnSync(process.execPath, ['--input-type=module', '-e', program], {
      cwd: repo,
      env: { HOME: dir, PATH: '/usr/bin:/bin' },
      encoding: 'utf8',
      timeout: 5000,
    });
    expect(probe.status, probe.stderr).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
