import { describe, expect, it } from 'vitest';
import { queryKeys } from './keys';

describe('query keys are stable and argument-derived', () => {
  it('builds the leaderboard key from its exact params', () => {
    expect(
      queryKeys.leaderboard({ trackId: 'abc', skip: 0, amount: 10, onlyVerified: false })
    ).toEqual(['leaderboard', 'abc', 0, 10, false]);
  });

  it('gives identical keys for identical arguments', () => {
    const a = queryKeys.leaderboard({ trackId: 'abc', skip: 5, amount: 20, onlyVerified: true });
    const b = queryKeys.leaderboard({ trackId: 'abc', skip: 5, amount: 20, onlyVerified: true });
    expect(a).toEqual(b);
  });

  it('distinguishes keys that differ in any single argument', () => {
    const base = { trackId: 'abc', skip: 0, amount: 10, onlyVerified: false };
    const variants = [
      queryKeys.leaderboard({ ...base, trackId: 'xyz' }),
      queryKeys.leaderboard({ ...base, skip: 1 }),
      queryKeys.leaderboard({ ...base, amount: 50 }),
      queryKeys.leaderboard({ ...base, onlyVerified: true }),
    ];
    for (const v of variants) {
      expect(v).not.toEqual(queryKeys.leaderboard(base));
    }
  });

  it('scopes every other resource by its own identity', () => {
    expect(queryKeys.totw()).toEqual(['totw']);
    expect(queryKeys.status()).toEqual(['status']);
    expect(queryKeys.worldRecord('t1')).toEqual(['worldRecord', 't1']);
    expect(queryKeys.catalog(12)).toEqual(['catalog', 12]);
    expect(queryKeys.userProfile('u1')).toEqual(['userProfile', 'u1']);
    expect(queryKeys.user('tok')).toEqual(['user', 'tok']);
  });
});
