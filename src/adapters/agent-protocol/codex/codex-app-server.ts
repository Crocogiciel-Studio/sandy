import type { AgentCommand, FeedEvent, Question, Reply, TextEdit } from '../../../core/domain/feed';
import type { AgentCodec, AgentProtocol } from '../../../core/ports/agent-protocol';
import type { LineStream } from '../../../core/ports/terminal-provider';

// Codex's app-server protocol (`codex app-server`, v2, experimental): JSON-RPC lines without the "jsonrpc" field.
// Shapes from openai/codex `codex-rs/app-server-protocol` at 52baeae and Codex 0.180.0
// (aidd_docs/backlog/spikes/codex-structured-protocol.md). Only what the feed shows is read.

export const MAX_RESULT_CHARS = 20_000;
const MAX_SUMMARY_CHARS = 200;
// sandy's request ids: Codex numbers its own from 0, so a prefix keeps them apart.
const ID_PREFIX = 's-';

type Json = Record<string, unknown>;
type RequestId = string | number;

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const isRequestId = (value: unknown): value is RequestId => typeof value === 'string' || (typeof value === 'number' && Number.isInteger(value));
// Codex logs to stderr through `tracing`, in color.
const stripAnsi = (text: string): string => text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '');
// A `tracing` line below ERROR ("<timestamp>  WARN target: message"). Its logs could flood the feed:
// only errors and lines that are not tracing logs (a panic, a shell message) become notices.
const isQuietLog = (text: string): boolean => /^\S+\s+(TRACE|DEBUG|INFO|WARN)\s/.test(text);
const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const firstLine = (text: string): string => clip(text.split('\n')[0]!, MAX_SUMMARY_CHARS);

function parse(line: string): Json | undefined {
  try {
    const value: unknown = JSON.parse(line);
    return isObject(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

// A unified diff's hunks as edits: context and removed lines before, context and added lines after.
export function hunks(diff: string): TextEdit[] {
  const edits: { old: string[]; new: string[] }[] = [];
  for (const line of diff.split('\n')) {
    if (line.startsWith('@@')) edits.push({ old: [], new: [] });
    const hunk = edits.at(-1);
    if (!hunk || line.startsWith('@@') || line.startsWith('\\')) continue;
    if (line.startsWith('-')) hunk.old.push(line.slice(1));
    else if (line.startsWith('+')) hunk.new.push(line.slice(1));
    else if (line.startsWith(' ')) {
      hunk.old.push(line.slice(1));
      hunk.new.push(line.slice(1));
    }
  }
  return edits.map((hunk) => ({ oldText: hunk.old.join('\n'), newText: hunk.new.join('\n') }));
}

// `diff` is the whole content for an added or deleted file, a unified diff for an update.
function changeEdits(change: Json): TextEdit[] {
  const diff = str(change['diff']);
  const kind = isObject(change['kind']) ? change['kind']['type'] : undefined;
  if (kind === 'add') return [{ oldText: '', newText: diff }];
  if (kind === 'delete') return [{ oldText: diff, newText: '' }];
  return hunks(diff);
}

const pathsOf = (item: Json): string[] => list(item['changes']).filter(isObject).map((change) => str(change['path']));

// Each question with the id its answer is keyed by.
const questionsOf = (params: Json): { id: string; question: Question }[] =>
  list(params['questions'])
    .filter(isObject)
    .map((question) => ({
      id: str(question['id']),
      question: {
        question: str(question['question']),
        header: str(question['header']),
        options: list(question['options'])
          .filter(isObject)
          .map((option) => ({ label: str(option['label']), description: str(option['description']) })),
        multiSelect: false,
      },
    }));

// Codex has no slash commands over this protocol: its skills are asked by `$name` in the message.
const skillsOf = (result: Json): AgentCommand[] =>
  list(result['data'])
    .filter(isObject)
    .flatMap((entry) => list(entry['skills']).filter(isObject))
    .filter((skill) => str(skill['name']) && skill['enabled'] !== false)
    .map((skill) => ({ name: `$${str(skill['name'])}`, description: firstLine(str(skill['description'])) }));

interface ServerRequest {
  id: RequestId;
  kind: 'approval' | 'question';
  // Question text → question id, to answer by id.
  questionIds?: Map<string, string>;
}

class CodexAppServerCodec implements AgentCodec {
  private nextId = 0;
  // sandy's requests awaiting their response, by id.
  private readonly sent = new Map<string, string>();
  // Codex's requests not answered yet, by the requestId shown in the feed.
  private readonly pending = new Map<string, ServerRequest>();
  // Items already shown, so a completion without its start still shows once.
  private readonly shown = new Set<string>();
  private readonly deltas = new Map<string, string>();
  // Paths of each patch until it completes, to say what its approval is about.
  private readonly patchPaths = new Map<string, string[]>();
  private threadId: string | undefined;
  private turnId: string | undefined;

  constructor(
    private readonly cwd: string,
    private readonly resumeId: string | undefined,
    private readonly clientVersion: string,
  ) {
    this.threadId = resumeId;
  }

  args(): string[] {
    return ['codex', 'app-server'];
  }

  // Sent in one go: Codex handles them in order without waiting for the responses (spike).
  initialLines(): string[] {
    return [
      this.request('initialize', { clientInfo: { name: 'sandy', title: 'sandy', version: this.clientVersion } }),
      JSON.stringify({ method: 'initialized' }),
      // No `sandbox`: the sandbox mode set by sbx stays in charge.
      this.resumeId
        ? this.request('thread/resume', { threadId: this.resumeId, excludeTurns: true })
        : this.request('thread/start', { cwd: this.cwd, approvalPolicy: 'on-request' }),
      this.request('skills/list', { cwds: [this.cwd] }),
    ];
  }

  conversationId(): string | undefined {
    return this.threadId;
  }

  decode(stream: LineStream, line: string): FeedEvent[] {
    if (stream === 'err') {
      const text = stripAnsi(line).trim();
      return text && !isQuietLog(text) ? [{ type: 'notice', text }] : [];
    }
    const message = parse(line);
    if (!message) return [];
    return stream === 'in' ? this.decodeSent(message) : this.decodeReceived(message);
  }

  encode(reply: Reply): string[] {
    if (reply.type === 'message') {
      if (!this.threadId) throw new Error('Codex has not started the conversation yet.');
      const input = [{ type: 'text', text: reply.text, text_elements: [] }];
      // During a turn, turn/start is not documented to queue: steer the running turn instead.
      return [
        this.turnId
          ? this.request('turn/steer', { threadId: this.threadId, input, expectedTurnId: this.turnId })
          : this.request('turn/start', { threadId: this.threadId, input }),
      ];
    }
    const request = this.pending.get(reply.requestId);
    const kind = reply.type === 'answers' ? 'question' : 'approval';
    if (request?.kind !== kind) throw new Error(`No open ${kind === 'question' ? 'question' : 'permission request'} ${reply.requestId}`);
    const result =
      reply.type === 'permission'
        ? { decision: reply.allow ? 'accept' : 'decline' }
        : {
            answers: Object.fromEntries(
              Object.entries(reply.answers).map(([question, answer]) => [request.questionIds?.get(question) ?? question, { answers: [answer] }]),
            ),
          };
    return [JSON.stringify({ id: request.id, result })];
  }

  private request(method: string, params: Json): string {
    const id = `${ID_PREFIX}${this.nextId++}`;
    return JSON.stringify({ id, method, params });
  }

  // What sandy wrote: its requests (a message starts or steers a turn) and its answers to Codex's.
  private decodeSent(message: Json): FeedEvent[] {
    const { id, method } = message;
    if (typeof method === 'string') {
      if (typeof id === 'string') {
        this.sent.set(id, method);
        // A replayed history: the next request must not reuse an id.
        const sequence = id.startsWith(ID_PREFIX) ? Number(id.slice(ID_PREFIX.length)) : NaN;
        if (Number.isInteger(sequence) && sequence >= this.nextId) this.nextId = sequence + 1;
      }
      if (method !== 'turn/start' && method !== 'turn/steer') return [];
      const params = isObject(message['params']) ? message['params'] : {};
      const text = list(params['input'])
        .filter(isObject)
        .map((input) => (input['type'] === 'text' ? str(input['text']) : ''))
        .filter(Boolean)
        .join('\n');
      return text ? [{ type: 'user-message', text }] : [];
    }
    if (!isRequestId(id)) return [];
    const requestId = String(id);
    const request = this.pending.get(requestId);
    if (!request) return [];
    this.pending.delete(requestId);
    const result = isObject(message['result']) ? message['result'] : {};
    const decision = result['decision'];
    const outcome = request.kind === 'question' ? (isObject(result['answers']) ? 'answered' : 'cancelled') : decision === 'accept' || decision === 'acceptForSession' ? 'allowed' : 'denied';
    return [{ type: 'request-resolved', requestId, outcome }];
  }

  private decodeReceived(message: Json): FeedEvent[] {
    const { id, method } = message;
    const params = isObject(message['params']) ? message['params'] : {};
    if (typeof method !== 'string') return isRequestId(id) ? this.response(String(id), message) : [];
    if (isRequestId(id)) return this.serverRequest(id, method, params);
    switch (method) {
      case 'thread/started':
        if (isObject(params['thread']) && str(params['thread']['id'])) this.threadId = str(params['thread']['id']);
        return [];
      case 'turn/started':
        if (isObject(params['turn']) && str(params['turn']['id'])) this.turnId = str(params['turn']['id']);
        return [];
      case 'turn/completed': {
        this.turnId = undefined;
        const status = isObject(params['turn']) ? params['turn']['status'] : undefined;
        return [{ type: 'turn-ended', isError: status === 'failed' }];
      }
      case 'item/agentMessage/delta': {
        const itemId = str(params['itemId']);
        this.deltas.set(itemId, (this.deltas.get(itemId) ?? '') + str(params['delta']));
        return [];
      }
      case 'item/started':
      case 'item/completed':
        return isObject(params['item']) ? this.item(params['item'], method === 'item/completed') : [];
      case 'serverRequest/resolved': {
        // Settled without sandy's answer (the turn was interrupted).
        const requestId = isRequestId(params['requestId']) ? String(params['requestId']) : '';
        return this.pending.delete(requestId) ? [{ type: 'request-resolved', requestId, outcome: 'cancelled' }] : [];
      }
      case 'error': {
        // Retried errors are reconnections, and the turn goes on.
        const text = isObject(params['error']) ? str(params['error']['message']) : '';
        return text && params['willRetry'] !== true ? [{ type: 'notice', text }] : [];
      }
      default:
        return [];
    }
  }

  // The response to one of sandy's requests.
  private response(id: string, message: Json): FeedEvent[] {
    const method = this.sent.get(id);
    if (!method) return [];
    this.sent.delete(id);
    const result = isObject(message['result']) ? message['result'] : undefined;
    if (!result) {
      // Only completion is lost, on a Codex without it.
      if (method === 'skills/list') return [];
      const text = isObject(message['error']) ? str(message['error']['message']) : '';
      const notice: FeedEvent = { type: 'notice', text: `Codex refused ${method}${text ? `: ${text}` : ''}` };
      // A turn that never started is over before it began.
      return method === 'turn/start' ? [notice, { type: 'turn-ended', isError: true }] : [notice];
    }
    if ((method === 'thread/start' || method === 'thread/resume') && isObject(result['thread']) && str(result['thread']['id'])) {
      this.threadId = str(result['thread']['id']);
    }
    if (method === 'skills/list') return [{ type: 'commands-changed', commands: skillsOf(result) }];
    if (method === 'turn/start' && isObject(result['turn']) && str(result['turn']['id']) && result['turn']['status'] === 'inProgress') {
      this.turnId = str(result['turn']['id']);
    }
    return [];
  }

  private serverRequest(id: RequestId, method: string, params: Json): FeedEvent[] {
    const requestId = String(id);
    const reason = str(params['reason']) || undefined;
    switch (method) {
      case 'item/commandExecution/requestApproval':
        this.pending.set(requestId, { id, kind: 'approval' });
        return [{ type: 'permission-request', requestId, tool: 'Command', summary: firstLine(str(params['command'])), ...(reason ? { reason } : {}) }];
      case 'item/fileChange/requestApproval': {
        this.pending.set(requestId, { id, kind: 'approval' });
        // The patch itself was shown by its item, started just before.
        const summary = this.patchPaths.get(str(params['itemId']))?.join(', ') ?? '';
        return [{ type: 'permission-request', requestId, tool: 'Edit', summary: clip(summary, MAX_SUMMARY_CHARS), ...(reason ? { reason } : {}) }];
      }
      case 'item/tool/requestUserInput': {
        const questions = questionsOf(params);
        this.pending.set(requestId, { id, kind: 'question', questionIds: new Map(questions.map(({ id: questionId, question }) => [question.question, questionId])) });
        return [{ type: 'question', requestId, questions: questions.map(({ question }) => question) }];
      }
      default:
        // sandy cannot answer it: the turn may wait until interrupted.
        return [{ type: 'notice', text: `Codex asked for ${method}, which sandy does not support.` }];
    }
  }

  private item(item: Json, completed: boolean): FeedEvent[] {
    const id = str(item['id']);
    switch (item['type']) {
      case 'agentMessage': {
        if (!completed) return [];
        const text = str(item['text']) || (this.deltas.get(id) ?? '');
        this.deltas.delete(id);
        return text ? [{ type: 'agent-text', text }] : [];
      }
      case 'commandExecution': {
        const command = str(item['command']);
        const call: FeedEvent[] = this.firstShow(id) ? [{ type: 'tool-call', id, name: 'Command', summary: firstLine(command), command }] : [];
        if (!completed) return call;
        const output = str(item['aggregatedOutput']);
        const isError = item['status'] !== 'completed' || (typeof item['exitCode'] === 'number' && item['exitCode'] !== 0);
        const text = output || (item['status'] === 'declined' ? 'The user denied this command.' : '');
        return [...call, { type: 'tool-result', callId: id, isError, text: text.slice(0, MAX_RESULT_CHARS), truncated: text.length > MAX_RESULT_CHARS }];
      }
      case 'fileChange': {
        const changes = list(item['changes']).filter(isObject);
        this.patchPaths.set(id, pathsOf(item));
        const edits: FeedEvent[] = this.firstShow(id)
          ? changes.map((change) => ({ type: 'file-edit', id, tool: 'Edit', path: str(change['path']), edits: changeEdits(change) }))
          : [];
        if (!completed) return edits;
        this.patchPaths.delete(id);
        const status = str(item['status']);
        return [...edits, { type: 'tool-result', callId: id, isError: status !== 'completed', text: status === 'completed' ? '' : `Patch ${status}.`, truncated: false }];
      }
      default:
        return [];
    }
  }

  private firstShow(id: string): boolean {
    if (this.shown.has(id)) return false;
    this.shown.add(id);
    return true;
  }
}

// `clientVersion`: sandy's version, sent in `initialize`.
export const codexAppServer = (clientVersion: string): AgentProtocol => ({
  agent: 'codex',
  open: ({ cwd, resumeId }) => new CodexAppServerCodec(cwd, resumeId, clientVersion),
});
