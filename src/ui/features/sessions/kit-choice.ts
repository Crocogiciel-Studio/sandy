import type { KitInfo } from '../../../contracts/api';

export interface KitRow extends KitInfo {
  ticked: boolean;
  // Labels of the ticked kits that need it: it cannot be unticked while there are any.
  neededBy: string[];
}

// Everything is ticked but what the user unticked, unless a ticked kit needs it.
export function kitRows(kits: readonly KitInfo[], unticked: readonly string[]): KitRow[] {
  const dependents = (id: string): KitInfo[] => kits.filter((kit) => kit.requires.includes(id) && isTicked(kit.id));
  const isTicked = (id: string): boolean => !unticked.includes(id) || dependents(id).length > 0;
  return kits.map((kit) => ({ ...kit, ticked: isTicked(kit.id), neededBy: dependents(kit.id).map(({ label }) => label) }));
}

export const requestedKits = (rows: readonly KitRow[]): string[] => rows.filter(({ ticked }) => ticked).map(({ id }) => id);

export const toggleKit = (unticked: readonly string[], id: string): string[] =>
  unticked.includes(id) ? unticked.filter((one) => one !== id) : [...unticked, id];
