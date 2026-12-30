import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SbxSandboxProvider } from './sbx-sandbox-provider';

describe('SbxSandboxProvider', () => {
  const provider = new SbxSandboxProvider();
  const kitArgs = (...ids: string[]) => ids.flatMap((id) => ['--kit', join('/app/kits', id)]);

  it('offers the 11 built-in sbx agents', () => {
    expect(provider.listAgents()).toEqual([
      'claude',
      'codex',
      'copilot',
      'cursor',
      'devin',
      'docker-agent',
      'droid',
      'gemini',
      'kiro',
      'opencode',
      'shell',
    ]);
  });

  it('runs sbx run AGENT PATH --name NAME', () => {
    expect(
      provider.sessionCommand({ agent: 'gemini', projectPath: '/home/me/Mon Projet', name: 'gemini-mon-projet-1a2b3c' }),
    ).toEqual({ command: 'sbx', args: ['run', 'gemini', '/home/me/Mon Projet', '--name', 'gemini-mon-projet-1a2b3c'] });
  });

  it('hands Claude its state-reporting hooks after --', () => {
    const { args } = provider.sessionCommand({ agent: 'claude', projectPath: '/p', name: 'claude-p-1a2b3c' });
    expect(args.slice(0, 5)).toEqual(['run', 'claude', '/p', '--name', 'claude-p-1a2b3c']);
    const separator = args.indexOf('--');
    expect(args[separator + 1]).toBe('--settings');
    expect(Object.keys(JSON.parse(args[separator + 2]!).hooks)).toEqual(['UserPromptSubmit', 'PostToolUse', 'Notification', 'Stop']);
  });

  it('applies every kit of the agent with --kit, before the agent arguments', () => {
    const kitted = new SbxSandboxProvider(async () => '', '/app/kits');
    const { args } = kitted.sessionCommand({ agent: 'claude', projectPath: '/p', name: 'n' });
    expect(args.slice(0, 16)).toEqual(['run', 'claude', '/p', '--name', 'n', ...kitArgs('node', 'aidd', 'statusline', 'playwright', 'network'), '--']);
    expect(kitted.sessionCommand({ agent: 'codex', projectPath: '/p', name: 'n' }).args).toEqual(['run', 'codex', '/p', '--name', 'n', ...kitArgs('node', 'aidd', 'playwright', 'network')]);
    expect(kitted.sessionCommand({ agent: 'gemini', projectPath: '/p', name: 'n' }).args).not.toContain('--kit');
  });

  it('applies only the chosen kits and those they require', async () => {
    const calls: string[][] = [];
    const kitted = new SbxSandboxProvider(async (args) => (calls.push(args), ''), '/app/kits');
    const request = { agent: 'codex', projectPath: '/p', name: 'n' };

    expect(kitted.sessionCommand({ ...request, kits: ['aidd'] }).args.slice(5)).toEqual(kitArgs('node', 'aidd'));
    expect(kitted.sessionCommand({ ...request, kits: [] }).args).not.toContain('--kit');
    await kitted.prepare({ ...request, kits: ['aidd'] });
    await kitted.prepare({ ...request, kits: [] });
    expect(calls).toEqual([['run', '-d', 'codex', '/p', '--name', 'n', ...kitArgs('node', 'aidd')], ['run', '-d', 'codex', '/p', '--name', 'n']]);
  });

  it('refuses a kit the agent does not have, without running sbx', async () => {
    const calls: string[][] = [];
    const kitted = new SbxSandboxProvider(async (args) => (calls.push(args), ''));
    const request = { agent: 'codex', projectPath: '/p', name: 'n', kits: ['statusline'] };

    expect(() => kitted.sessionCommand(request)).toThrow('Unknown kit for codex: statusline');
    await expect(kitted.prepare(request)).rejects.toThrow('Unknown kit for codex: statusline');
    expect(calls).toEqual([]);
  });

  it('prepares with sbx run -d AGENT PATH --name NAME and the kits, on its own 10-minute timeout', async () => {
    const calls: [string[], { timeoutMs?: number } | undefined][] = [];
    const preparing = new SbxSandboxProvider(async (args, options) => (calls.push([args, options]), ''), '/app/kits');

    await preparing.prepare({ agent: 'claude', projectPath: '/home/me/Mon Projet', name: 'claude-mon-projet-1a2b3c' });
    await preparing.prepare({ agent: 'gemini', projectPath: '/p', name: 'gemini-p' });

    expect(calls).toEqual([
      [['run', '-d', 'claude', '/home/me/Mon Projet', '--name', 'claude-mon-projet-1a2b3c', ...kitArgs('node', 'aidd', 'statusline', 'playwright', 'network')], { timeoutMs: 600_000 }],
      [['run', '-d', 'gemini', '/p', '--name', 'gemini-p'], { timeoutMs: 600_000 }],
    ]);
  });

  it('creates on a clone with --clone, before the kits and the agent arguments', async () => {
    const calls: string[][] = [];
    const cloning = new SbxSandboxProvider(async (args) => (calls.push(args), ''), '/app/kits');
    const request = { agent: 'claude', projectPath: '/p', name: 'n', clone: true, kits: ['node'] };

    expect(cloning.sessionCommand(request).args.slice(0, 9)).toEqual(['run', 'claude', '/p', '--name', 'n', '--clone', ...kitArgs('node'), '--']);
    await cloning.prepare(request);
    expect(calls).toEqual([['run', '-d', 'claude', '/p', '--name', 'n', '--clone', ...kitArgs('node')]]);
  });

  it('restarts an existing sandbox without its kits, which sbx would refuse', async () => {
    const calls: string[][] = [];
    const attaching = new SbxSandboxProvider(async (args) => (calls.push(args), ''));

    await attaching.prepare({ agent: 'claude', projectPath: '/p', name: 'n', kits: [] });

    expect(calls).toEqual([['run', '-d', 'claude', '/p', '--name', 'n']]);
  });

  it('rejects prepare when sbx fails', async () => {
    const failing = new SbxSandboxProvider(async () => {
      throw new Error('sbx run failed: boom');
    });
    await expect(failing.prepare({ agent: 'claude', projectPath: '/p', name: 'n' })).rejects.toThrow('boom');
  });

  it('streams with sbx exec -i -w PATH NAME ARGV', () => {
    expect(provider.streamCommand({ name: 'claude-app', projectPath: '/home/me/My App', argv: ['claude', '-p', '--verbose'] })).toEqual({
      command: 'sbx',
      args: ['exec', '-i', '-w', '/home/me/My App', 'claude-app', 'claude', '-p', '--verbose'],
    });
  });

  it('copies a file with sbx cp SRC SANDBOX:DST', async () => {
    const calls: string[][] = [];
    const copying = new SbxSandboxProvider(async (args) => (calls.push(args), ''));

    await copying.copyIn({ sandboxName: 'claude-app-1a2b3c', hostPath: '/Users/me/a b.png', sandboxPath: '/tmp/x.png' });

    expect(calls).toEqual([['cp', '/Users/me/a b.png', 'claude-app-1a2b3c:/tmp/x.png']]);
  });

  it('reads the policy log of one sandbox', async () => {
    const calls: string[][] = [];
    const logging = new SbxSandboxProvider(async (args) => (calls.push(args), '{"allowed":[],"blocked":[]}'));

    expect(await logging.policyLog('claude-app')).toEqual({ allowed: [], blocked: [] });
    expect(calls).toEqual([['policy', 'log', 'claude-app', '--json', '--limit', '500']]);
  });

  it('allows a host for one sandbox only, never globally', async () => {
    const calls: string[][] = [];
    const allowing = new SbxSandboxProvider(async (args) => (calls.push(args), ''));

    await allowing.allowHost({ name: 'claude-app', host: 'crocogiciel.com:443' });

    expect(calls).toEqual([['policy', 'allow', 'network', '--sandbox', 'claude-app', 'crocogiciel.com:443']]);
  });

  it('lists sandboxes from sbx ls --json', async () => {
    const calls: string[][] = [];
    const listing = new SbxSandboxProvider(async (args) => (calls.push(args), '[{"name":"a","agent":"claude","status":"running"}]'));

    expect(await listing.list()).toEqual([{ name: 'a', agent: 'claude', status: 'running', workspaces: [] }]);
    expect(calls).toEqual([['ls', '--json']]);
  });

  it('reports as cloned the sandbox whose repository holds its remote', async () => {
    const repo = mkdtempSync(join(tmpdir(), 'sandy-list-'));
    try {
      mkdirSync(join(repo, '.git'));
      writeFileSync(join(repo, '.git', 'config'), '[remote "sandbox-a"]\n\turl = x\n');
      const entry = { agent: 'claude', status: 'running', workspaces: [repo] };
      const listing = new SbxSandboxProvider(async () => JSON.stringify([{ name: 'a', ...entry }, { name: 'b', ...entry }]));

      expect(await listing.list()).toEqual([{ name: 'a', ...entry, cloned: true }, { name: 'b', ...entry }]);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });

  it('looks for a file with sbx exec NAME test -e PATH', async () => {
    const calls: string[][] = [];
    const having = new SbxSandboxProvider(async (args) => (calls.push(args), ''));
    const lacking = new SbxSandboxProvider(async () => {
      throw new Error('sbx exec failed: exit 1');
    });

    expect(await having.fileExists({ sandboxName: 'box', path: '/p/a b.ts' })).toBe(true);
    expect(calls).toEqual([['exec', 'box', 'test', '-e', '/p/a b.ts']]);
    expect(await lacking.fileExists({ sandboxName: 'box', path: '/p/a' })).toBe(false);
  });

  it('re-attaches with sbx run --name NAME', () => {
    expect(provider.attachCommand({ name: 'codex-app', agent: 'codex' })).toEqual({ command: 'sbx', args: ['run', '--name', 'codex-app'] });
    expect(provider.attachCommand({ name: 'claude-app', agent: 'claude' }).args.slice(0, 4)).toEqual(['run', '--name', 'claude-app', '--']);
  });

  it('stops with sbx stop NAME and removes with sbx rm -f NAME', async () => {
    const calls: string[][] = [];
    const managing = new SbxSandboxProvider(async (args) => (calls.push(args), ''));

    await managing.stop('claude-app');
    await managing.remove('claude-app');

    expect(calls).toEqual([['stop', 'claude-app'], ['rm', '-f', 'claude-app']]);
  });

  describe('checkInstall', () => {
    const failing = (code: string | undefined) =>
      new SbxSandboxProvider(async () => {
        throw Object.assign(new Error('sbx version failed: boom'), { code });
      });

    it('reads the version from sbx version --json', async () => {
      const calls: string[][] = [];
      const checking = new SbxSandboxProvider(async (args) => (calls.push(args), '{"client":{"version":"v0.49.2"}}'));

      expect(await checking.checkInstall()).toEqual({ version: '0.49.2' });
      expect(calls).toEqual([['version', '--json']]);
    });

    it('is undefined when sbx is not installed', async () => {
      expect(await failing('ENOENT').checkInstall()).toBeUndefined();
    });

    it('is undefined when the output has no version', async () => {
      expect(await new SbxSandboxProvider(async () => '{}').checkInstall()).toBeUndefined();
    });

    it('rejects when sbx is there but fails', async () => {
      await expect(failing(undefined).checkInstall()).rejects.toThrow('boom');
    });
  });

  describe('checkSignIn', () => {
    it('reads the Authentication check of sbx diagnose --json', async () => {
      const calls: string[][] = [];
      const signedIn = new SbxSandboxProvider(async (args) => (calls.push(args), '{"checks":[{"name":"Authentication","status":"pass"}]}'));

      expect(await signedIn.checkSignIn()).toBe('signed-in');
      expect(calls).toEqual([['diagnose', '--json']]);
    });

    it('still reads the report when diagnose exits non-zero', async () => {
      const failing = new SbxSandboxProvider(async () => {
        throw Object.assign(new Error('sbx diagnose failed'), { stdout: '{"checks":[{"name":"Authentication","status":"fail"}]}' });
      });

      expect(await failing.checkSignIn()).toBe('signed-out');
    });

    it('asks sbx ls when diagnose skips Authentication because the daemon is down', async () => {
      const skipped = '{"checks":[{"name":"Daemon","status":"fail"},{"name":"Authentication","status":"skip"}]}';
      const signedOut = new SbxSandboxProvider(async (args) => {
        if (args[0] === 'diagnose') return skipped;
        throw new Error('sbx ls failed: try: sbx login');
      });
      const signedIn = new SbxSandboxProvider(async (args) => (args[0] === 'diagnose' ? skipped : '[]'));

      expect(await signedOut.checkSignIn()).toBe('signed-out');
      expect(await signedIn.checkSignIn()).toBe('signed-in');
    });

    it('hands what sbx printed to the trace when it concludes signed out', async () => {
      const reports: string[] = [];
      const provider = new SbxSandboxProvider(
        async (args) => {
          if (args[0] === 'diagnose') return '{"checks":[{"name":"Authentication","status":"skip"}]}';
          throw new Error('sbx ls failed: try: sbx login');
        },
        undefined,
        (report) => reports.push(report),
      );

      expect(await provider.checkSignIn()).toBe('signed-out');
      expect(reports).toHaveLength(1);
      expect(reports[0]).toContain('$ sbx diagnose --json');
      expect(reports[0]).toContain('FAILED: sbx ls failed: try: sbx login');
    });

    it('does not trace a signed-in answer', async () => {
      const reports: string[] = [];
      const provider = new SbxSandboxProvider(async () => '{"checks":[{"name":"Authentication","status":"pass"}]}', undefined, (report) => reports.push(report));

      expect(await provider.checkSignIn()).toBe('signed-in');
      expect(reports).toEqual([]);
    });

    it('is unknown, never a rejection, when diagnose gives nothing to read', async () => {
      const broken = new SbxSandboxProvider(async () => {
        throw new Error('sbx diagnose failed');
      });

      expect(await broken.checkSignIn()).toBe('unknown');
    });
  });

  it('signs in with sbx login', () => {
    expect(provider.signInCommand()).toEqual({ command: 'sbx', args: ['login'] });
  });
});

// The real process runner, against a stand-in `sbx` script found first on PATH.
describe.skipIf(process.platform === 'win32')('SbxSandboxProvider running sbx', () => {
  const path = process.env['PATH'];
  let dir: string;
  const request = { agent: 'codex', projectPath: '/p', name: 'n' };
  const fakeSbx = (script: string): void => {
    writeFileSync(join(dir, 'sbx'), `#!/bin/sh\n${script}\n`);
    chmodSync(join(dir, 'sbx'), 0o755);
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sandy-sbx-'));
    process.env['PATH'] = `${dir}${delimiter}${path}`;
  });
  afterEach(() => {
    process.env['PATH'] = path;
    rmSync(dir, { recursive: true, force: true });
  });

  it('reports each line of stdout and stderr, without colors or carriage returns', async () => {
    fakeSbx(`printf '\\033[32mpulling\\033[0m\\r50%%\\n' >&2; echo sandbox-id`);
    const lines: string[] = [];
    await new SbxSandboxProvider().prepare(request, { onOutput: (line) => lines.push(line) });
    expect(lines.sort()).toEqual(['50%', 'pulling', 'sandbox-id']);
  });

  it('fails at once when sbx asks a question, instead of waiting for an answer', async () => {
    fakeSbx(`printf 'Continue? [y/N] ' >&2; read answer || { echo 'no answer' >&2; exit 1; }`);
    await expect(new SbxSandboxProvider().prepare(request)).rejects.toThrow('no answer');
  });

  it('stops sbx when the launch is cancelled', async () => {
    fakeSbx('echo started; exec sleep 30');
    const controller = new AbortController();
    await expect(new SbxSandboxProvider().prepare(request, { signal: controller.signal, onOutput: () => controller.abort() })).rejects.toThrow('sbx run failed');
  });
});
