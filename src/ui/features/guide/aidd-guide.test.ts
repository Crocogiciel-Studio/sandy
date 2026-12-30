import { describe, expect, it } from 'vitest';
import { SITUATIONS, commandFor, insertChoice, type InsertTarget } from './aidd-guide';

describe('SITUATIONS', () => {
  it('has unique ids', () => {
    expect(new Set(SITUATIONS.map(({ id }) => id)).size).toBe(SITUATIONS.length);
  });

  it('starts a feature with the whole journey, then the same one step at a time', () => {
    const feature = SITUATIONS.find(({ id }) => id === 'feature');
    expect(feature?.steps.map(({ skill }) => skill)).toEqual(['aidd-orchestrator:01-sdlc']);
    expect(feature?.stepByStep?.map(({ skill }) => skill)).toEqual([
      'aidd-refine:01-brainstorm',
      'aidd-pm:04-spec',
      'aidd-dev:01-plan',
      'aidd-dev:02-implement',
      'aidd-dev:03-assert',
      'aidd-dev:05-review',
      'aidd-vcs:01-commit',
      'aidd-vcs:02-pull-request',
    ]);
  });
});

describe('commandFor', () => {
  it('follows the syntax of the agent, and of Claude without one', () => {
    expect(commandFor('codex', 'aidd-dev:01-plan')).toBe('$aidd-dev:01-plan');
    expect(commandFor('claude', 'aidd-dev:01-plan')).toBe('/aidd-dev:01-plan');
    expect(commandFor(undefined, 'aidd-dev:01-plan')).toBe('/aidd-dev:01-plan');
  });
});

describe('insertChoice', () => {
  const PLAN = '/aidd-dev:01-plan';
  const choice = (target: Partial<InsertTarget>) => insertChoice(PLAN, { agent: 'claude', view: 'terminal', state: 'waiting', commands: [], ...target });

  it('inserts in a session that can take it, even when its state or commands are unknown', () => {
    expect(choice({})).toBe('insert');
    expect(choice({ state: 'working' })).toBe('insert');
    expect(choice({ agent: 'codex', state: 'running' })).toBe('insert');
    expect(choice({ view: 'formatted' })).toBe('insert');
    expect(choice({ view: 'formatted', commands: [{ name: PLAN, description: '' }] })).toBe('insert');
  });

  it('waits while a terminal shows a request, which a formatted session keeps apart from its input', () => {
    expect(choice({ state: 'attention' })).toBe('wait');
    expect(choice({ view: 'formatted', state: 'attention' })).toBe('insert');
  });

  it('only copies without a live Claude or Codex session', () => {
    expect(insertChoice(PLAN, undefined)).toBe('copy-only');
    expect(choice({ state: 'ended' })).toBe('copy-only');
    expect(choice({ agent: 'gemini' })).toBe('copy-only');
  });

  it('reports a command absent from the list of the session', () => {
    expect(choice({ view: 'formatted', commands: [{ name: '/clear', description: '' }] })).toBe('missing');
  });
});
