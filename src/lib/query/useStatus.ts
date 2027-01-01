/**
 * Worker run metadata (`/status`) as a cached query.
 *
 * This is the raw-fetch path: it throws `ApiError` on a non-OK response, so the
 * QueryClient retry policy applies and a `Retry-After` header is honoured.
 */
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { getProxyUrl } from '@/lib/polytrack';
import { fetchJson } from './http';
import { queryKeys } from './keys';

export interface DataStatus {
  last_fresh_run: string | null;
  last_backfill_run: string | null;
  last_wr_watch?: string | null;
  users?: number;
  results?: number;
  wr_history?: number;
  snapshots?: number;
  totw_archive?: number;
}

/** The worker's origin, derived from the configured proxy URL. */
export function statusUrl(): string {
  return `${getProxyUrl().split('?')[0].replace(/\/$/, '')}/status`;
}

export function useStatus(): UseQueryResult<DataStatus> {
  return useQuery({
    queryKey: queryKeys.status(),
    queryFn: ({ signal }) => fetchJson<DataStatus>(statusUrl(), { signal }),
  });
}
