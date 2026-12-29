import { readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// sbx adds a `sandbox-<name>` remote to the host repository of a cloned sandbox, and removes it with the sandbox.
// `sbx ls` does not report the mode, so this remote is what tells. Never rejects: any failure reads as not cloned.
export async function hasCloneRemote(name: string, workspace: string): Promise<boolean> {
  try {
    const config = await readFile(join(await gitDir(workspace), 'config'), 'utf8');
    return config.split('\n').some((line) => line.trim() === `[remote "sandbox-${name}"]`);
  } catch {
    return false;
  }
}

// The closest `.git`, from the folder up. sbx refuses to clone where it is a file (worktree): reading its config then fails.
async function gitDir(folder: string): Promise<string> {
  const candidate = join(folder, '.git');
  const exists = await stat(candidate).then(
    () => true,
    () => false,
  );
  if (exists) return candidate;
  const parent = dirname(folder);
  if (parent === folder) throw new Error('Not in a Git repository.');
  return gitDir(parent);
}
