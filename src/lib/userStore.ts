/**
 * Local (browser) storage of searched players: recents are automatic,
 * saves are explicit. Never leaves the browser.
 */

export interface StoredUser {
  id: string;
  nickname?: string;
  at: number;
}

const RECENTS_KEY = 'polystats_recent_users';
const SAVED_KEY = 'polystats_saved_users';
const LIMIT = 8;

/** Shape-check a parsed value so a corrupt/non-array payload can't crash callers. */
function isStoredUser(v: unknown): v is StoredUser {
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof (v as { id?: unknown }).id === 'string' &&
    (v as { id: string }).id.length > 0
  );
}

function read(key: string): StoredUser[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    // A non-array (or an array of junk) would otherwise throw later at
    // .filter/.some. Keep only well-formed entries.
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isStoredUser).map((u) => ({
      id: u.id,
      nickname: typeof u.nickname === 'string' ? u.nickname : undefined,
      at: typeof u.at === 'number' ? u.at : 0,
    }));
  } catch {
    return [];
  }
}

function write(key: string, users: StoredUser[]) {
  try {
    localStorage.setItem(key, JSON.stringify(users));
  } catch (err) {
    // Quota exceeded (or storage unavailable). Surface it rather than
    // swallowing silently, since the caller believes the write succeeded.
    if (err instanceof DOMException && err.name === 'QuotaExceededError') {
      console.warn('polystats: local storage quota exceeded; recent/saved users not persisted');
    }
  }
}

export function getRecentUsers(): StoredUser[] {
  return read(RECENTS_KEY);
}

export function getSavedUsers(): StoredUser[] {
  return read(SAVED_KEY);
}

/** Record a successful lookup: bumps recents, nickname updated when known. */
export function pushRecentUser(id: string, nickname?: string) {
  const current = getRecentUsers();
  const existing = current.find((u) => u.id === id);
  const list = current.filter((u) => u.id !== id);
  // Never overwrite a known nickname with undefined: only replace it when a
  // new one is supplied.
  list.unshift({ id, nickname: nickname ?? existing?.nickname, at: Date.now() });
  write(RECENTS_KEY, list.slice(0, LIMIT));
}

export function isSaved(id: string): boolean {
  return getSavedUsers().some((u) => u.id === id);
}

export function toggleSavedUser(id: string, nickname?: string): boolean {
  const list = getSavedUsers();
  const exists = list.some((u) => u.id === id);
  const next = exists
    ? list.filter((u) => u.id !== id)
    : [{ id, nickname, at: Date.now() }, ...list].slice(0, LIMIT * 2);
  write(SAVED_KEY, next);
  return !exists;
}
