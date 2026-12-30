import type { AgentCommand, BackgroundTask, FeedEvent, Question, Reply, TextEdit } from '../../../core/domain/feed';
import type { AgentCodec, AgentProtocol } from '../../../core/ports/agent-protocol';
import type { LineStream } from '../../../core/ports/terminal-provider';

// Claude Code's stream-json protocol (`claude -p --input-format stream-json --output-format stream-json`).
// Its shapes come from @anthropic-ai/claude-agent-sdk 0.3.357 (`sdk.d.ts`) and a capture of Claude Code 2.1.357.
// Only what the feed shows is read; every other message type is ignored.

// Without `--permission-prompt-tool stdio`, -p denies whatever would prompt and AskUserQuestion is not offered
// (observed on 2.1.357): the SDK passes it whenever the host answers permissions.
const BASE_ARGS = ['claude', '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--permission-prompt-tool', 'stdio'];

// Tool outputs can be megabytes (a build log): the feed shows their start.
export const MAX_RESULT_CHARS = 20_000;
const MAX_SUMMARY_CHARS = 200;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
// `decision_reason` may carry ANSI escapes (sdk.d.ts).
const stripAnsi = (text: string): string => text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '');
const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function parse(line: string): Json | undefined {
  try {
    const value: unknown = JSON.parse(line);
    return isObject(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

// A string, or text blocks (tool results and user messages accept both).
const textOf = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : list(content)
        .filter(isObject)
        .map((block) => (block['type'] === 'text' ? str(block['text']) : ''))
        .filter(Boolean)
        .join('\n');

// The one line that says what a tool call does.
function summarize(input: Json): string {
  for (const key of ['command', 'file_path', 'notebook_path', 'pattern', 'url', 'query', 'description', 'prompt']) {
    const value = input[key];
    if (typeof value === 'string' && value) return clip(value.split('\n')[0]!, MAX_SUMMARY_CHARS);
  }
  return clip(JSON.stringify(input), MAX_SUMMARY_CHARS);
}

function fileEdits(name: string, input: Json): TextEdit[] | undefined {
  if (name === 'Write') return [{ oldText: '', newText: str(input['content']) }];
  if (name === 'Edit') return [{ oldText: str(input['old_string']), newText: str(input['new_string']) }];
  if (name === 'MultiEdit') return list(input['edits']).filter(isObject).map((edit) => ({ oldText: str(edit['old_string']), newText: str(edit['new_string']) }));
  return undefined;
}

const questionsOf = (input: Json): Question[] =>
  list(input['questions'])
    .filter(isObject)
    .map((question) => ({
      question: str(question['question']),
      header: str(question['header']),
      options: list(question['options'])
        .filter(isObject)
        .map((option) => ({ label: str(option['label']), description: str(option['description']) })),
      multiSelect: question['multiSelect'] === true,
    }));

const TASK_KINDS: Record<string, BackgroundTask['kind']> = { local_bash: 'command', local_agent: 'agent' };

// `background_tasks_changed` lists every live task. `ambient` ones are housekeeping, not activity.
// `start_time` is sent (2.1.358) but absent from sdk.d.ts.
const backgroundTasks = (value: unknown): BackgroundTask[] =>
  list(value)
    .filter(isObject)
    .filter((task) => str(task['task_id']) && task['ambient'] !== true)
    .map((task) => ({
      id: str(task['task_id']),
      kind: TASK_KINDS[str(task['task_type'])] ?? 'other',
      title: clip(str(task['description']).split('\n')[0]!, MAX_SUMMARY_CHARS),
      ...(typeof task['start_time'] === 'number' ? { startedAt: task['start_time'] } : {}),
    }));

// Its response lists the commands before the first message; `commands_changed` then keeps the list current.
const INITIALIZE_ID = 'sandy-initialize';

const commandsOf = (value: unknown): AgentCommand[] =>
  list(value)
    .filter(isObject)
    .filter((command) => str(command['name']))
    .map((command) => {
      const argumentHint = str(command['argumentHint']);
      const aliases = list(command['aliases']).map(str).filter(Boolean);
      return {
        name: `/${str(command['name'])}`,
        description: clip(str(command['description']).split('\n')[0]!, MAX_SUMMARY_CHARS),
        ...(argumentHint ? { argumentHint } : {}),
        ...(aliases.length > 0 ? { aliases } : {}),
      };
    });

// The output of a command like /usage comes from the CLI, not the model: plain lines, which markdown would join.
const keepLines = (text: string): string => text.replace(/(\S)[ \t]*\n(?=[^\n])/g, '$1  \n');

// What a subagent did stays out of the conversation, except the files it changed.
const fromSubagent = (events: FeedEvent[]): FeedEvent[] =>
  events.flatMap((event) => (event.type === 'file-edit' || event.type === 'tool-result' ? [{ ...event, subagent: true as const }] : []));

interface Pending {
  tool: string;
  input: Json;
}

class ClaudeStreamCodec implements AgentCodec {
  // can_use_tool requests not answered yet: allowing one sends its input back.
  private readonly pending = new Map<string, Pending>();
  // Tasks seen in the background and not ended yet: foreground ones report their end too, and are left out.
  private readonly background = new Map<string, BackgroundTask>();
  private sessionId: string | undefined;

  constructor(private readonly resumeId: string | undefined) {}

  args(): string[] {
    return this.resumeId ? [...BASE_ARGS, '--resume', this.resumeId] : [...BASE_ARGS];
  }

  initialLines(): string[] {
    return [JSON.stringify({ type: 'control_request', request_id: INITIALIZE_ID, request: { subtype: 'initialize' } })];
  }

  conversationId(): string | undefined {
    return this.sessionId;
  }

  decode(stream: LineStream, line: string): FeedEvent[] {
    if (stream === 'err') return line.trim() ? [{ type: 'notice', text: line }] : [];
    const message = parse(line);
    if (!message) return [];
    return stream === 'in' ? this.decodeSent(message) : this.decodeReceived(message);
  }

  encode(reply: Reply): string[] {
    if (reply.type === 'message') {
      return [JSON.stringify({ type: 'user', message: { role: 'user', content: reply.text }, parent_tool_use_id: null })];
    }
    const request = this.pending.get(reply.requestId);
    const isQuestion = request?.tool === 'AskUserQuestion';
    if (!request || isQuestion !== (reply.type === 'answers')) throw new Error(`No open ${reply.type === 'answers' ? 'question' : 'permission request'} ${reply.requestId}`);
    const decision =
      reply.type === 'answers'
        ? { behavior: 'allow', updatedInput: { ...request.input, answers: reply.answers } }
        : reply.allow
          ? { behavior: 'allow', updatedInput: request.input }
          : { behavior: 'deny', message: reply.message ?? 'The user denied this action.' };
    return [JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: reply.requestId, response: decision } })];
  }

  // What sandy wrote: the user's messages and its answers to requests.
  private decodeSent(message: Json): FeedEvent[] {
    if (message['type'] === 'user' && isObject(message['message'])) {
      const text = textOf(message['message']['content']);
      return text ? [{ type: 'user-message', text }] : [];
    }
    if (message['type'] !== 'control_response' || !isObject(message['response'])) return [];
    const requestId = str(message['response']['request_id']);
    const request = this.pending.get(requestId);
    if (!request) return [];
    this.pending.delete(requestId);
    const decision = message['response']['response'];
    const allowed = isObject(decision) && decision['behavior'] === 'allow';
    const outcome = !allowed ? 'denied' : request.tool === 'AskUserQuestion' ? 'answered' : 'allowed';
    return [{ type: 'request-resolved', requestId, outcome }];
  }

  private decodeReceived(message: Json): FeedEvent[] {
    switch (message['type']) {
      case 'system':
        return this.systemMessage(message);
      case 'assistant':
      case 'user': {
        if (!isObject(message['message'])) return [];
        const blocks = list(message['message']['content']).filter(isObject);
        const local = message['message']['model'] === '<synthetic>';
        const events = message['type'] === 'user' ? blocks.flatMap(toolResult) : blocks.flatMap((block) => this.assistantBlock(local && block['type'] === 'text' ? { ...block, text: keepLines(str(block['text'])) } : block));
        return str(message['parent_tool_use_id']) ? fromSubagent(events) : events;
      }
      case 'result':
        return [{ type: 'turn-ended', isError: message['is_error'] === true }];
      case 'control_response': {
        const response = message['response'];
        if (!isObject(response) || response['request_id'] !== INITIALIZE_ID || !isObject(response['response'])) return [];
        return [{ type: 'commands-changed', commands: commandsOf(response['response']['commands']) }];
      }
      case 'conversation_reset':
        // `/clear` says nothing else.
        return [{ type: 'notice', text: 'Conversation cleared: the agent no longer sees what is above.' }];
      case 'control_request':
        return this.controlRequest(message);
      case 'control_cancel_request': {
        const requestId = str(message['request_id']);
        return this.pending.delete(requestId) ? [{ type: 'request-resolved', requestId, outcome: 'cancelled' }] : [];
      }
      default:
        return [];
    }
  }

  private systemMessage(message: Json): FeedEvent[] {
    const id = str(message['task_id']);
    switch (message['subtype']) {
      case 'init':
        if (typeof message['session_id'] === 'string') this.sessionId = message['session_id'];
        return [];
      case 'commands_changed':
        return [{ type: 'commands-changed', commands: commandsOf(message['commands']) }];
      case 'background_tasks_changed': {
        const tasks = backgroundTasks(message['tasks']);
        for (const task of tasks) this.background.set(task.id, task);
        return [{ type: 'tasks-changed', tasks }];
      }
      case 'task_progress': {
        const text = str(message['summary']) || str(message['description']);
        return this.background.has(id) && text ? [{ type: 'task-progress', id, text: clip(text.split('\n')[0]!, MAX_SUMMARY_CHARS) }] : [];
      }
      case 'task_notification': {
        const task = this.background.get(id);
        if (!task) return [];
        this.background.delete(id);
        const outcome = message['status'] === 'failed' || message['status'] === 'stopped' ? message['status'] : 'completed';
        const usage = message['usage'];
        const durationMs = message['duration_ms'] ?? (isObject(usage) ? usage['duration_ms'] : undefined);
        return [{ type: 'task-ended', kind: task.kind, title: task.title, outcome, ...(typeof durationMs === 'number' ? { durationMs } : {}) }];
      }
      default:
        return [];
    }
  }

  private assistantBlock(block: Json): FeedEvent[] {
    if (block['type'] === 'text') return str(block['text']) ? [{ type: 'agent-text', text: str(block['text']) }] : [];
    if (block['type'] !== 'tool_use') return [];
    const id = str(block['id']);
    const name = str(block['name']);
    const input = isObject(block['input']) ? block['input'] : {};
    // The question shows up as its can_use_tool request, with the options to answer it.
    if (name === 'AskUserQuestion') return [];
    const edits = fileEdits(name, input);
    if (edits) return [{ type: 'file-edit', id, tool: name, path: str(input['file_path']), edits }];
    const command = str(input['command']);
    return [{ type: 'tool-call', id, name, summary: summarize(input), ...(command ? { command } : {}) }];
  }

  private controlRequest(message: Json): FeedEvent[] {
    const request = message['request'];
    const requestId = str(message['request_id']);
    // Other subtypes (hooks, MCP) only reach a host that registered them; sandy registers none.
    if (!isObject(request) || request['subtype'] !== 'can_use_tool' || !requestId) return [];
    const tool = str(request['tool_name']);
    const input = isObject(request['input']) ? request['input'] : {};
    this.pending.set(requestId, { tool, input });
    if (tool === 'AskUserQuestion') return [{ type: 'question', requestId, questions: questionsOf(input) }];
    const reason = stripAnsi(str(request['decision_reason'])) || undefined;
    return [{ type: 'permission-request', requestId, tool, summary: summarize(input), ...(reason ? { reason } : {}) }];
  }
}

function toolResult(block: Json): FeedEvent[] {
  if (block['type'] !== 'tool_result') return [];
  const text = textOf(block['content']);
  return [
    {
      type: 'tool-result',
      callId: str(block['tool_use_id']),
      isError: block['is_error'] === true,
      text: text.length > MAX_RESULT_CHARS ? text.slice(0, MAX_RESULT_CHARS) : text,
      truncated: text.length > MAX_RESULT_CHARS,
    },
  ];
}

export const claudeStream: AgentProtocol = {
  agent: 'claude',
  // The working directory is set by `sbx exec -w`.
  open: ({ resumeId }) => new ClaudeStreamCodec(resumeId),
};
