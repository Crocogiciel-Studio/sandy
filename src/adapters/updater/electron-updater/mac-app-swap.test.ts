import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bundleOf, prepareSwap, stageUpdate } from './mac-app-swap';

const SCRIPT = resolve('build/swap-mac-app.sh');

let root: string;
let folder: string;
let app: string;
let work: string;
let signal: string;
let bin: string;
const children: ChildProcess[] = [];

function command(name: string, body: string): void {
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

// The first line of a fake Info.plist is the identifier, the second the version.
function bundle(path: string, version: string, id = 'dev.sandy'): void {
  mkdirSync(join(path, 'Contents/MacOS'), { recursive: true });
  writeFileSync(join(path, 'Contents/Info.plist'), `${id}\n${version}\n`);
}

const versionAt = (path: string): string | undefined => readFileSync(join(path, 'Contents/Info.plist'), 'utf8').split('\n')[1];
const read = (name: string): string => (existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8') : '');

function setup(folderName = 'Applications'): void {
  folder = join(root, folderName);
  app = join(folder, 'Sandy.app');
  work = join(folder, '.sandy-update');
  bundle(app, '1.4.0');
}

// A process that has already quit, unless told otherwise.
const deadPid = (): number => spawnSync('true').pid;

function swap({ pid = deadPid(), quit = 0, start = 1 } = {}) {
  const { status, stdout } = spawnSync('sh', [SCRIPT, String(pid), app, work, signal, String(quit), String(start)], {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env['PATH']}`, ROOT: root, SIGNAL: signal },
  });
  return { status, stdout };
}

describe.skipIf(process.platform === 'win32')('macOS app swap', () => {
  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'sandy-swap-')));
    bin = join(root, 'bin');
    signal = join(root, 'installing-update');
    mkdirSync(bin);
    setup();
  });
  afterEach(() => {
    children.splice(0).forEach((child) => child.kill('SIGKILL'));
    if (existsSync(folder)) chmodSync(folder, 0o755);
    rmSync(root, { recursive: true, force: true });
  });

  describe('swap-mac-app.sh', () => {
    // Records which version was opened; the new one confirms its start unless `starts` is false.
    function opens(starts: boolean): void {
      command('open', `for last; do :; done\nversion=$(sed -n 2p "$last/Contents/Info.plist")\necho "$version" >> "$ROOT/opened"\n${starts ? '[ "$version" != 1.5.0 ] || rm -f "$SIGNAL"' : ''}`);
    }
    beforeEach(() => {
      bundle(join(work, 'new.app'), '1.5.0');
      writeFileSync(signal, '1.5.0');
      command('pkill', 'printf "%s\\n" "$@" > "$ROOT/killed"');
      opens(true);
    });

    it('puts the new version in place and deletes the previous one once it has started', () => {
      expect(swap().status).toBe(0);
      expect(versionAt(app)).toBe('1.5.0');
      expect(readdirSync(folder)).toEqual(['Sandy.app']);
      expect(read('opened')).toBe('1.5.0\n');
      expect(read('killed')).toBe('');
    });

    it('works from a path with spaces, quotes and shell or regex characters', () => {
      setup(`It's my "apps" $(touch x) (1)+*`);
      bundle(join(work, 'new.app'), '1.5.0');
      expect(swap().status).toBe(0);
      expect(versionAt(app)).toBe('1.5.0');
      expect(readdirSync(folder)).toEqual(['Sandy.app']);
    });

    it('puts the previous version back when the new one does not start', () => {
      opens(false);
      expect(swap().status).toBe(1);
      expect(versionAt(app)).toBe('1.4.0');
      expect(readdirSync(folder)).toEqual(['Sandy.app']);
      expect(read('opened')).toBe('1.5.0\n1.4.0\n');
      expect(read('killed')).toContain('-KILL');
      expect(existsSync(signal)).toBe(true);
    });

    it('puts the previous version back at once when the new one cannot be opened', () => {
      command('open', 'for last; do :; done\nsed -n 2p "$last/Contents/Info.plist" >> "$ROOT/opened"\ngrep -q 1.4.0 "$last/Contents/Info.plist"');
      const started = Date.now();
      expect(swap({ start: 60 }).status).toBe(1);
      expect(Date.now() - started).toBeLessThan(30_000);
      expect(versionAt(app)).toBe('1.4.0');
      expect(read('opened')).toBe('1.5.0\n1.4.0\n');
    });

    it('stops the new version by its full path, and no other copy of Sandy', async () => {
      setup('apps (1)+');
      bundle(join(work, 'new.app'), '1.5.0');
      rmSync(join(bin, 'pkill'));
      opens(false);
      const running = (path: string): ChildProcess => {
        const child = spawn('sleep', ['60'], { argv0: join(path, 'Contents/MacOS/Sandy') });
        children.push(child);
        return child;
      };
      const mine = running(app);
      const other = running(join(root, 'other', 'Sandy.app'));
      const died = new Promise((done) => mine.once('exit', (_code, by) => done(by)));

      expect(swap().status).toBe(1);

      expect(await died).toBe('SIGKILL');
      expect(other.exitCode ?? other.signalCode).toBeNull();
    });

    it.skipIf(process.getuid?.() === 0)('changes nothing in a folder it cannot write, and reopens the app', () => {
      chmodSync(folder, 0o555);
      expect(swap().status).toBe(1);
      expect(versionAt(app)).toBe('1.4.0');
      expect(read('opened')).toBe('1.4.0\n');
      expect(existsSync(signal)).toBe(true);
    });

    it('puts the previous version back when the second move fails', () => {
      command('mv', 'case "$1" in */new.app) exit 1 ;; esac\nexec /bin/mv "$@"');
      expect(swap().status).toBe(1);
      expect(versionAt(app)).toBe('1.4.0');
      expect(read('opened')).toBe('1.4.0\n');
    });

    it('keeps the previous version when it cannot be put back', () => {
      opens(false);
      command('mv', 'case "$2" in */failed.app) exit 1 ;; esac\nexec /bin/mv "$@"');
      const { status, stdout } = swap();
      expect(status).toBe(1);
      expect(versionAt(join(work, 'previous.app'))).toBe('1.4.0');
      expect(stdout).toContain(join(work, 'previous.app'));
    });

    it('changes nothing without a new version to put in place', () => {
      rmSync(join(work, 'new.app'), { recursive: true });
      expect(swap().status).toBe(1);
      expect(versionAt(app)).toBe('1.4.0');
      expect(read('opened')).toBe('1.4.0\n');
    });

    it('changes nothing while sandy has not quit', () => {
      expect(swap({ pid: process.pid, quit: 1 }).status).toBe(1);
      expect(versionAt(app)).toBe('1.4.0');
      expect(versionAt(join(work, 'new.app'))).toBe('1.5.0');
      expect(read('opened')).toBe('');
    });
  });

  describe('prepareSwap', () => {
    it('finds the bundle of the running app', () => {
      expect(bundleOf('/Applications/Sandy.app/Contents/MacOS/Sandy')).toBe('/Applications/Sandy.app');
    });

    it('leaves an empty work folder next to the app', async () => {
      bundle(join(work, 'new.app'), '1.4.5');
      await prepareSwap(app);
      expect(readdirSync(work)).toEqual([]);
    });

    it.skipIf(process.getuid?.() === 0)('refuses a folder the user cannot change', async () => {
      chmodSync(folder, 0o555);
      await expect(prepareSwap(app)).rejects.toThrow('cannot replace itself');
    });

    it('refuses the copy macOS runs in place of a quarantined app', async () => {
      setup('AppTranslocation/1234/d');
      await expect(prepareSwap(app)).rejects.toThrow('cannot replace itself');
    });
  });

  describe('stageUpdate', () => {
    const path = process.env['PATH'];
    // The zip is a folder here, and `ditto -x -k <zip> <dir>` a copy of what it holds.
    const zip = (): string => join(root, 'update.zip');
    beforeEach(async () => {
      command('ditto', 'cp -R "$3/." "$4"');
      command('plutil', 'for last; do :; done\ncase "$2" in CFBundleIdentifier) sed -n 1p "$last" ;; CFBundleShortVersionString) sed -n 2p "$last" ;; *) exit 1 ;; esac');
      process.env['PATH'] = `${bin}:${path}`;
      await prepareSwap(app);
    });
    afterEach(() => {
      process.env['PATH'] = path;
    });

    it('unpacks the expected version next to the app', async () => {
      bundle(join(zip(), 'Sandy.app'), '1.5.0');
      await stageUpdate(zip(), app, '1.5.0');
      expect(readdirSync(work)).toEqual(['new.app']);
    });

    it.each([
      ['another version', '1.3.0', 'dev.sandy'],
      ['another app', '1.5.0', 'dev.other'],
    ])('refuses %s and leaves nothing behind', async (_what, version, id) => {
      bundle(join(zip(), 'Sandy.app'), version, id);
      await expect(stageUpdate(zip(), app, '1.5.0')).rejects.toThrow('is not Sandy 1.5.0');
      expect(existsSync(work)).toBe(false);
    });

    it('refuses a download without an app', async () => {
      mkdirSync(zip());
      await expect(stageUpdate(zip(), app, '1.5.0')).rejects.toThrow('holds no app');
    });
  });
});
