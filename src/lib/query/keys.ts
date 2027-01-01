/**
 * Stable query keys.
 *
 * Every key is a plain, serialisable tuple so TanStack Query can structurally
 * compare and share them across components. Keys are derived from the exact
 * arguments the fetcher uses — nothing else — so two callers asking for the
 * same data always land on the same cache entry.
 */
import type { LeaderboardParams } from '@/lib/polytrack';

export const queryKeys = {
  /** A single leaderboard page. */
  leaderboard: (params: Required<Pick<LeaderboardParams, 'trackId' | 'skip' | 'amount' | 'onlyVerified'>>) =>
    ['leaderboard', params.trackId, params.skip, params.amount, params.onlyVerified] as const,

  /** The current Track of the Week. */
  totw: () => ['totw'] as const,

  /** The world record (best verified time) for one track. */
  worldRecord: (trackId: string) => ['worldRecord', trackId] as const,

  /** The community player catalog. */
  catalog: (limit: number) => ['catalog', limit] as const,

  /** Worker run metadata (freshness line). */
  status: () => ['status'] as const,

  /** A user's archived profile (names/styles/personal bests). */
  userProfile: (userId: string) => ['userProfile', userId] as const,

  /** A user's basic profile by token. */
  user: (userToken: string) => ['user', userToken] as const,
} as const;
