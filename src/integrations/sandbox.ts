import { realpathSync } from 'node:fs';
import { join } from 'node:path';

/** Experimental policy is only used with internally-created synthetic runs. */
export function syntheticSandbox(root: string, directory: string, runtime: string = join(directory, 'tmp')) {
  const repo = join(directory, 'repo');
  const agent = join(directory, 'agent');
  const tmp = join(directory, 'tmp');
  return {
    filesystem: {
      denyRead: ['/'],
      allowRead: [
        '/usr',
        '/bin',
        '/System',
        '/Library/Developer/CommandLineTools',
        '/dev',
        '/private/etc',
        '/opt/homebrew/Cellar',
        '/opt/homebrew/opt',
        '/opt/homebrew/etc/openssl@3/openssl.cnf',
        realpathSync(join(root, 'node_modules')),
        repo,
        agent,
        tmp,
        runtime,
      ],
      allowWrite: [repo, agent, tmp, runtime],
      denyWrite: [join(agent, 'models.json')],
    },
    network: { allowedDomains: ['127.0.0.1:19478'], deniedDomains: [], allowLocalBinding: false },
  };
}

// SRT sets NO_PROXY for loopback. Route Node through its restricted proxy and
// avoid resolving localhost inside the sandbox. Arguments are passed separately.
export const proxyWrapper =
  // biome-ignore lint/suspicious/noTemplateCurlyInString: POSIX shell parameter expansion
  'http_proxy=${http_proxy%localhost:*}127.0.0.1:${http_proxy##*:}; ' +
  'export http_proxy; HTTP_PROXY=$http_proxy; export HTTP_PROXY; ' +
  'NO_PROXY=; no_proxy=; export NO_PROXY no_proxy; exec "$@"';
