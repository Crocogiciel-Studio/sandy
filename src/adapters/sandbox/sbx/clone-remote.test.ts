import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hasCloneRemote } from './clone-remote';

describe('hasCloneRemote', () => {
  let repo: string;
  const writeConfig = (...remotes: string[]): void => {
    mkdirSync(join(repo, '.git'), { recursive: true });
    writeFileSync(join(repo, '.git', 'config'), ['[core]', '\tbare = false', ...remotes.flatMap((name) => [`[remote "${name}"]`, '\turl = x'])].join('\n'));
  };

  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'sandy-clone-'));
  });
  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  it("finds the sandbox's own remote among others", async () => {
    writeConfig('origin', 'sandbox-a');
    expect(await hasCloneRemote('a', repo)).toBe(true);
  });

  it('finds it from a subfolder of the repository', async () => {
    writeConfig('sandbox-a');
    const workspace = join(repo, 'packages', 'app');
    mkdirSync(workspace, { recursive: true });
    expect(await hasCloneRemote('a', workspace)).toBe(true);
  });

  it('does not take the remote of a longer or shorter name for its own', async () => {
    writeConfig('sandbox-a-b');
    expect(await hasCloneRemote('a', repo)).toBe(false);
    expect(await hasCloneRemote('a-b-c', repo)).toBe(false);
  });

  it('stops at the closest repository', async () => {
    writeConfig('sandbox-a');
    const nested = join(repo, 'nested');
    mkdirSync(join(nested, '.git'), { recursive: true });
    writeFileSync(join(nested, '.git', 'config'), '[core]\n');
    expect(await hasCloneRemote('a', nested)).toBe(false);
  });

  it('is false without a repository, with a .git file, or with an unreadable config', async () => {
    expect(await hasCloneRemote('a', repo)).toBe(false);
    mkdirSync(join(repo, '.git', 'config'), { recursive: true });
    expect(await hasCloneRemote('a', repo)).toBe(false);
    rmSync(join(repo, '.git'), { recursive: true });
    writeFileSync(join(repo, '.git'), 'gitdir: /elsewhere');
    expect(await hasCloneRemote('a', repo)).toBe(false);
  });
});
