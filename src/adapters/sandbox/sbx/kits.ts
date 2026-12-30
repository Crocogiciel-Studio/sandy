import type { KitInfo } from '../../../core/ports/sandbox-provider';

interface Kit extends KitInfo {
  agents: readonly string[];
}

// Directories of `kits/`, all in the v3 format: sbx does not combine it with v1 or v2.
// A kit comes after those it requires: that is also the order sbx gets them in.
const KITS: readonly Kit[] = [
  { id: 'node', label: 'Node.js', hint: 'Node.js, npm and pnpm.', requires: [], agents: ['claude', 'codex'] },
  { id: 'aidd', label: 'AIDD', hint: 'The AI-Driven Dev skills and agents, from idea to pull request.', requires: ['node'], agents: ['claude', 'codex'] },
  { id: 'statusline', label: 'Status line', hint: "Branch, model, context and usage under Claude's prompt.", requires: [], agents: ['claude'] },
  { id: 'playwright', label: 'Playwright', hint: 'Playwright and headless Chromium, to test web apps.', requires: ['node'], agents: ['claude', 'codex'] },
  { id: 'network', label: 'Network', hint: 'The agent carries on when a domain is blocked, and retries once you allow it.', requires: [], agents: ['claude', 'codex'] },
];

const kitsFor = (agent: string): readonly Kit[] => KITS.filter((kit) => kit.agents.includes(agent));

export const listKits = (agent: string): KitInfo[] => kitsFor(agent).map(({ id, label, hint, requires }) => ({ id, label, hint, requires }));

// The kits to install for a choice, with those it requires. No choice means every kit of the agent.
// Throws on a kit the agent does not have.
export function resolveKits(agent: string, chosen?: readonly string[]): string[] {
  const kits = kitsFor(agent);
  const wanted = new Set(chosen ?? kits.map((kit) => kit.id));
  for (const id of wanted) if (!kits.some((kit) => kit.id === id)) throw new Error(`Unknown kit for ${agent}: ${id}`);
  // From the last one: a required kit always comes earlier in the list.
  for (const kit of [...kits].reverse()) if (wanted.has(kit.id)) kit.requires.forEach((id) => wanted.add(id));
  return kits.map((kit) => kit.id).filter((id) => wanted.has(id));
}
