import { describe, expect, it } from 'vitest';
import { nextAction, noticeText, statusText } from './update-text';

const version = '1.5.0';

describe('noticeText', () => {
  it('says nothing without a newer version', () => {
    expect(noticeText({ status: 'idle' })).toBeUndefined();
    expect(noticeText({ status: 'checking' })).toBeUndefined();
    expect(noticeText({ status: 'up-to-date' })).toBeUndefined();
    expect(noticeText({ status: 'failed', message: 'offline' })).toBeUndefined();
  });

  it('names the newer version at every step', () => {
    expect(noticeText({ status: 'available', version })).toBe('Update to 1.5.0');
    expect(noticeText({ status: 'downloading', version, percent: 41.6 })).toBe('Downloading 1.5.0… 42%');
    expect(noticeText({ status: 'ready', version })).toBe('Restart to update to 1.5.0');
    expect(noticeText({ status: 'failed', version, message: 'damaged' })).toBe('Update to 1.5.0 failed');
  });
});

describe('statusText', () => {
  it('says nothing before any check', () => {
    expect(statusText({ status: 'idle' })).toBeUndefined();
  });

  it('tells the result of a check', () => {
    expect(statusText({ status: 'up-to-date' })).toBe('Sandy is up to date.');
    expect(statusText({ status: 'available', version })).toBe('Sandy 1.5.0 is available.');
  });

  it('tells a failed check from a failed update', () => {
    expect(statusText({ status: 'failed', message: 'offline' })).toBe('Could not check for updates: offline');
    expect(statusText({ status: 'failed', message: 'damaged', version })).toBe('Could not update to 1.5.0: damaged');
  });
});

describe('nextAction', () => {
  it('downloads, installs, and tries a failed update again', () => {
    expect(nextAction({ status: 'available', version })).toBe('download');
    expect(nextAction({ status: 'ready', version })).toBe('install');
    expect(nextAction({ status: 'failed', message: 'damaged', version })).toBe('download');
  });

  it('has nothing to offer otherwise', () => {
    expect(nextAction({ status: 'failed', message: 'offline' })).toBeUndefined();
    expect(nextAction({ status: 'downloading', version, percent: 3 })).toBeUndefined();
    expect(nextAction({ status: 'installing', version })).toBeUndefined();
  });
});
