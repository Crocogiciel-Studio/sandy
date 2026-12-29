import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { accessSync, closeSync, constants, copyFileSync, mkdirSync, openSync, readdirSync, renameSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

// Next to the app, so that swapping is a rename on the same disk.
const workDirOf = (bundle: string): string => join(dirname(bundle), '.sandy-update');

// Not `fs.rm`: Electron's `fs` takes the app.asar inside a bundle for a folder.
const remove = (path: string) => run('rm', ['-rf', path]);

// `/Applications/Sandy.app` from `/Applications/Sandy.app/Contents/MacOS/Sandy`.
export const bundleOf = (execPath: string): string => dirname(dirname(dirname(execPath)));

// Refuses an app that cannot be replaced: run from its .dmg, from the hidden copy macOS makes of a quarantined app,
// or from a folder the user cannot change.
export async function prepareSwap(bundle: string): Promise<void> {
  const workDir = workDirOf(bundle);
  try {
    if (bundle.includes('/AppTranslocation/')) throw new Error('translocated');
    accessSync(bundle, constants.W_OK);
    await remove(workDir);
    mkdirSync(workDir);
  } catch {
    throw new Error('Sandy cannot replace itself where it is. Move it to your Applications folder, or download the new version.');
  }
}

async function plistValue(bundle: string, key: string): Promise<string> {
  const { stdout } = await run('plutil', ['-extract', key, 'raw', '-o', '-', join(bundle, 'Contents/Info.plist')]);
  return stdout.trim();
}

// Unpacks the downloaded zip next to the app, and keeps it only if it is the expected version of this same app.
export async function stageUpdate(zip: string, bundle: string, version: string): Promise<void> {
  const workDir = workDirOf(bundle);
  try {
    await run('ditto', ['-x', '-k', zip, workDir]);
    const name = readdirSync(workDir).find((entry) => entry.endsWith('.app'));
    if (!name) throw new Error('The download holds no app.');
    const unpacked = join(workDir, name);
    const sameApp = (await plistValue(unpacked, 'CFBundleIdentifier')) === (await plistValue(bundle, 'CFBundleIdentifier'));
    if (!sameApp || (await plistValue(unpacked, 'CFBundleShortVersionString')) !== version) throw new Error(`The download is not Sandy ${version}.`);
    renameSync(unpacked, join(workDir, 'new.app'));
  } catch (error) {
    await remove(workDir);
    throw error;
  }
}

// Leaves a detached script waiting for this process to quit. It is copied out of the bundle it replaces.
export async function startSwap({ script, bundle, signalFile, logFile }: { script: string; bundle: string; signalFile: string; logFile: string }): Promise<void> {
  const workDir = workDirOf(bundle);
  const copy = join(workDir, 'swap.sh');
  copyFileSync(script, copy);
  const log = openSync(logFile, 'a');
  try {
    const child = spawn('/bin/sh', [copy, String(process.pid), bundle, workDir, signalFile], {
      cwd: '/',
      detached: true,
      stdio: ['ignore', log, log],
      // The system's own tools, whatever the user's shell puts first.
      env: { ...process.env, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' },
    });
    await once(child, 'spawn');
    child.unref();
  } finally {
    closeSync(log);
  }
}
