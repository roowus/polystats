import { describe, expect, beforeEach, it, vi, afterEach } from 'vitest';
import {
  getRecentUsers,
  getSavedUsers,
  isSaved,
  pushRecentUser,
  toggleSavedUser,
} from '@/lib/userStore';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('userStore', () => {
  it('records recents newest-first and caps the list', () => {
    for (let i = 0; i < 12; i++) pushRecentUser(`id${i}`);
    const recents = getRecentUsers();
    expect(recents).toHaveLength(8); // capped
    expect(recents[0].id).toBe('id11'); // newest first
  });

  it('updates the nickname of an existing recent entry', () => {
    pushRecentUser('abc', undefined);
    pushRecentUser('abc', 'Tester');
    expect(getRecentUsers()).toHaveLength(1);
    expect(getRecentUsers()[0].nickname).toBe('Tester');
  });

  it('toggles saved state and reports it', () => {
    expect(isSaved('u1')).toBe(false);
    expect(toggleSavedUser('u1', 'Alice')).toBe(true);
    expect(isSaved('u1')).toBe(true);
    expect(getSavedUsers()[0].nickname).toBe('Alice');
    expect(toggleSavedUser('u1')).toBe(false);
    expect(getSavedUsers()).toHaveLength(0);
  });

  it('keeps recents and saves independent', () => {
    pushRecentUser('u1');
    toggleSavedUser('u1');
    expect(getRecentUsers()).toHaveLength(1);
    expect(getSavedUsers()).toHaveLength(1);
    toggleSavedUser('u1');
    expect(getRecentUsers()).toHaveLength(1);
  });

  it('does not overwrite a known nickname with undefined', () => {
    pushRecentUser('abc', 'Tester');
    pushRecentUser('abc', undefined); // re-scan without a resolved nickname
    expect(getRecentUsers()[0].nickname).toBe('Tester');
  });

  it('tolerates a non-array localStorage payload', () => {
    localStorage.setItem('polystats_recent_users', '{"not":"an array"}');
    expect(getRecentUsers()).toEqual([]);
    // Old code returned the object, so this later .filter threw.
    expect(() => pushRecentUser('x', 'X')).not.toThrow();
    expect(getRecentUsers()[0].id).toBe('x');
  });

  it('drops malformed entries from a stored array', () => {
    localStorage.setItem('polystats_saved_users', JSON.stringify([{ id: 123 }, { id: 'good' }, null, 'nope']));
    const saved = getSavedUsers();
    expect(saved).toHaveLength(1);
    expect(saved[0].id).toBe('good');
  });

  it('warns (does not silently swallow) when storage quota is exceeded', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    pushRecentUser('q');
    expect(warn).toHaveBeenCalled();
  });
});
