import { describe, expect, it } from 'vitest';
import { noticeText, statusText } from './update-text';

describe('noticeText', () => {
  it('says nothing without a newer version', () => {
    expect(noticeText({ status: 'idle' })).toBeUndefined();
    expect(noticeText({ status: 'checking' })).toBeUndefined();
    expect(noticeText({ status: 'up-to-date' })).toBeUndefined();
    expect(noticeText({ status: 'failed', message: 'offline' })).toBeUndefined();
  });

  it('names the newer version', () => {
    expect(noticeText({ status: 'available', version: '1.5.0' })).toBe('Update to 1.5.0');
  });
});

describe('statusText', () => {
  it('says nothing before any check', () => {
    expect(statusText({ status: 'idle' })).toBeUndefined();
  });

  it('tells the result of a check', () => {
    expect(statusText({ status: 'up-to-date' })).toBe('Sandy is up to date.');
    expect(statusText({ status: 'available', version: '1.5.0' })).toBe('Sandy 1.5.0 is available.');
    expect(statusText({ status: 'failed', message: 'offline' })).toBe('Could not check for updates: offline');
  });
});
