import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../core/domain/preferences';
import { JsonFilePreferencesStore } from './json-file-preferences-store';

const dirs: string[] = [];
const fileIn = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'sandy-prefs-'));
  dirs.push(dir);
  return join(dir, 'nested', 'preferences.json');
};
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

describe('JsonFilePreferencesStore', () => {
  it('gives the defaults when there is no file', () => {
    expect(new JsonFilePreferencesStore(fileIn()).load()).toEqual(DEFAULT_PREFERENCES);
  });

  it('reads back what it saved, creating the folder', () => {
    const store = new JsonFilePreferencesStore(fileIn());
    store.save({ notifications: false, ignoredHosts: { box: ['a.com'] }, defaultView: 'formatted', defaultWorkspace: 'cloned' });
    expect(store.load()).toEqual({ notifications: false, ignoredHosts: { box: ['a.com'] }, defaultView: 'formatted', defaultWorkspace: 'cloned' });
  });

  it('gives the defaults when the file is not JSON', () => {
    const file = fileIn();
    const store = new JsonFilePreferencesStore(file);
    store.save(DEFAULT_PREFERENCES);
    writeFileSync(file, '{ nope');
    expect(store.load()).toEqual(DEFAULT_PREFERENCES);
  });
});
