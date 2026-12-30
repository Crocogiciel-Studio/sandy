import { execFile } from 'node:child_process';
import { delimiter } from 'node:path';
import { createInterface } from 'node:readline';
import { stripVTControlCharacters } from 'node:util';
import type { PolicyLog } from '../../../core/domain/blocked-domain';
import type { PrepareProgress, SandboxInfo, SandboxProvider, SessionCommand, SignInState } from '../../../core/ports/sandbox-provider';
import { searchDirs } from '../../../pty-host/search-dirs';
import { agentArgs } from './agent-hooks';
import { hasCloneRemote } from './clone-remote';
import { parseSignIn } from './sbx-diagnose';
import { parseSandboxList } from './sbx-list';
import { parsePolicyLog } from './sbx-policy-log';
import { parseSbxVersionOutput } from './sbx-version';

// Built-in agents listed by `sbx run --help` (latest observed); sbx exposes no JSON list.
const AGENTS = ['claude', 'codex', 'copilot', 'cursor', 'devin', 'docker-agent', 'droid', 'gemini', 'kiro', 'opencode', 'shell'] as const;
const SBX_TIMEOUT_MS = 60_000;
// Creating a sandbox pulls its image and builds its kits.
const PREPARE_TIMEOUT_MS = 10 * 60_000;

// A kit build can print more than execFile's default 1 MB, which would kill sbx.
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

// Resolves with stdout.
export type RunSbx = (args: string[], options?: { timeoutMs?: number } & PrepareProgress) => Promise<string>;

// Actions without --json (`cp`) succeed or fail by exit code.
const runSbx: RunSbx = (args, { timeoutMs = SBX_TIMEOUT_MS, onOutput, signal } = {}) =>
  new Promise((resolve, reject) => {
    // Windows spells the key `Path`: overwrite it rather than adding a second one.
    const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
    const env = { ...process.env, [pathKey]: searchDirs().join(delimiter) };
    const child = execFile('sbx', args, { env, timeout: timeoutMs, maxBuffer: MAX_OUTPUT_BYTES, signal }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      const last = stderr.trim().split('\n').pop();
      const timedOut = error.killed && !signal?.aborted;
      const reason = timedOut ? `no result after ${timeoutMs / 1000} s${last ? ` (last output: ${last})` : ''}` : last || error.message;
      // The code survives so a missing binary (ENOENT) can be told apart from a failing one.
      // `stdout` too, in case `diagnose` exits non-zero when a check fails (not observed yet) but still prints its report.
      reject(Object.assign(new Error(`sbx ${args[0]} failed: ${reason}`), { code: (error as NodeJS.ErrnoException).code, stdout }));
    });
    // Nobody can answer a question sbx asks here: with stdin closed it fails instead of waiting for the timeout.
    child.stdin?.on('error', () => undefined).end();
    if (!onOutput) return;
    for (const input of [child.stdout, child.stderr]) {
      if (!input) continue;
      createInterface({ input }).on('line', (raw) => {
        const line = stripVTControlCharacters(raw).trimEnd();
        if (line) onOutput(line);
      });
    }
  });

// sbx reads --clone when it creates the sandbox and ignores it on an existing one.
const cloneArgs = (clone = false): string[] => (clone ? ['--clone'] : []);

export class SbxSandboxProvider implements SandboxProvider {
  constructor(
    private readonly run: RunSbx = runSbx,
    // Kits applied when a Claude sandbox is created, all in the v3 format: sbx does not combine it with v1 or v2.
    // Only for creation: on an existing sandbox, sbx resolves them again without the agent and refuses some.
    private readonly claudeKits: readonly string[] = [],
    // Receives what sbx printed when sandy concluded "signed out", to find out why it did.
    private readonly traceSignedOut: (report: string) => void = () => undefined,
  ) {}

  listAgents(): readonly string[] {
    return AGENTS;
  }

  async checkInstall(): Promise<{ version: string } | undefined> {
    let output: string;
    try {
      output = await this.run(['version', '--json']);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw error;
    }
    const version = parseSbxVersionOutput(output);
    return version ? { version } : undefined;
  }

  private kitArgs(agent: string): string[] {
    return agent === 'claude' ? this.claudeKits.flatMap((kit) => ['--kit', kit]) : [];
  }

  sessionCommand({ agent, projectPath, name, clone }: { agent: string; projectPath: string; name: string; clone?: boolean }): SessionCommand {
    // Kits go before agentArgs: its leading `--` hands everything after it to the agent.
    return { command: 'sbx', args: ['run', agent, projectPath, '--name', name, ...cloneArgs(clone), ...this.kitArgs(agent), ...agentArgs(agent)] };
  }

  // -d creates or restarts the sandbox and returns without an agent session.
  async prepare(
    { agent, projectPath, name, clone, kits }: { agent: string; projectPath: string; name: string; clone?: boolean; kits?: readonly string[] },
    progress: PrepareProgress = {},
  ): Promise<void> {
    const kitArgs = kits?.length === 0 ? [] : this.kitArgs(agent);
    await this.run(['run', '-d', agent, projectPath, '--name', name, ...cloneArgs(clone), ...kitArgs], { timeoutMs: PREPARE_TIMEOUT_MS, ...progress });
  }

  // -i keeps stdin open without a TTY. sbx parses no flag after the sandbox name (v0.49.2 and v0.57.0), so argv needs no `--`.
  streamCommand({ name, projectPath, argv }: { name: string; projectPath: string; argv: readonly string[] }): SessionCommand {
    return { command: 'sbx', args: ['exec', '-i', '-w', projectPath, name, ...argv] };
  }

  async checkSignIn(): Promise<SignInState> {
    const trace: string[] = [];
    const run: RunSbx = async (args) => {
      const command = `sbx ${args.join(' ')}`;
      try {
        const output = await this.run(args);
        trace.push(`$ ${command}\n${output}`);
        return output;
      } catch (error) {
        const { stdout } = error as { stdout?: unknown };
        trace.push(`$ ${command}\nFAILED: ${(error as Error).message}\n${typeof stdout === 'string' ? stdout : ''}`);
        throw error;
      }
    };
    const reported = await this.diagnoseSignIn(run);
    const state = reported === 'unknown' ? await this.probeSignIn(run) : reported;
    if (state === 'signed-out') this.traceSignedOut(trace.join('\n'));
    return state;
  }

  private async diagnoseSignIn(run: RunSbx): Promise<SignInState> {
    try {
      return parseSignIn(await run(['diagnose', '--json']));
    } catch (error) {
      const { stdout } = error as { stdout?: unknown };
      return typeof stdout === 'string' ? parseSignIn(stdout) : 'unknown';
    }
  }

  // Signed out, the daemon is down and diagnose skips its Authentication check (observed on v0.49.2):
  // `ls` then decides, since it fails with "try: sbx login" only when signed out.
  private async probeSignIn(run: RunSbx): Promise<SignInState> {
    try {
      await run(['ls', '--json']);
      return 'signed-in';
    } catch (error) {
      return error instanceof Error && error.message.includes('sbx login') ? 'signed-out' : 'unknown';
    }
  }

  signInCommand(): SessionCommand {
    return { command: 'sbx', args: ['login'] };
  }

  async list(): Promise<SandboxInfo[]> {
    const sandboxes = parseSandboxList(await this.run(['ls', '--json']));
    return Promise.all(
      sandboxes.map(async (sandbox) => {
        const projectPath = sandbox.workspaces[0];
        return projectPath && (await this.isCloned({ name: sandbox.name, projectPath })) ? { ...sandbox, cloned: true } : sandbox;
      }),
    );
  }

  isCloned({ name, projectPath }: { name: string; projectPath: string }): Promise<boolean> {
    return hasCloneRemote(name, projectPath);
  }

  fileExists({ sandboxName, path }: { sandboxName: string; path: string }): Promise<boolean> {
    return this.run(['exec', sandboxName, 'test', '-e', path]).then(
      () => true,
      () => false,
    );
  }

  // Names reach sbx only after use-case validation against `sbx ls`. rm -f skips sbx's own prompt: sandy asks first.
  async stop(name: string): Promise<void> {
    await this.run(['stop', name]);
  }

  async remove(name: string): Promise<void> {
    await this.run(['rm', '-f', name]);
  }

  // --limit applies to each list; generous so a chatty host does not push a recent block out.
  async policyLog(name: string): Promise<PolicyLog> {
    return parsePolicyLog(await this.run(['policy', 'log', name, '--json', '--limit', '500']));
  }

  // Always --sandbox: without it sbx adds a global rule. Names and hosts are validated by the use case.
  async allowHost({ name, host }: { name: string; host: string }): Promise<void> {
    await this.run(['policy', 'allow', 'network', '--sandbox', name, host]);
  }

  attachCommand({ name, agent }: { name: string; agent: string }): SessionCommand {
    return { command: 'sbx', args: ['run', '--name', name, ...agentArgs(agent)] };
  }

  async copyIn({ sandboxName, hostPath, sandboxPath }: { sandboxName: string; hostPath: string; sandboxPath: string }): Promise<void> {
    await this.run(['cp', hostPath, `${sandboxName}:${sandboxPath}`]);
  }
}
