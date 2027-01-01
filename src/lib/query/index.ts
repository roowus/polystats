/**
 * The server-state layer.
 *
 * Pages read server data through these hooks rather than fetching by hand, so
 * caching, deduplication, retry and cancellation live in one place (the
 * QueryClient). See `src/app/queryClient.ts` for the defaults.
 */
export { queryKeys } from './keys';
export { ApiError, fetchJson, getRetryAfterMs, getStatus, isAbortError, parseRetryAfter } from './http';
export { MAX_RETRIES, retryDelay, shouldRetry } from './retry';

export { useLeaderboard, type UseLeaderboardOptions } from './useLeaderboard';
export { useTotw } from './useTotw';
export { useWorldRecords, type WorldRecordsResult } from './useWorldRecords';
export { useCatalog } from './useCatalog';
export { useStatus, statusUrl, type DataStatus } from './useStatus';
export { useUserProfile, type UserProfile } from './useUserProfile';
