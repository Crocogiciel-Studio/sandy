import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FeedEvent } from '../../../core/domain/feed';
import type { TranscriptEntry } from '../../../core/ports/terminal-provider';
import { claudeStream, MAX_RESULT_CHARS } from './claude-stream';

// Requests raised by the events and not resolved by them.
const unresolved = (events: readonly FeedEvent[]): string[] => {
  const resolved = new Set(events.flatMap((event) => (event.type === 'request-resolved' ? [event.requestId] : [])));
  return events.flatMap((event) => ((event.type === 'permission-request' || event.type === 'question') && !resolved.has(event.requestId) ? [event.requestId] : []));
};

// Contract test. The fixture is a real capture of Claude Code 2.1.357 (`claude -p --input-format stream-json
// --output-format stream-json --verbose --permission-prompt-tool stdio`, permission mode `manual`) driven by a script
// that allowed Write, Edit and the question and denied Bash. Two runs joined as two turns of one conversation;
// paths, the session id and thinking signatures rewritten, unread fields trimmed. Same format as a pipe session history.
const fixture: TranscriptEntry[] = readFileSync(join(import.meta.dirname, '__fixtures__/stream.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line) as TranscriptEntry);

const SESSION_ID = '00000000-0000-4000-8000-000000000001';
const replay = (entries: readonly TranscriptEntry[], codec = claudeStream.open({ cwd: '/workspace/demo' })) => ({
  codec,
  events: entries.flatMap(({ stream, line }) => codec.decode(stream, line)),
});
const requestIds = (events: FeedEvent[]) => events.flatMap((event) => (event.type === 'permission-request' || event.type === 'question' ? [event.requestId] : []));

describe('claudeStream', () => {
  it('launches Claude Code on stream-json with permission prompts on stdio', () => {
    expect(claudeStream.open({ cwd: '/p' }).args()).toEqual([
      'claude',
      '-p',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--verbose',
      '--permission-prompt-tool',
      'stdio',
    ]);
    expect(claudeStream.open({ cwd: '/p', resumeId: 'abc' }).args().slice(-2)).toEqual(['--resume', 'abc']);
    expect(claudeStream.open({ cwd: '/p' }).initialLines().map((line) => JSON.parse(line) as unknown)).toEqual([{ type: 'control_request', request_id: 'sandy-initialize', request: { subtype: 'initialize' } }]);
  });

  describe('replaying the fixture', () => {
    const { codec, events } = replay(fixture);
    const [write, edit, question, bash] = requestIds(events);

    it('reads the conversation id from system/init', () => {
      expect(codec.conversationId()).toBe(SESSION_ID);
    });

    it('decodes the whole conversation in order', () => {
      expect(events.map((event) => event.type)).toEqual([
        'user-message',
        'tool-call',
        'tool-result',
        'file-edit',
        'permission-request',
        'request-resolved',
        'tool-result',
        'file-edit',
        'permission-request',
        'request-resolved',
        'tool-result',
        'question',
        'request-resolved',
        'tool-result',
        'agent-text',
        'turn-ended',
        'user-message',
        'tool-call',
        'permission-request',
        'request-resolved',
        'tool-result',
        'agent-text',
        'turn-ended',
      ]);
    });

    it('summarizes a tool call and links its result', () => {
      const call = events.find((event) => event.type === 'tool-call');
      expect(call).toMatchObject({ name: 'Bash', summary: 'echo hi' });
      expect(events).toContainEqual({ type: 'tool-result', callId: (call as { id: string }).id, isError: false, text: 'hi', truncated: false });
    });

    // Shapes captured from Claude Code 2.1.358.
    it('lists the commands, first and when they change, and says when /clear emptied the conversation', () => {
      const codec = claudeStream.open({ cwd: '/' });
      const receive = (message: object) => codec.decode('out', JSON.stringify(message));
      const commands = [{ name: 'clear', description: 'Start over', argumentHint: '[name]', aliases: ['reset'], builtin: true }, { name: 'dev:plan', description: 'Plan', argumentHint: '' }];
      const expected = [{ type: 'commands-changed', commands: [{ name: '/clear', description: 'Start over', argumentHint: '[name]', aliases: ['reset'] }, { name: '/dev:plan', description: 'Plan' }] }];
      expect(receive({ type: 'control_response', response: { subtype: 'success', request_id: 'sandy-initialize', response: { commands } } })).toEqual(expected);
      expect(receive({ type: 'system', subtype: 'commands_changed', commands })).toEqual(expected);
      expect(receive({ type: 'conversation_reset', trigger: 'clear' })).toEqual([{ type: 'notice', text: expect.stringContaining('cleared') as string }]);
    });

    it('keeps the lines of a local command output, and leaves the model text alone', () => {
      const say = (model: string) => claudeStream.open({ cwd: '/' }).decode('out', JSON.stringify({ type: 'assistant', message: { model, content: [{ type: 'text', text: 'a\nb\n\nc' }] } }));
      expect(say('<synthetic>')).toEqual([{ type: 'agent-text', text: 'a  \nb\n\nc' }]);
      expect(say('claude-opus-5-6')).toEqual([{ type: 'agent-text', text: 'a\nb\n\nc' }]);
    });

    it('keeps the whole command of a call its summary cuts', () => {
      const command = 'cat <<EOF\nhello\nEOF';
      const line = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { command } }] } });
      expect(claudeStream.open({ cwd: '/' }).decode('out', line)).toEqual([{ type: 'tool-call', id: 't', name: 'Bash', summary: 'cat <<EOF', command }]);
    });

    it('turns Write and Edit into file edits', () => {
      const edits = events.filter((event) => event.type === 'file-edit');
      expect(edits).toEqual([
        { type: 'file-edit', id: expect.any(String), tool: 'Write', path: '/workspace/demo/notes.txt', edits: [{ oldText: '', newText: 'alpha\n' }] },
        { type: 'file-edit', id: expect.any(String), tool: 'Edit', path: '/workspace/demo/notes.txt', edits: [{ oldText: 'alpha', newText: 'beta' }] },
      ]);
    });

    it('turns can_use_tool into permission requests, and AskUserQuestion into a question', () => {
      expect(events).toContainEqual({ type: 'permission-request', requestId: write, tool: 'Write', summary: '/workspace/demo/notes.txt' });
      expect(events).toContainEqual({ type: 'permission-request', requestId: bash, tool: 'Bash', summary: 'touch probe.txt' });
      expect(events).toContainEqual({
        type: 'question',
        requestId: question,
        questions: [
          {
            question: 'Do you prefer red or blue?',
            header: 'Color',
            options: [
              { label: 'Red', description: 'You prefer red.' },
              { label: 'Blue', description: 'You prefer blue.' },
            ],
            multiSelect: false,
          },
        ],
      });
    });

    it('resolves each request from the answer sandy wrote (in lines)', () => {
      const outcomes = events.flatMap((event) => (event.type === 'request-resolved' ? [[event.requestId, event.outcome]] : []));
      expect(outcomes).toEqual([
        [write, 'allowed'],
        [edit, 'allowed'],
        [question, 'answered'],
        [bash, 'denied'],
      ]);
    });

    it('marks a denied tool result as an error', () => {
      expect(events.at(-3)).toEqual({ type: 'tool-result', callId: expect.any(String), isError: true, text: 'The user denied this action.', truncated: false });
    });

    it('resolves every request and ends the turn', () => {
      expect(unresolved(events)).toEqual([]);
      expect(events.at(-1)?.type).toBe('turn-ended');
    });

    it('keeps a request open when its answer is not in the history yet', () => {
      const askedAt = fixture.findIndex(({ line }) => line.includes('"tool_name":"AskUserQuestion"'));
      expect(unresolved(replay(fixture.slice(0, askedAt + 1)).events)).toEqual([question]);
    });
  });

  // Real capture of Claude Code 2.1.358: a background command and a background subagent that outlive the turn.
  describe('background work', () => {
    const lines = readFileSync(join(import.meta.dirname, '__fixtures__/background.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as TranscriptEntry);
    const { events } = replay(lines);

    it('follows the running tasks', () => {
      const running = events.flatMap((event) => (event.type === 'tasks-changed' ? [event.tasks.map((task) => `${task.kind}: ${task.title}`)] : []));
      const command = 'command: Sleep 12 seconds then echo done';
      expect(running).toEqual([[command], [command, 'agent: Run echo hi'], [command], []]);
      expect(events).toContainEqual({ type: 'task-progress', id: expect.any(String), text: 'Running Print hi via echo' });
    });

    it('reports how each one ended', () => {
      expect(events.filter((event) => event.type === 'task-ended')).toEqual([
        { type: 'task-ended', kind: 'agent', title: 'Run echo hi', outcome: 'completed', durationMs: 2991 },
        { type: 'task-ended', kind: 'command', title: 'Sleep 12 seconds then echo done', outcome: 'completed', durationMs: 12006 },
      ]);
    });

    it('keeps the words and commands of a subagent out of the conversation', () => {
      expect(events.flatMap((event) => (event.type === 'agent-text' ? [event.text] : []))).toEqual(['launched', 'ok', 'ok']);
      expect(events.filter((event) => event.type === 'tool-call')).toHaveLength(2);
    });

    it('keeps the files a subagent changed', () => {
      const line = { type: 'assistant', parent_tool_use_id: 'a', message: { content: [{ type: 'tool_use', id: 't', name: 'Write', input: { file_path: '/p/a', content: 'x' } }] } };
      expect(claudeStream.open({ cwd: '/p' }).decode('out', JSON.stringify(line))).toEqual([
        { type: 'file-edit', id: 't', tool: 'Write', path: '/p/a', edits: [{ oldText: '', newText: 'x' }], subagent: true },
      ]);
    });

    it('ignores the end of a foreground task and housekeeping tasks', () => {
      const codec = claudeStream.open({ cwd: '/p' });
      expect(codec.decode('out', '{"type":"system","subtype":"background_tasks_changed","tasks":[{"task_id":"h","task_type":"local_bash","description":"watch","ambient":true}]}')).toEqual([{ type: 'tasks-changed', tasks: [] }]);
      expect(codec.decode('out', '{"type":"system","subtype":"task_notification","task_id":"f","status":"completed","summary":""}')).toEqual([]);
    });
  });

  describe('encode', () => {
    const pendingCodec = () => {
      const askedAt = fixture.findIndex(({ line }) => line.includes('"tool_name":"AskUserQuestion"'));
      return replay(fixture.slice(0, askedAt + 1)).codec;
    };
    const writeCodec = () => {
      const askedAt = fixture.findIndex(({ line }) => line.includes('"tool_name":"Write"') && line.includes('control_request'));
      const { codec, events } = replay(fixture.slice(0, askedAt + 1));
      return { codec, requestId: requestIds(events)[0]! };
    };

    it('sends a user message', () => {
      expect(claudeStream.open({ cwd: '/p' }).encode({ type: 'message', text: 'hello\nworld' })).toEqual([
        '{"type":"user","message":{"role":"user","content":"hello\\nworld"},"parent_tool_use_id":null}',
      ]);
    });

    it('allows with the requested input, as the SDK does', () => {
      const { codec, requestId } = writeCodec();
      const [line] = codec.encode({ type: 'permission', requestId, allow: true });
      expect(JSON.parse(line!)).toEqual({
        type: 'control_response',
        response: { subtype: 'success', request_id: requestId, response: { behavior: 'allow', updatedInput: { file_path: '/workspace/demo/notes.txt', content: 'alpha\n' } } },
      });
    });

    it('denies with a message', () => {
      const { codec, requestId } = writeCodec();
      const [line] = codec.encode({ type: 'permission', requestId, allow: false });
      expect(JSON.parse(line!).response).toEqual({ subtype: 'success', request_id: requestId, response: { behavior: 'deny', message: 'The user denied this action.' } });
    });

    it('answers a question through updatedInput.answers, keeping the questions', () => {
      const codec = pendingCodec();
      const answeredAt = fixture.findIndex(({ line }) => line.includes('"answers"'));
      const expected = JSON.parse(fixture[answeredAt]!.line);
      const requestId = expected.response.request_id as string;
      expect(codec.encode({ type: 'answers', requestId, answers: { 'Do you prefer red or blue?': 'Red' } }).map((line) => JSON.parse(line))).toEqual([expected]);
    });

    it('refuses a reply to no open request, or of the wrong kind', () => {
      const { codec, requestId } = writeCodec();
      expect(() => codec.encode({ type: 'permission', requestId: 'unknown', allow: true })).toThrow();
      expect(() => codec.encode({ type: 'answers', requestId, answers: {} })).toThrow();
      // Answered: the request is no longer open.
      codec.decode('in', codec.encode({ type: 'permission', requestId, allow: true })[0]!);
      expect(() => codec.encode({ type: 'permission', requestId, allow: true })).toThrow();
    });
  });

  it('marks a cancelled request as such', () => {
    const codec = claudeStream.open({ cwd: '/p' });
    codec.decode('out', '{"type":"control_request","request_id":"r1","request":{"subtype":"can_use_tool","tool_name":"Bash","input":{"command":"ls"}}}');
    expect(codec.decode('out', '{"type":"control_cancel_request","request_id":"r1"}')).toEqual([{ type: 'request-resolved', requestId: 'r1', outcome: 'cancelled' }]);
    expect(codec.decode('out', '{"type":"control_cancel_request","request_id":"r1"}')).toEqual([]);
  });

  it('ignores garbage and unknown message types without throwing', () => {
    const codec = claudeStream.open({ cwd: '/p' });
    for (const line of ['', 'not json', '[1,2]', 'null', '{"type":"keep_alive"}', '{"type":"stream_event","event":{}}', '{"type":"assistant"}', '{"type":"assistant","message":{"content":"x"}}', '{"type":"control_request","request":{"subtype":"can_use_tool"}}']) {
      expect(codec.decode('out', line)).toEqual([]);
      expect(codec.decode('in', line)).toEqual([]);
    }
  });

  it('shows stderr as notices', () => {
    expect(claudeStream.open({ cwd: '/p' }).decode('err', 'Error: not logged in')).toEqual([{ type: 'notice', text: 'Error: not logged in' }]);
  });

  it('truncates a huge tool output for display', () => {
    const content = 'x'.repeat(MAX_RESULT_CHARS + 10);
    const [event] = claudeStream.open({ cwd: '/p' }).decode('out', JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: [{ type: 'text', text: content }] }] } }));
    expect(event).toMatchObject({ type: 'tool-result', truncated: true });
    expect((event as { text: string }).text).toHaveLength(MAX_RESULT_CHARS);
  });

  it('reads MultiEdit as several edits and strips escapes from a permission reason', () => {
    const codec = claudeStream.open({ cwd: '/p' });
    const multi = { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'MultiEdit', input: { file_path: '/p/a', edits: [{ old_string: 'a', new_string: 'b' }, { old_string: 'c', new_string: 'd' }] } }] } };
    expect(codec.decode('out', JSON.stringify(multi))).toEqual([{ type: 'file-edit', id: 't', tool: 'MultiEdit', path: '/p/a', edits: [{ oldText: 'a', newText: 'b' }, { oldText: 'c', newText: 'd' }] }]);
    const asked = { type: 'control_request', request_id: 'r', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'rm -rf dist' }, decision_reason: '\u001b[1mdeletes files\u001b[0m' } };
    expect(codec.decode('out', JSON.stringify(asked))).toEqual([{ type: 'permission-request', requestId: 'r', tool: 'Bash', summary: 'rm -rf dist', reason: 'deletes files' }]);
  });
});
