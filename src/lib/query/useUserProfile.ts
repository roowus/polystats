/**
 * A user's archived profile (names, car-style history, personal bests).
 *
 * `fetchUserProfile` is best-effort and returns `null` when the worker has no
 * profile, so the query resolves to `null` rather than erroring.
 */
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { fetchUserProfile } from '@/lib/catalog';
import { queryKeys } from './keys';

export type UserProfile = NonNullable<Awaited<ReturnType<typeof fetchUserProfile>>>;

export function useUserProfile(userId: string | null | undefined): UseQueryResult<UserProfile | null> {
  return useQuery({
    queryKey: queryKeys.userProfile(userId ?? ''),
    queryFn: () => fetchUserProfile(userId as string),
    enabled: Boolean(userId),
  });
}
