/**
 * The application QueryClient.
 *
 * Defaults are chosen for a stats dashboard that reads a rate-limited upstream
 * through a worker:
 *  - `staleTime` 30s: navigating between pages within half a minute reuses the
 *    cache instead of spending a request.
 *  - `gcTime` 5 min: an entry survives unmount for a while, so going back is
 *    instant without pinning memory for the whole session.
 *  - `refetchOnWindowFocus` off: the data is an archive that updates on a cron,
 *    not a live feed; a focus refetch would just burn the request budget.
 *  - `retry` / `retryDelay`: the shared policy in `src/lib/query/retry.ts` —
 *    never retry 4xx/aborts, retry 429/5xx a bounded number of times, honouring
 *    `Retry-After`.
 */
import { QueryClient } from '@tanstack/react-query';
import { retryDelay, shouldRetry } from '@/lib/query/retry';

/** How long a cached result is considered fresh (ms). */
export const STALE_TIME_MS = 30_000;
/** How long an unused cache entry is kept before garbage collection (ms). */
export const GC_TIME_MS = 5 * 60_000;

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        gcTime: GC_TIME_MS,
        refetchOnWindowFocus: false,
        retry: shouldRetry,
        retryDelay,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

/** The single client instance the app mounts. */
export const queryClient = createQueryClient();
