/**
 * World records for a set of tracks.
 *
 * Each track is its own query (`['worldRecord', trackId]`), so a track's WR is
 * fetched once and shared wherever it is shown, and a single failing track does
 * not sink the rest.
 *
 * `/wr` asks for a world record on every known track (~60+). Left alone,
 * TanStack would start every one of those requests at once — a burst of
 * unbounded parallel calls the old concurrency pool used to smooth out. A small
 * counting semaphore re-imposes that bound: at most
 * {@link MAX_CONCURRENT_WORLD_RECORDS} requests are in flight at any moment,
 * with the rest queued and admitted as slots free up. Caching, dedup and
 * cancellation stay with TanStack; the gate only paces how many fetches run.
 */
import { useRef } from 'react';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { fetchWorldRecord, type LeaderboardEntry } from '@/lib/polytrack';
import { queryKeys } from './keys';

/** How many world-record requests may be in flight at once. */
export const MAX_CONCURRENT_WORLD_RECORDS = 8;

export interface WorldRecordsResult {
  /** One query result per requested track, in the same order. */
  results: UseQueryResult<LeaderboardEntry | null>[];
  /** The resolved records, `undefined` where a track is still loading. */
  records: (LeaderboardEntry | null | undefined)[];
  isLoading: boolean;
  isError: boolean;
}

interface Semaphore {
  /** Resolves with a `release` once a slot is free; rejects if aborted first. */
  acquire(signal?: AbortSignal): Promise<() => void>;
}

/**
 * A minimal counting semaphore.
 *
 * `acquire` hands back a `release` that MUST be called when the work is done
 * (a `finally` is the right place). Waiters are served in arrival order, and a
 * waiter whose signal aborts before it is granted is dropped from the queue so
 * a cancelled query never consumes a slot.
 */
function createSemaphore(limit: number): Semaphore {
  let active = 0;
  const waiters: Array<() => void> = [];

  const release = () => {
    active -= 1;
    const next = waiters.shift();
    if (next) next();
  };

  const acquire = (signal?: AbortSignal): Promise<() => void> => {
    if (signal?.aborted) {
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    }
    if (active < limit) {
      active += 1;
      return Promise.resolve(release);
    }
    return new Promise<() => void>((resolve, reject) => {
      // `waiter` and `onAbort` reference each other; both are hoisted function
      // declarations, so the order they are written in does not matter.
      function waiter() {
        signal?.removeEventListener('abort', onAbort);
        active += 1;
        resolve(release);
      }
      function onAbort() {
        const i = waiters.indexOf(waiter);
        if (i >= 0) waiters.splice(i, 1);
        reject(new DOMException('Aborted', 'AbortError'));
      }
      waiters.push(waiter);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  };

  return { acquire };
}

export function useWorldRecords(trackIds: string[]): WorldRecordsResult {
  // One gate per hook instance, stable across renders.
  const semaphoreRef = useRef<Semaphore | null>(null);
  if (semaphoreRef.current === null) {
    semaphoreRef.current = createSemaphore(MAX_CONCURRENT_WORLD_RECORDS);
  }
  const semaphore = semaphoreRef.current;

  const results = useQueries({
    queries: trackIds.map((trackId) => ({
      queryKey: queryKeys.worldRecord(trackId),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const release = await semaphore.acquire(signal);
        try {
          return await fetchWorldRecord(trackId, { signal, attempts: 1 });
        } finally {
          release();
        }
      },
      enabled: Boolean(trackId),
    })),
  });

  return {
    results,
    records: results.map((r) => r.data),
    isLoading: results.some((r) => r.isLoading),
    isError: results.some((r) => r.isError),
  };
}
