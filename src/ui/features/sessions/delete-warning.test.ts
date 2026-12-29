import { describe, expect, it } from 'vitest';
import { deleteWarning } from './delete-warning';

describe('deleteWarning', () => {
  it('only warns about lost commits for a clone', () => {
    const message = 'Permanently delete sandbox box? Its open sessions will be closed.';
    expect(deleteWarning({ name: 'box' })).toBe(message);
    expect(deleteWarning({ name: 'box', cloned: true })).toBe(`${message} Work in its clone that was neither pushed nor fetched, including uncommitted changes, will be lost.`);
  });
});
