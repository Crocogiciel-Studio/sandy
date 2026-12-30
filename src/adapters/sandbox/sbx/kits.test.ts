import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { listKits, resolveKits } from './kits';

describe('listKits', () => {
  it('gives each agent its kits, and none to the others', () => {
    expect(listKits('claude').map((kit) => kit.id)).toEqual(['node', 'aidd', 'statusline', 'playwright', 'network']);
    expect(listKits('codex').map((kit) => kit.id)).toEqual(['node', 'aidd', 'playwright', 'network']);
    expect(listKits('gemini')).toEqual([]);
  });

  it.each(['claude', 'codex'])('lists kits of %s that sandy ships, after those they require', (agent) => {
    const seen: string[] = [];
    for (const { id, requires } of listKits(agent)) {
      expect(existsSync(`kits/${id}/${id}.yaml`)).toBe(true);
      expect(seen).toEqual(expect.arrayContaining([...requires]));
      seen.push(id);
    }
  });
});

describe('resolveKits', () => {
  it('takes every kit of the agent without a choice', () => {
    expect(resolveKits('codex')).toEqual(['node', 'aidd', 'playwright', 'network']);
  });

  it('adds a required kit, before the one that needs it', () => {
    expect(resolveKits('claude', ['aidd'])).toEqual(['node', 'aidd']);
  });

  it('takes none from an empty choice, or for an agent without kits', () => {
    expect(resolveKits('claude', [])).toEqual([]);
    expect(resolveKits('gemini')).toEqual([]);
  });

  it.each([
    ['claude', 'nope'],
    ['codex', 'statusline'],
    ['gemini', 'node'],
  ])('refuses for %s the kit %s', (agent, kit) => {
    expect(() => resolveKits(agent, [kit])).toThrow(`Unknown kit for ${agent}: ${kit}`);
  });
});
