import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEFAULT_PREFERENCES, parsePreferences, type Preferences } from '../../core/domain/preferences';
import type { PreferencesStore } from '../../core/ports/preferences-store';

export class JsonFilePreferencesStore implements PreferencesStore {
  constructor(private readonly file: string) {}

  load(): Preferences {
    try {
      return parsePreferences(JSON.parse(readFileSync(this.file, 'utf8')));
    } catch {
      return DEFAULT_PREFERENCES;
    }
  }

  // Written beside then renamed, so a crash never leaves half a file.
  save(preferences: Preferences): void {
    mkdirSync(dirname(this.file), { recursive: true });
    const temporary = `${this.file}.tmp`;
    writeFileSync(temporary, JSON.stringify(preferences, null, 2));
    renameSync(temporary, this.file);
  }
}
