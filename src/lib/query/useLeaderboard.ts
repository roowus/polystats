/**
 * Leaderboard page as a cached query.
 *
 * Replaces the manual `useState` + `useEffect` + fetch-with-retry loop: TanStack
 * owns retry (see the QueryClient policy) and cancellation (via the `signal` it
 * hands the queryFn), and two components asking for the same page share one
 * request.
 */
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { fetchLeaderboard, type LeaderboardData, type LeaderboardParams } from '@/lib/polytrack';
import { queryKeys } from './keys';

export interface UseLeaderboardOptions
  extends Omit<LeaderboardParams, 'skip' | 'amount' | 'onlyVerified'> {
  skip?: number;
  amount?: number;
  onlyVerified?: boolean;
  /** Set false to hold the query until its inputs are ready. */
  enabled?: boolean;
}

export function useLeaderboard({
  trackId,
  skip = 0,
  amount = 10,
  onlyVerified = false,
  userTokenHash,
  enabled = true,
}: UseLeaderboardOptions): UseQueryResult<LeaderboardData> {
  return useQuery({
    queryKey: queryKeys.leaderboard({ trackId, skip, amount, onlyVerified }),
    // `attempts: 1` disables the transport's own retry loop so the QueryClient
    // policy is the single source of retry behaviour.
    queryFn: ({ signal }) => fetchLeaderboard({ trackId, skip, amount, onlyVerified, userTokenHash }, { signal, attempts: 1 }),
    enabled: enabled && Boolean(trackId),
  });
}
