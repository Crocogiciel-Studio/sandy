import { describe, expect, it } from 'vitest';
import type { SandboxProvider } from '../ports/sandbox-provider';
import { dropFiles } from './drop-files';

// `clone`: the files a cloned sandbox has; mounted when missing.
function fakeSandbox(fail = false, clone?: string[]) {
  const asked: string[] = [];
  const copies: Array<{ sandboxName: string; hostPath: string; sandboxPath: string }> = [];
  const sandbox: SandboxProvider = {
    listAgents: () => [],
    listKits: () => [],
    checkInstall: async () => ({ version: '0.49.2' }),
    checkSignIn: async () => 'signed-in' as const,
    isCloned: async ({ name }) => (asked.push(`cloned ${name}`), clone !== undefined),
    fileExists: async ({ path }) => (asked.push(`exists ${path}`), clone?.includes(path) ?? false),
    signInCommand: () => ({ command: 'sbx', args: ['login'] }),
    list: async () => [],
    stop: async () => {},
    remove: async () => {},
    policyLog: async () => ({ allowed: [], blocked: [] }),
    allowHost: async () => {},
    attachCommand: () => ({ command: 'sbx', args: [] }),
    sessionCommand: () => ({ command: 'sbx', args: [] }),
    prepare: async () => undefined,
    streamCommand: () => ({ command: 'sbx', args: [] }),
    copyIn: async (request) => {
      if (fail) throw new Error('copy failed');
      copies.push(request);
    },
  };
  let count = 0;
  return { copies, asked, deps: { sandbox, uniqueId: () => `id${++count}` } };
}

describe('dropFiles', () => {
  it('passes project files through without copying', async () => {
    const { deps, copies } = fakeSandbox();

    const paths = await dropFiles(deps, { sandboxName: 's', projectPath: '/work/app', paths: ['/work/app/a.ts'] });

    expect(paths).toEqual(['/work/app/a.ts']);
    expect(copies).toEqual([]);
  });

  it('copies outside files into the sandbox and returns the sandbox path', async () => {
    const { deps, copies } = fakeSandbox();

    const paths = await dropFiles(deps, {
      sandboxName: 's',
      projectPath: '/work/app',
      paths: ['/work/app/a.ts', '/Users/me/Downloads/b.png', '/Users/me/Downloads/c.png'],
    });

    expect(paths).toEqual(['/work/app/a.ts', '/tmp/sandy-drop-id1-b.png', '/tmp/sandy-drop-id2-c.png']);
    expect(copies[0]).toEqual({
      sandboxName: 's',
      hostPath: '/Users/me/Downloads/b.png',
      sandboxPath: '/tmp/sandy-drop-id1-b.png',
    });
  });

  it('on a clone, keeps the path of a project file it has and copies one it lacks', async () => {
    const { deps, copies } = fakeSandbox(false, ['/work/app/a.ts']);

    const paths = await dropFiles(deps, { sandboxName: 's', projectPath: '/work/app', paths: ['/work/app/a.ts', '/work/app/.env'] });

    expect(paths).toEqual(['/work/app/a.ts', '/tmp/sandy-drop-id1-.env']);
    expect(copies).toEqual([{ sandboxName: 's', hostPath: '/work/app/.env', sandboxPath: '/tmp/sandy-drop-id1-.env' }]);
  });

  it('asks about the mode only for a project file, and about files only on a clone', async () => {
    const { deps, asked } = fakeSandbox();

    await dropFiles(deps, { sandboxName: 's', projectPath: '/work/app', paths: ['/elsewhere/a.png'] });
    expect(asked).toEqual([]);
    await dropFiles(deps, { sandboxName: 's', projectPath: '/work/app', paths: ['/work/app/a.ts', '/work/app/b.ts'] });
    expect(asked).toEqual(['cloned s']);
  });

  it('rejects when a copy fails', async () => {
    const { deps } = fakeSandbox(true);

    await expect(
      dropFiles(deps, { sandboxName: 's', projectPath: '/work/app', paths: ['/elsewhere/a.png'] }),
    ).rejects.toThrow('copy failed');
  });
});
