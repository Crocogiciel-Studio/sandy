import { describe, expect, it } from 'vitest';
import type { AgentProtocol } from '../ports/agent-protocol';
import type { SandboxProvider } from '../ports/sandbox-provider';
import { CommandNotFoundError, type TerminalOptions, type TerminalProvider } from '../ports/terminal-provider';
import { startSession } from './start-session';

const sandbox: SandboxProvider = {
  listAgents: () => ['claude'],
  listKits: () => [],
  checkInstall: async () => ({ version: '0.49.2' }),
  checkSignIn: async () => 'signed-in' as const,
  isCloned: async () => false,
  fileExists: async () => false,
  signInCommand: () => ({ command: 'sbx', args: ['login'] }),
  sessionCommand: ({ agent, projectPath, name }) => ({ command: 'sbx', args: ['run', agent, projectPath, '--name', name] }),
  prepare: async () => undefined,
  streamCommand: () => ({ command: 'sbx', args: [] }),
  list: async () => [],
  copyIn: async () => {},
  stop: async () => {},
  remove: async () => {},
  policyLog: async () => ({ allowed: [], blocked: [] }),
  allowHost: async () => {},
  attachCommand: ({ name }) => ({ command: 'sbx', args: ['run', '--name', name] }),
};

function fakeTerminal(open: (options: TerminalOptions) => Promise<string>, written: string[] = []): TerminalProvider {
  return {
    open,
    write: (id, data) => written.push(`${id}:${data}`),
    resize: () => {},
    close: () => {},
    onData: () => () => {},
    onLine: () => () => {},
    onExit: () => () => {},
    list: async () => [],
    attach: async () => ({ kind: 'screen', cols: 80, rows: 24, data: '' }),
  };
}

describe('startSession', () => {
  it('opens a terminal on the sandbox session command', async () => {
    const opened: TerminalOptions[] = [];
    const terminal = fakeTerminal(async (options) => {
      opened.push(options);
      return 'term-1';
    });

    const id = await startSession(
      { sandbox, terminal, protocols: [] },
      { agent: 'claude', projectPath: '/home/me/Mon Projet', cols: 100, rows: 30, view: 'terminal' },
    );

    expect(id).toEqual({ id: 'term-1' });
    expect(opened).toEqual([
      {
        command: 'sbx',
        args: ['run', 'claude', '/home/me/Mon Projet', '--name', expect.stringMatching(/^claude-mon-projet-[0-9a-f]{6}$/)],
        cwd: '/home/me/Mon Projet',
        cols: 100,
        rows: 30,
        meta: { sandboxName: expect.stringMatching(/^claude-mon-projet-[0-9a-f]{6}$/), projectPath: '/home/me/Mon Projet', agent: 'claude', view: 'terminal' },
      },
    ]);
  });

  it('names the sandbox with the suffix when given', async () => {
    const opened: TerminalOptions[] = [];
    const terminal = fakeTerminal(async (options) => {
      opened.push(options);
      return 'term-2';
    });

    await startSession({ sandbox, terminal, protocols: [] }, { agent: 'claude', projectPath: '/srv/app', cols: 80, rows: 24, view: 'terminal', suffix: 'ab12cd' });

    expect(opened[0]?.args.at(-1)).toMatch(/^claude-app-[0-9a-f]{6}-ab12cd$/);
  });

  it.each([
    ['cloned', true],
    ['mounted', false],
    [undefined, false],
  ] as const)('creates the sandbox with workspace %s in both views', async (workspace, clone) => {
    const asked: unknown[] = [];
    const provider: SandboxProvider = {
      ...sandbox,
      sessionCommand: (request) => (asked.push(request.clone), sandbox.sessionCommand(request)),
      prepare: async (request) => void asked.push(request.clone),
    };
    const protocol: AgentProtocol = {
      agent: 'claude',
      open: () => ({ args: () => [], initialLines: () => [], decode: () => [], encode: () => [], conversationId: () => undefined }),
    };
    const deps = { sandbox: provider, terminal: fakeTerminal(async () => 'id'), protocols: [protocol] };
    const request = { agent: 'claude', projectPath: '/srv/app', cols: 80, rows: 24, ...(workspace && { workspace }) };

    await startSession(deps, { ...request, view: 'terminal' });
    await startSession(deps, { ...request, view: 'formatted' });

    expect(asked).toEqual([clone, clone]);
  });

  it.each([[['node']], [[]], [undefined]])('creates the sandbox with kits %j in both views', async (kits) => {
    const asked: unknown[] = [];
    const provider: SandboxProvider = {
      ...sandbox,
      sessionCommand: (request) => (asked.push(request.kits), sandbox.sessionCommand(request)),
      prepare: async (request) => void asked.push(request.kits),
    };
    const protocol: AgentProtocol = {
      agent: 'claude',
      open: () => ({ args: () => [], initialLines: () => [], decode: () => [], encode: () => [], conversationId: () => undefined }),
    };
    const deps = { sandbox: provider, terminal: fakeTerminal(async () => 'id'), protocols: [protocol] };
    const request = { agent: 'claude', projectPath: '/srv/app', cols: 80, rows: 24, ...(kits && { kits }) };

    await startSession(deps, { ...request, view: 'terminal' });
    await startSession(deps, { ...request, view: 'formatted' });

    expect(asked).toEqual([kits, kits]);
  });

  it('surfaces a missing sbx command', async () => {
    const terminal = fakeTerminal(async ({ command }) => {
      throw new CommandNotFoundError(command);
    });

    await expect(
      startSession({ sandbox, terminal, protocols: [] }, { agent: 'claude', projectPath: '/srv/app', cols: 80, rows: 24, view: 'terminal' }),
    ).rejects.toEqual(new CommandNotFoundError('sbx'));
  });

  describe('in the formatted view', () => {
    // An agent whose handshake is one line, decoded as a notice so the test can see it was decoded.
    const protocol: AgentProtocol = {
      agent: 'claude',
      open: ({ cwd, resumeId }) => ({
        args: () => ['claude', '--cwd', cwd, ...(resumeId ? ['--resume', resumeId] : [])],
        initialLines: () => ['{"hello":1}'],
        decode: (stream, line) => [{ type: 'notice', text: `${stream} ${line}` }],
        encode: () => [],
        conversationId: () => undefined,
      }),
    };

    function setup(prepare: SandboxProvider['prepare'] = async () => undefined) {
      const steps: string[] = [];
      const opened: TerminalOptions[] = [];
      const written: string[] = [];
      const provider: SandboxProvider = {
        ...sandbox,
        prepare: async (request) => {
          steps.push('prepare');
          await prepare(request);
        },
        streamCommand: ({ name, projectPath, argv }) => ({ command: 'sbx', args: ['exec', '-i', '-w', projectPath, name, ...argv] }),
      };
      const terminal = fakeTerminal(async (options) => {
        steps.push('open');
        opened.push(options);
        return 'pipe-1';
      }, written);
      return { deps: { sandbox: provider, terminal, protocols: [protocol] }, steps, opened, written };
    }

    it('prepares the sandbox, then runs the agent on pipes and writes its first lines', async () => {
      const { deps, steps, opened, written } = setup();

      const session = await startSession(deps, { agent: 'claude', projectPath: '/srv/app', cols: 80, rows: 24, view: 'formatted', suffix: 'ab12cd' });

      expect(steps).toEqual(['prepare', 'open']);
      const name = opened[0]?.meta?.['sandboxName'];
      expect(opened).toEqual([
        {
          kind: 'pipe',
          command: 'sbx',
          args: ['exec', '-i', '-w', '/srv/app', name, 'claude', '--cwd', '/srv/app'],
          cwd: '/srv/app',
          cols: 80,
          rows: 24,
          meta: { sandboxName: expect.stringMatching(/^claude-app-[0-9a-f]{6}-ab12cd$/), projectPath: '/srv/app', agent: 'claude', view: 'formatted' },
        },
      ]);
      expect(written).toEqual(['pipe-1:{"hello":1}']);
      expect(session).toEqual({ id: 'pipe-1', feed: { codec: expect.anything(), events: [{ type: 'notice', text: 'in {"hello":1}' }] } });
    });

    it('opens nothing when the launch is cancelled as the sandbox gets ready', async () => {
      const controller = new AbortController();
      const { deps, steps } = setup(async () => controller.abort());

      await expect(
        startSession({ ...deps, progress: { signal: controller.signal } }, { agent: 'claude', projectPath: '/srv/app', cols: 80, rows: 24, view: 'formatted' }),
      ).rejects.toThrow('aborted');
      expect(steps).toEqual(['prepare']);
    });

    it('opens a terminal as today for an agent without a protocol', async () => {
      const { deps, steps, opened } = setup();

      const session = await startSession(deps, { agent: 'gemini', projectPath: '/srv/app', cols: 80, rows: 24, view: 'formatted' });

      expect(steps).toEqual(['open']);
      expect(session).toEqual({ id: 'pipe-1' });
      expect(opened[0]).toMatchObject({ args: ['run', 'gemini', '/srv/app', '--name', expect.any(String)], meta: { view: 'terminal' } });
      expect(opened[0]?.kind).toBeUndefined();
    });

    it('opens nothing when the sandbox cannot be prepared', async () => {
      const { deps, steps } = setup(async () => {
        throw new Error('sbx run failed: no space left');
      });

      await expect(startSession(deps, { agent: 'claude', projectPath: '/srv/app', cols: 80, rows: 24, view: 'formatted' })).rejects.toThrow('no space left');
      expect(steps).toEqual(['prepare']);
    });
  });
});
