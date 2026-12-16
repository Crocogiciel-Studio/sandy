import { ipcMain } from 'electron';
import { unignoreHost, type Preferences } from '../../../core/domain/preferences';
import type { PreferencesStore } from '../../../core/ports/preferences-store';

// The one in-memory copy of the preferences, written through to the store on every change.
export interface PreferencesHolder {
  get(): Preferences;
  update(change: (current: Preferences) => Preferences): Preferences;
}

export function registerPreferencesIpc(store: PreferencesStore): PreferencesHolder {
  let current = store.load();
  const holder: PreferencesHolder = {
    get: () => current,
    update: (change) => {
      const next = change(current);
      if (next !== current) {
        store.save(next);
        current = next;
      }
      return current;
    },
  };

  ipcMain.handle('preferences:get', (): Preferences => holder.get());

  ipcMain.handle('preferences:set-notifications', (_event, enabled: unknown): Preferences =>
    typeof enabled === 'boolean' ? holder.update((all) => ({ ...all, notifications: enabled })) : holder.get(),
  );

  ipcMain.handle('preferences:unignore-host', (_event, sandbox: unknown, host: unknown): Preferences =>
    typeof sandbox === 'string' && typeof host === 'string' ? holder.update((all) => unignoreHost(all, sandbox, host)) : holder.get(),
  );

  return holder;
}
