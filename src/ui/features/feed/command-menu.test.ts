import { describe, expect, it } from 'vitest';
import { awaitingArguments, suggestCommands } from './command-menu';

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

describe('awaitingArguments', () => {
  it('names the command until something follows it', () => {
    expect(awaitingArguments(claude, '/aidd-dev:01-plan ')?.argumentHint).toBe('request');
    expect(awaitingArguments(claude, '/aidd-dev:01-plan x')).toBeUndefined();
    expect(awaitingArguments(claude, '/plan ')).toBeUndefined();
  });
});
