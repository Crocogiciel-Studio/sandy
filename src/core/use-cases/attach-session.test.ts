import { describe, expect, it } from 'vitest';
import type { AgentProtocol } from '../ports/agent-protocol';
import type { SandboxInfo, SandboxProvider } from '../ports/sandbox-provider';
import type { TerminalOptions, TerminalProvider } from '../ports/terminal-provider';
import { attachSession } from './attach-session';

const existing: SandboxInfo = { name: 'claude-app', agent: 'claude', status: 'stopped', workspaces: ['/work/app'] };

function setup(sandboxes: SandboxInfo[]) {
  const prepared: Parameters<SandboxProvider['prepare']>[0][] = [];
  const opened: TerminalOptions[] = [];
  const sandbox: SandboxProvider = {
    listAgents: () => [],
    listKits: () => [],
    checkInstall: async () => ({ version: '0.49.2' }),
    checkSignIn: async () => 'signed-in' as const,
    isCloned: async () => false,
    fileExists: async () => false,
    signInCommand: () => ({ command: 'sbx', args: ['login'] }),
    list: async () => sandboxes,
    copyIn: async () => {},
    stop: async () => {},
    remove: async () => {},
    sessionCommand: () => ({ command: 'sbx', args: [] }),
    prepare: async (request) => void prepared.push(request),
    streamCommand: ({ name, argv }) => ({ command: 'sbx', args: ['exec', '-i', name, ...argv] }),
    policyLog: async () => ({ allowed: [], blocked: [] }),
    allowHost: async () => {},
    attachCommand: ({ name }) => ({ command: 'sbx', args: ['run', '--name', name] }),
  };
  const terminal: TerminalProvider = {
    open: async (options) => (opened.push(options), 'terminal-1'),
    write: () => {},
    resize: () => {},
    close: () => {},
    onData: () => () => {},
    onLine: () => () => {},
    onExit: () => () => {},
    list: async () => [],
    attach: async () => ({ kind: 'screen', cols: 80, rows: 24, data: '' }),
  };
  const protocol: AgentProtocol = {
    agent: 'claude',
    open: ({ resumeId }) => ({
      args: () => ['claude', ...(resumeId ? ['--resume', resumeId] : [])],
      initialLines: () => [],
      decode: () => [],
      encode: () => [],
      conversationId: () => undefined,
    }),
  };
  return { deps: { sandbox, terminal, protocols: [protocol] }, opened, prepared };
}

describe('attachSession', () => {
  it('opens sbx run --name in the sandbox workspace', async () => {
    const { deps, opened } = setup([existing]);

    const result = await attachSession(deps, { name: 'claude-app', cols: 80, rows: 24, view: 'terminal' });

    expect(result).toEqual({ id: 'terminal-1', sandbox: existing });
    expect(opened).toEqual([{ command: 'sbx', args: ['run', '--name', 'claude-app'], cwd: '/work/app', cols: 80, rows: 24, meta: { sandboxName: 'claude-app', projectPath: '/work/app', agent: 'claude', view: 'terminal' } }]);
  });

  it('rejects an unknown sandbox without opening a terminal', async () => {
    const { deps, opened } = setup([existing]);

    await expect(attachSession(deps, { name: 'nope', cols: 80, rows: 24, view: 'terminal' })).rejects.toThrow('not found');
    expect(opened).toEqual([]);
  });

  it('accepts names outside sandy naming rules, such as underscores', async () => {
    const { deps } = setup([{ ...existing, name: 'my_sandbox' }]);

    await expect(attachSession(deps, { name: 'my_sandbox', cols: 80, rows: 24, view: 'terminal' })).resolves.toMatchObject({ id: 'terminal-1' });
  });

  it('rejects an invalid name and a sandbox without workspace', async () => {
    const { deps } = setup([{ ...existing, workspaces: [] }]);

    await expect(attachSession(deps, { name: '--help', cols: 80, rows: 24, view: 'terminal' })).rejects.toThrow('Invalid');
    await expect(attachSession(deps, { name: 'claude-app', cols: 80, rows: 24, view: 'terminal' })).rejects.toThrow('workspace');
  });

  it('resumes the conversation sandy knows for the sandbox in the formatted view', async () => {
    const { deps, opened } = setup([existing]);

    await attachSession(deps, { name: 'claude-app', cols: 80, rows: 24, view: 'formatted', resumeId: 'conv-1' });

    expect(opened[0]).toMatchObject({ kind: 'pipe', args: ['exec', '-i', 'claude-app', 'claude', '--resume', 'conv-1'], meta: { view: 'formatted', resumeId: 'conv-1' } });
  });

  it('never asks for a clone nor for kits, even for a cloned sandbox', async () => {
    const { deps, prepared } = setup([{ ...existing, cloned: true }]);

    await attachSession(deps, { name: 'claude-app', cols: 80, rows: 24, view: 'formatted' });

    expect(prepared).toEqual([{ agent: 'claude', projectPath: '/work/app', name: 'claude-app', clone: false, kits: [] }]);
  });

  it('starts a new conversation when sandy knows none', async () => {
    const { deps, opened } = setup([existing]);

    const result = await attachSession(deps, { name: 'claude-app', cols: 80, rows: 24, view: 'formatted' });

    expect(result.feed).toBeDefined();
    expect(opened[0]).toMatchObject({ kind: 'pipe', args: ['exec', '-i', 'claude-app', 'claude'] });
  });
});
