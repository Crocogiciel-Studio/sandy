import { ipcMain } from 'electron';
import { isSessionView } from '../../../core/domain/feed';
import { unignoreHost, type Preferences } from '../../../core/domain/preferences';
import { isWorkspaceMode } from '../../../core/domain/workspace-mode';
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

  ipcMain.handle('preferences:set-check-for-updates', (_event, enabled: unknown): Preferences =>
    typeof enabled === 'boolean' ? holder.update((all) => ({ ...all, checkForUpdates: enabled })) : holder.get(),
  );

  ipcMain.handle('preferences:unignore-host', (_event, sandbox: unknown, host: unknown): Preferences =>
    typeof sandbox === 'string' && typeof host === 'string' ? holder.update((all) => unignoreHost(all, sandbox, host)) : holder.get(),
  );

  ipcMain.handle('preferences:set-default-view', (_event, view: unknown): Preferences =>
    isSessionView(view) ? holder.update((all) => ({ ...all, defaultView: view })) : holder.get(),
  );

  ipcMain.handle('preferences:set-default-workspace', (_event, mode: unknown): Preferences =>
    isWorkspaceMode(mode) ? holder.update((all) => ({ ...all, defaultWorkspace: mode })) : holder.get(),
  );

  return holder;
}
