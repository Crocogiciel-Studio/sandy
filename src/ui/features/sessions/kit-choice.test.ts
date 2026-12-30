import { describe, expect, it } from 'vitest';
import type { KitInfo } from '../../../contracts/api';
import { kitRows, requestedKits, toggleKit } from './kit-choice';

const kit = (id: string, requires: string[] = []): KitInfo => ({ id, label: id.toUpperCase(), hint: '', requires });
const claude = [kit('node'), kit('aidd', ['node']), kit('statusline'), kit('playwright', ['node'])];
const codex = claude.filter(({ id }) => id !== 'statusline');
const requested = (kits: KitInfo[], unticked: string[]): string[] => requestedKits(kitRows(kits, unticked));
const node = (unticked: string[]) => kitRows(claude, unticked).find(({ id }) => id === 'node');

describe('kitRows', () => {
  it('ticks every kit at first', () => {
    expect(requested(claude, [])).toEqual(['node', 'aidd', 'statusline', 'playwright']);
  });

  it('leaves an unticked kit out of the request', () => {
    expect(requested(claude, ['playwright'])).toEqual(['node', 'aidd', 'statusline']);
  });

  it('keeps a kit ticked while others need it, and names them', () => {
    expect(node([])).toMatchObject({ ticked: true, neededBy: ['AIDD', 'PLAYWRIGHT'] });
    expect(node(['node', 'aidd'])).toMatchObject({ ticked: true, neededBy: ['PLAYWRIGHT'] });
  });

  it('frees it once nothing needs it', () => {
    expect(node(['aidd', 'playwright'])).toMatchObject({ ticked: true, neededBy: [] });
    expect(requested(claude, ['aidd', 'playwright', 'node'])).toEqual(['statusline']);
  });

  it('requests nothing when everything is unticked', () => {
    expect(requested(claude, ['node', 'aidd', 'statusline', 'playwright'])).toEqual([]);
  });

  it('keeps what is unticked from one agent to the other', () => {
    const unticked = ['statusline', 'playwright'];
    expect(requested(codex, unticked)).toEqual(['node', 'aidd']);
    expect(requested(claude, unticked)).toEqual(['node', 'aidd']);
  });
});

describe('toggleKit', () => {
  it('unticks, then ticks again', () => {
    expect(toggleKit(['aidd'], 'node')).toEqual(['aidd', 'node']);
    expect(toggleKit(['aidd', 'node'], 'aidd')).toEqual(['node']);
  });
});
