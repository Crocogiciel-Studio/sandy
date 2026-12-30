import { describe, expect, it } from 'vitest';
import type { FeedItem } from './feed-state';
import { blocksOf, changedFiles, shortPath, summarizeWork, turnsOf, type Step } from './feed-turns';

const ok = { isError: false, text: '', truncated: false };
const failed = { isError: true, text: 'boom', truncated: false };
const user = (text: string): FeedItem => ({ type: 'user-message', text });
const says = (text: string) => ({ type: 'agent-text', text }) as const;
const call = (name: string, rest: object = { result: ok }) => ({ type: 'tool-call', id: name, name, summary: '', ...rest }) as const;
const edit = (path: string, newText: string, result = ok) => ({ type: 'file-edit', id: path, tool: 'Edit', path, edits: [{ oldText: '', newText }], result }) as const;

describe('turnsOf', () => {
  it('starts a turn at each user message, keeping what came before the first', () => {
    const items = [says('hello'), user('a'), says('b'), user('c')];
    expect(turnsOf(items)).toEqual([
      { start: 0, items: [items[0]] },
      { start: 1, items: [items[1], items[2]] },
      { start: 3, items: [items[3]] },
    ]);
    expect(turnsOf([])).toEqual([]);
  });
});

describe('blocksOf', () => {
  it('folds tools and the short remarks before them, and keeps the answer', () => {
    const blocks = blocksOf([user('fix it'), says('Let me look.'), call('Read'), edit('a.ts', 'x'), says('Now the tests.'), call('Bash'), says('Fixed.')]);
    expect(blocks.map((block) => block.type)).toEqual(['request', 'work', 'text']);
    expect(blocks[1]).toMatchObject({ steps: [says('Let me look.'), call('Read'), says('Now the tests.'), call('Bash')], edits: [edit('a.ts', 'x')] });
  });

  it('never folds a long or structured text, nor one before a question', () => {
    const question: FeedItem = { type: 'question', requestId: 'q', questions: [] };
    expect(blocksOf([says('One\n\nTwo'), call('Bash')]).map((block) => block.type)).toEqual(['text', 'work']);
    expect(blocksOf([says('a'.repeat(241)), call('Bash')]).map((block) => block.type)).toEqual(['text', 'work']);
    expect(blocksOf([says('Pick one.'), question, call('Bash')]).map((block) => block.type)).toEqual(['text', 'line', 'work']);
  });
});

describe('summarizeWork', () => {
  const steps: Step[] = [says('Running `pnpm test`.'), call('Bash'), call('Bash', { result: failed }), call('Grep'), call('mcp__x', { stopped: true })];

  it('counts what was done and keeps problems apart', () => {
    expect(summarizeWork(steps, false)).toEqual({ headline: '2 commands, 1 search, 1 other step', problems: '1 failed, 1 stopped', marks: ['ok', 'error', 'ok', 'stopped'] });
  });

  it('says what the agent is doing while live, never the command line', () => {
    expect(summarizeWork(steps, true).headline).toBe('Running pnpm test.');
    expect(summarizeWork([call('Bash', {})], true).headline).toBe('Running a command');
  });

  it('counts denied permissions', () => {
    expect(summarizeWork([{ type: 'permission-request', requestId: 'r', tool: 'Bash', summary: 'ls', outcome: 'denied' }], false).problems).toBe('1 denied');
  });
});

describe('changedFiles', () => {
  it('merges the edits of a file and keeps failed ones apart', () => {
    const files = changedFiles([edit('a.ts', '1'), edit('b.ts', '2'), edit('a.ts', '3'), edit('a.ts', '4', failed)]);
    expect(files.map(({ path, status, edits }) => [path, status, edits.map((one) => one.newText)])).toEqual([
      ['a.ts', 'ok', ['1', '3']],
      ['b.ts', 'ok', ['2']],
      ['a.ts', 'error', ['4']],
    ]);
    expect(files[2]!.errors).toEqual([failed]);
  });
});

describe('shortPath', () => {
  it('drops the project folder only', () => {
    expect(shortPath('/w/demo/src/a.ts', '/w/demo')).toBe('src/a.ts');
    expect(shortPath('/w/demo-2/a.ts', '/w/demo')).toBe('/w/demo-2/a.ts');
  });
});
