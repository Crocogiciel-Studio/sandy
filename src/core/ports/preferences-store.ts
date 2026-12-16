import type { Preferences } from '../domain/preferences';

export interface PreferencesStore {
  // Never throws: a missing or unreadable store gives the defaults.
  load(): Preferences;
  save(preferences: Preferences): void;
}
