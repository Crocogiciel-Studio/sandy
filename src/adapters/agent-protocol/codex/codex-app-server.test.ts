import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FeedEvent } from '../../../core/domain/feed';
import type { TranscriptEntry } from '../../../core/ports/terminal-provider';
import { codexAppServer, hunks, MAX_RESULT_CHARS } from './codex-app-server';

// Requests raised by the events and not resolved by them.
const unresolved = (events: readonly FeedEvent[]): string[] => {
  const resolved = new Set(events.flatMap((event) => (event.type === 'request-resolved' ? [event.requestId] : [])));
  return events.flatMap((event) => ((event.type === 'permission-request' || event.type === 'question') && !resolved.has(event.requestId) ? [event.requestId] : []));
};

// Contract test. The fixture is DERIVED, not captured: the handshake, thread/start, turn/start and turn/started lines
// follow a real exchange with `codex app-server` 0.180.0 on a pipe; the text, command, patch and approvals are rebuilt
// from the protocol types of openai/codex 52baeae (no OpenAI account). See aidd_docs/backlog/spikes/codex-structured-protocol.md.
// Replace it with a capture once a signed-in Codex sandbox is available. Same format as a pipe session history.
const fixture: TranscriptEntry[] = readFileSync(join(import.meta.dirname, '__fixtures__/app-server.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as TranscriptEntry);

const THREAD_ID = '01a2a266-6059-7951-b115-f686b46906b0';
const protocol = codexAppServer('0.1.0');
const replay = (entries: readonly TranscriptEntry[], codec = protocol.open({ cwd: '/workspace/demo' })) => ({
  codec,
  events: entries.flatMap(({ stream, line }) => codec.decode(stream, line)),
});
const upTo = (match: string) => fixture.slice(0, fixture.findIndex(({ line }) => line.includes(match)) + 1);
const lines = (encoded: string[]) => encoded.map((line) => JSON.parse(line) as unknown);

describe('codexAppServer', () => {
  it('launches the app server, and resumes through the protocol, not the argv', () => {
    expect(protocol.agent).toBe('codex');
    expect(protocol.open({ cwd: '/p' }).args()).toEqual(['codex', 'app-server']);
    expect(protocol.open({ cwd: '/p', resumeId: THREAD_ID }).args()).toEqual(['codex', 'app-server']);
  });

  it('starts with the handshake and a new thread, as the fixture does', () => {
    const sent = fixture.filter(({ stream }) => stream === 'in').slice(0, 3).map(({ line }) => JSON.parse(line) as unknown);
    expect(lines(protocol.open({ cwd: '/workspace/demo' }).initialLines()).slice(0, 3)).toEqual(sent);
  });

  it('resumes a thread by id, known before Codex says it', () => {
    const codec = protocol.open({ cwd: '/p', resumeId: THREAD_ID });
    expect(lines(codec.initialLines())[2]).toEqual({ id: 's-1', method: 'thread/resume', params: { threadId: THREAD_ID, excludeTurns: true } });
    expect(codec.conversationId()).toBe(THREAD_ID);
    expect(lines(codec.encode({ type: 'message', text: 'go on' }))).toEqual([
      { id: 's-3', method: 'turn/start', params: { threadId: THREAD_ID, input: [{ type: 'text', text: 'go on', text_elements: [] }] } },
    ]);
  });

  // Shapes captured from codex-cli 0.180.0.
  it('lists the enabled skills, and stays silent on a Codex without them', () => {
    const open = () => {
      const codec = protocol.open({ cwd: '/p' });
      const sent = codec.initialLines();
      sent.forEach((line) => codec.decode('in', line));
      expect(JSON.parse(sent.at(-1)!)).toEqual({ id: 's-2', method: 'skills/list', params: { cwds: ['/p'] } });
      return codec;
    };
    const skills = [
      { name: 'demo', description: 'Says hello.', path: '/s/SKILL.md', scope: 'user', enabled: true, pluginId: null },
      { name: 'off', description: '', path: '/o/SKILL.md', scope: 'user', enabled: false, pluginId: null },
    ];
    expect(open().decode('out', JSON.stringify({ id: 's-2', result: { data: [{ cwd: '/p', skills, errors: [] }] } }))).toEqual([
      { type: 'commands-changed', commands: [{ name: '$demo', description: 'Says hello.' }] },
    ]);
    expect(open().decode('out', JSON.stringify({ id: 's-2', error: { code: -32601, message: 'unknown method' } }))).toEqual([]);
  });

  describe('replaying the fixture', () => {
    const { codec, events } = replay(fixture);

    it('reads the thread id as the conversation id', () => {
      expect(codec.conversationId()).toBe(THREAD_ID);
    });

    it('decodes the whole conversation in order', () => {
      expect(events.map((event) => event.type)).toEqual([
        'user-message',
        'permission-request',
        'request-resolved',
        'tool-call',
        'tool-result',
        'agent-text',
        'turn-ended',
        'user-message',
        'file-edit',
        'file-edit',
        'permission-request',
        'request-resolved',
        'tool-result',
        'agent-text',
        'turn-ended',
      ]);
    });

    it('shows only stderr errors and lines that are not logs, without colors', () => {
      const codec = protocol.open({ cwd: '/p' });
      const warn = fixture.find(({ stream }) => stream === 'err')!.line;
      expect(codec.decode('err', warn)).toEqual([]);
      expect(codec.decode('err', '\u001b[2m2026-12-23T10:00:00.000Z\u001b[0m \u001b[31mERROR\u001b[0m codex_core: stream failed')).toEqual([
        { type: 'notice', text: '2026-12-23T10:00:00.000Z ERROR codex_core: stream failed' },
      ]);
      expect(codec.decode('err', "thread 'main' panicked")).toEqual([{ type: 'notice', text: "thread 'main' panicked" }]);
    });

    it('shows a command with its output', () => {
      expect(events).toContainEqual({ type: 'tool-call', id: 'call_1', name: 'Command', summary: 'pnpm test', command: 'pnpm test' });
      expect(events).toContainEqual({ type: 'tool-result', callId: 'call_1', isError: false, text: '12 passed\n', truncated: false });
    });

    it('turns a patch into one file edit per file', () => {
      expect(events.filter((event) => event.type === 'file-edit')).toEqual([
        { type: 'file-edit', id: 'call_2', tool: 'Edit', path: '/workspace/demo/notes.txt', edits: [{ oldText: 'alpha\nkeep', newText: 'beta\nkeep' }] },
        { type: 'file-edit', id: 'call_2', tool: 'Edit', path: '/workspace/demo/todo.txt', edits: [{ oldText: '', newText: 'ship it\n' }] },
      ]);
      expect(events).toContainEqual({ type: 'tool-result', callId: 'call_2', isError: true, text: 'Patch declined.', truncated: false });
    });

    it('turns approval requests into permission requests, resolved by what sandy answered', () => {
      expect(events).toContainEqual({ type: 'permission-request', requestId: '0', tool: 'Command', summary: 'pnpm test', reason: 'needs network' });
      expect(events).toContainEqual({
        type: 'permission-request',
        requestId: '1',
        tool: 'Edit',
        summary: '/workspace/demo/notes.txt, /workspace/demo/todo.txt',
        reason: 'writes outside the workspace',
      });
      const outcomes = events.flatMap((event) => (event.type === 'request-resolved' ? [[event.requestId, event.outcome]] : []));
      expect(outcomes).toEqual([
        ['0', 'allowed'],
        ['1', 'denied'],
      ]);
    });

    it('takes the final text, or the streamed deltas when it is empty', () => {
      expect(events.filter((event) => event.type === 'agent-text')).toEqual([
        { type: 'agent-text', text: 'All 12 tests pass.' },
        { type: 'agent-text', text: 'Understood, I left the files as they are.' },
      ]);
    });

    it('resolves every request and ends the turn', () => {
      expect(unresolved(events)).toEqual([]);
      expect(events.at(-1)?.type).toBe('turn-ended');
    });

    it('keeps a request open when its answer is not in the history yet', () => {
      expect(unresolved(replay(upTo('item/commandExecution/requestApproval')).events)).toEqual(['0']);
    });

    it('numbers its next request after the ones in the history', () => {
      expect(lines(codec.encode({ type: 'message', text: 'thanks' }))).toEqual([
        { id: 's-4', method: 'turn/start', params: { threadId: THREAD_ID, input: [{ type: 'text', text: 'thanks', text_elements: [] }] } },
      ]);
    });
  });

  describe('encode', () => {
    it('steers the running turn instead of starting one', () => {
      const { codec } = replay(upTo('"method":"turn/started"'));
      expect(lines(codec.encode({ type: 'message', text: 'also lint' }))).toEqual([
        {
          id: 's-3',
          method: 'turn/steer',
          params: { threadId: THREAD_ID, input: [{ type: 'text', text: 'also lint', text_elements: [] }], expectedTurnId: '01a2a266-60be-7323-b015-de2228b20a36' },
        },
      ]);
    });

    it('refuses a message before Codex has a thread', () => {
      expect(() => protocol.open({ cwd: '/p' }).encode({ type: 'message', text: 'hi' })).toThrow();
    });

    it('answers an approval with the same id, as the fixture does', () => {
      const { codec } = replay(upTo('item/commandExecution/requestApproval'));
      const expected = fixture.find(({ stream, line }) => stream === 'in' && line.includes('"decision":"accept"'))!.line;
      expect(codec.encode({ type: 'permission', requestId: '0', allow: true })).toEqual([expected]);
      const { codec: patch } = replay(upTo('item/fileChange/requestApproval'));
      expect(lines(patch.encode({ type: 'permission', requestId: '1', allow: false }))).toEqual([{ id: 1, result: { decision: 'decline' } }]);
    });

    it('refuses a reply to no open request, or of the wrong kind', () => {
      const { codec } = replay(upTo('item/commandExecution/requestApproval'));
      expect(() => codec.encode({ type: 'permission', requestId: '7', allow: true })).toThrow();
      expect(() => codec.encode({ type: 'answers', requestId: '0', answers: { a: 'b' } })).toThrow();
      codec.decode('in', codec.encode({ type: 'permission', requestId: '0', allow: true })[0]!);
      expect(() => codec.encode({ type: 'permission', requestId: '0', allow: true })).toThrow();
    });

    it('answers a question by question id', () => {
      const codec = protocol.open({ cwd: '/p' });
      const asked = {
        id: 5,
        method: 'item/tool/requestUserInput',
        params: { threadId: 't', turnId: 'u', isBlocking: true, questions: [{ id: 'color', header: 'Color', question: 'Red or blue?', options: [{ label: 'Red', description: 'Warm' }], isOther: false, isSecret: false }] },
      };
      expect(codec.decode('out', JSON.stringify(asked))).toEqual([
        { type: 'question', requestId: '5', questions: [{ question: 'Red or blue?', header: 'Color', options: [{ label: 'Red', description: 'Warm' }], multiSelect: false }] },
      ]);
      expect(() => codec.encode({ type: 'permission', requestId: '5', allow: true })).toThrow();
      const [answer] = codec.encode({ type: 'answers', requestId: '5', answers: { 'Red or blue?': 'Red' } });
      expect(JSON.parse(answer!)).toEqual({ id: 5, result: { answers: { color: { answers: ['Red'] } } } });
      expect(codec.decode('in', answer!)).toEqual([{ type: 'request-resolved', requestId: '5', outcome: 'answered' }]);
    });
  });

  it('cancels a request Codex settled itself', () => {
    const codec = protocol.open({ cwd: '/p' });
    codec.decode('out', '{"id":3,"method":"item/commandExecution/requestApproval","params":{"command":"ls"}}');
    expect(codec.decode('out', '{"method":"serverRequest/resolved","params":{"requestId":3}}')).toEqual([{ type: 'request-resolved', requestId: '3', outcome: 'cancelled' }]);
    expect(codec.decode('out', '{"method":"serverRequest/resolved","params":{"requestId":3}}')).toEqual([]);
  });

  it('reports a failed turn and a refused request', () => {
    const codec = protocol.open({ cwd: '/p' });
    codec.decode('in', '{"id":"s-0","method":"turn/start","params":{"threadId":"t","input":[]}}');
    expect(codec.decode('out', '{"id":"s-0","error":{"code":-32600,"message":"thread not found"}}')).toEqual([
      { type: 'notice', text: 'Codex refused turn/start: thread not found' },
      { type: 'turn-ended', isError: true },
    ]);
    expect(codec.decode('out', '{"method":"error","params":{"error":{"message":"reconnecting"},"willRetry":true}}')).toEqual([]);
    expect(codec.decode('out', '{"method":"error","params":{"error":{"message":"401 Unauthorized"},"willRetry":false}}')).toEqual([{ type: 'notice', text: '401 Unauthorized' }]);
    expect(codec.decode('out', '{"method":"turn/completed","params":{"turn":{"id":"u","status":"failed"}}}')).toEqual([{ type: 'turn-ended', isError: true }]);
  });

  it('says so when Codex asks for something sandy cannot answer', () => {
    expect(protocol.open({ cwd: '/p' }).decode('out', '{"id":9,"method":"mcpServer/elicitation/request","params":{}}')).toEqual([
      { type: 'notice', text: 'Codex asked for mcpServer/elicitation/request, which sandy does not support.' },
    ]);
  });

  it('ignores garbage, unknown messages and responses to nothing without throwing', () => {
    const codec = protocol.open({ cwd: '/p' });
    for (const line of ['', 'not json', '[1,2]', 'null', '{"method":"warning","params":{}}', '{"method":"item/started"}', '{"id":"s-9","result":{}}', '{"id":2,"result":{"decision":"accept"}}']) {
      expect(codec.decode('out', line)).toEqual([]);
      expect(codec.decode('in', line)).toEqual([]);
    }
  });

  it('truncates a huge command output and marks a failed command', () => {
    const output = 'x'.repeat(MAX_RESULT_CHARS + 10);
    const item = { type: 'commandExecution', id: 'c', command: 'make\nmore', status: 'failed', aggregatedOutput: output, exitCode: 2 };
    const events: FeedEvent[] = protocol.open({ cwd: '/p' }).decode('out', JSON.stringify({ method: 'item/completed', params: { item } }));
    expect(events[0]).toEqual({ type: 'tool-call', id: 'c', name: 'Command', summary: 'make', command: 'make\nmore' });
    expect(events[1]).toMatchObject({ type: 'tool-result', callId: 'c', isError: true, truncated: true });
    expect((events[1] as { text: string }).text).toHaveLength(MAX_RESULT_CHARS);
  });

  it('splits a unified diff into hunks', () => {
    expect(hunks('--- a/f\n+++ b/f\n@@ -1 +1 @@\n-a\n+b\n@@ -9,2 +9,2 @@\n c\n-d\n\\ No newline at end of file\n+e\n')).toEqual([
      { oldText: 'a', newText: 'b' },
      { oldText: 'c\nd', newText: 'c\ne' },
    ]);
  });
});
