import { describe, expect, it } from 'vitest';
import { awaitingArguments, prependCommand, suggestCommands } from './command-menu';

const command = (name: string, rest: object = {}) => ({ name, description: '', ...rest });
const claude = [command('/aidd-dev:01-plan', { argumentHint: 'request' }), command('/explain'), command('/clear', { aliases: ['reset'] }), command('/plan')];
const names = (typed: string, commands = claude) => suggestCommands(commands, typed).map(({ name }) => name);

describe('suggestCommands', () => {
  it('lists everything on a lone slash, in the order of the agent', () => {
    expect(names('/')).toEqual(claude.map(({ name }) => name));
  });

  it('ranks the exact name, then the start of a word, then the rest', () => {
    expect(names('/plan')).toEqual(['/plan', '/aidd-dev:01-plan']);
    expect(names('/pla')).toEqual(['/plan', '/aidd-dev:01-plan', '/explain']);
    expect(names('/RES')).toEqual(['/clear']);
  });

  it('stays closed for text, a path or a command with arguments', () => {
    for (const typed of ['', 'run /plan', '/w/demo/a.ts', '/plan now', '$PATH']) expect(names(typed)).toEqual([]);
  });

  it('offers Codex skills on both signs', () => {
    const codex = [command('$demo')];
    expect(names('/de', codex)).toEqual(['$demo']);
    expect(names('$de', codex)).toEqual(['$demo']);
  });
});

describe('prependCommand', () => {
  it('keeps the draft after the command', () => {
    expect(prependCommand('/plan', '')).toBe('/plan ');
    expect(prependCommand('/plan', 'add a\nfilter')).toBe('/plan add a\nfilter');
    expect(prependCommand('/plan', '/planner x')).toBe('/plan /planner x');
  });

  it('adds nothing to a draft that already starts with it', () => {
    for (const draft of ['/plan', '/plan ', '/plan add a filter', '/plan\nadd']) expect(prependCommand('/plan', draft)).toBe(draft);
  });

  it('replaces an AIDD command left alone', () => {
    for (const draft of ['/aidd-pm:04-spec', '/aidd-pm:04-spec  ', '$aidd-pm:04-spec ']) expect(prependCommand('/aidd-dev:01-plan', draft)).toBe('/aidd-dev:01-plan ');
  });

  it('keeps anything else the user may have written', () => {
    for (const draft of ['/Users/me/a.png', '/Users/me/a.png ', '/aidd-pm:04-spec add a filter', '/aidd-pm:04-spec\nadd', '/clear', '/other:skill'])
      expect(prependCommand('/aidd-dev:01-plan', draft)).toBe(`/aidd-dev:01-plan ${draft}`);
  });
});

describe('awaitingArguments', () => {
  it('names the command until something follows it', () => {
    expect(awaitingArguments(claude, '/aidd-dev:01-plan ')?.argumentHint).toBe('request');
    expect(awaitingArguments(claude, '/aidd-dev:01-plan x')).toBeUndefined();
    expect(awaitingArguments(claude, '/plan ')).toBeUndefined();
  });
});
