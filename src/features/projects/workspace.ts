import { execFileSync } from 'node:child_process';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import type { Project } from './registry.ts';
import { verifyProject } from './verify.ts';

/** Copy versionable working files into a new independent directory; no Git metadata is shared. */
export function prepareProjectWorkspace(project: Project, destination: string) {
  if (!project.permissions.isolatedWrite) throw new Error('Écriture isolée non autorisée.');
  const before = verifyProject(project);
  const git = (args: string[]) =>
    execFileSync(
      '/usr/bin/git',
      ['-C', before.canonicalPath, '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args],
      {
        env: {
          HOME: '/dev/null',
          PATH: '/usr/bin:/bin',
          LANG: 'C',
          GIT_CONFIG_NOSYSTEM: '1',
          GIT_CONFIG_GLOBAL: '/dev/null',
          GIT_OPTIONAL_LOCKS: '0',
          GIT_TERMINAL_PROMPT: '0',
        },
        timeout: 10000,
        maxBuffer: 4 * 1024 * 1024,
      },
    );
  if (git(['ls-files', '--unmerged', '-z']).length) throw new Error('Conflits Git non résolus : préparation refusée.');
  const raw = git(['ls-files', '--cached', '--others', '--exclude-standard', '-z']);
  const names = raw.toString('utf8').split('\0').filter(Boolean);
  if (!Buffer.from(names.join('\0') + (names.length ? '\0' : '')).equals(raw) || names.length > 5000) {
    throw new Error('Liste de fichiers non prise en charge ou trop volumineuse.');
  }
  mkdirSync(destination, { mode: 0o700 }); // Must not exist; never remove an existing directory.
  let total = 0;
  let copied = 0;
  try {
    for (const name of new Set(names)) {
      const components = name.split('/');
      if (components.some((part) => !part || part === '.' || part === '..' || part === '.git')) {
        throw new Error('Chemin Git non autorisé.');
      }
      let source = before.canonicalPath;
      for (const part of components.slice(0, -1)) {
        source = join(source, part);
        if (!lstatSync(source).isDirectory()) throw new Error('Répertoire source indirect ou invalide.');
      }
      source = join(source, components.at(-1)!);
      const stat = lstatSync(source, { throwIfNoEntry: false });
      if (!stat) continue; // Tracked file deleted in the working tree.
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 10 * 1024 * 1024) {
        throw new Error('Fichier source indirect, spécial ou trop volumineux.');
      }
      const handle = openSync(source, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      let bytes: Buffer;
      try {
        const opened = fstatSync(handle);
        if (
          !opened.isFile() ||
          opened.nlink !== 1 ||
          opened.ino !== stat.ino ||
          opened.dev !== stat.dev ||
          opened.size > 10 * 1024 * 1024
        ) {
          throw new Error('Fichier source modifié pendant la copie.');
        }
        const buffer = Buffer.alloc(opened.size + 1);
        let offset = 0;
        while (offset < buffer.length) {
          const count = readSync(handle, buffer, offset, buffer.length - offset, null);
          if (!count) break;
          offset += count;
        }
        if (offset !== opened.size) throw new Error('Fichier source modifié pendant la copie.');
        bytes = buffer.subarray(0, offset);
      } finally {
        closeSync(handle);
      }
      total += bytes.length;
      if (total > 100 * 1024 * 1024) throw new Error('Espace isolé trop volumineux.');
      const target = join(destination, ...components);
      mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
      writeFileSync(target, bytes, { mode: stat.mode & 0o111 ? 0o700 : 0o600, flag: 'wx' });
      copied++;
    }
    const after = verifyProject(project);
    if (before.canonicalPath !== after.canonicalPath || before.configSha256 !== after.configSha256) {
      throw new Error('Configuration modifiée pendant la copie.');
    }
    return {
      files: copied,
      bytes: total,
      canonicalPath: before.canonicalPath,
      configSha256: before.configSha256,
      containsGitMetadata: false,
    };
  } catch (error) {
    rmSync(destination, { recursive: true, force: true });
    throw error;
  }
}
