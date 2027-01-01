import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { useLeaderboard } from './useLeaderboard';
import { useTotw } from './useTotw';
import { useWorldRecords, MAX_CONCURRENT_WORLD_RECORDS } from './useWorldRecords';
import { useCatalog } from './useCatalog';
import { useStatus } from './useStatus';
import { useUserProfile } from './useUserProfile';

const TRACK = '5803f9e963625804e3de3246d043dc7dde847aa32e991f7f7326b0453f1fa038';

const leaderboardJson = (total = 2) => ({
  total,
  entries: [
    { id: 1, userId: 'u1', nickname: 'Ada', carStyle: '', frames: 12_345, verifiedState: 1 },
    { id: 2, userId: 'u2', nickname: 'Bob', carStyle: '', frames: 13_000, verifiedState: 0 },
  ],
  userEntry: { id: 2, userId: 'u2', nickname: 'Bob', carStyle: '', frames: 13_000 },
});

/** A QueryClient with retries off so tests never wait on backoff. */
function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  });
}

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const u = decodeURIComponent(String(url));
    if (u.includes('/status')) {
      return { ok: true, status: 200, json: async () => ({ last_fresh_run: '2026-10-14T00:01:37.987Z', users: 9707 }) };
    }
    if (u.includes('/catalog')) {
      return { ok: true, status: 200, json: async () => ({ users: [{ user_id: 'u1', nickname: 'Ada', saved_count: 3, last_seen: '2026-10-14' }] }) };
    }
    if (u.includes('/users/profile')) {
      return { ok: true, status: 200, json: async () => ({ user: { user_id: 'u1' }, names: [], styles: [], personal_bests: [] }) };
    }
    if (u.includes('trackOfTheWeek')) {
      return { ok: true, status: 200, json: async () => ({ current: { trackId: TRACK, name: 'Weekly', author: 'dev', environment: 1, endTime: null } }) };
    }
    if (u.includes('leaderboard')) {
      return { ok: true, status: 200, json: async () => leaderboardJson() };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('useLeaderboard', () => {
  it('returns the normalised leaderboard shape', async () => {
    const { result } = renderHook(
      () => useLeaderboard({ trackId: TRACK, skip: 0, amount: 10, onlyVerified: false }),
      { wrapper: wrapper(makeClient()) }
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.total).toBe(2);
    expect(result.current.data?.entries).toHaveLength(2);
    expect(result.current.data?.entries[0]).toMatchObject({ id: 1, name: 'Ada', frames: 12_345 });
    expect(result.current.data?.userEntry?.userId).toBe('u2');
  });

  it('does not fetch when disabled', () => {
    const client = makeClient();
    renderHook(() => useLeaderboard({ trackId: TRACK, enabled: false }), { wrapper: wrapper(client) });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('useTotw', () => {
  it('returns the current track of the week', async () => {
    const { result } = renderHook(() => useTotw(), { wrapper: wrapper(makeClient()) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.trackId).toBe(TRACK);
    expect(result.current.data?.name).toBe('Weekly');
  });
});

describe('useWorldRecords', () => {
  it('returns one result per requested track', async () => {
    const { result } = renderHook(() => useWorldRecords([TRACK, 'other']), {
      wrapper: wrapper(makeClient()),
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.results).toHaveLength(2);
    expect(result.current.records[0]?.name).toBe('Ada');
  });

  it('bounds the number of simultaneously in-flight world-record fetches', async () => {
    // `/wr` asks for a WR on every track (~60+). The hook must not fire them all
    // at once: it admits a bounded batch and queues the rest.
    const trackIds = Array.from({ length: 40 }, (_, i) => `track-${i}`);
    let inFlight = 0;
    let peak = 0;

    // One gate every request waits on, so each request the hook is *willing* to
    // run at once is held open and counted in `peak` (nothing resolves early).
    let open = () => {};
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await gate;
        inFlight -= 1;
        return { ok: true, status: 200, json: async () => leaderboardJson(1) };
      })
    );

    const { result } = renderHook(() => useWorldRecords(trackIds), {
      wrapper: wrapper(makeClient()),
    });

    // Let the first wave start.
    await waitFor(() => expect(peak).toBeGreaterThan(0));

    // 40 tracks were requested, yet the peak concurrency stays capped...
    expect(peak).toBeLessThanOrEqual(MAX_CONCURRENT_WORLD_RECORDS);
    expect(inFlight).toBeLessThanOrEqual(MAX_CONCURRENT_WORLD_RECORDS);
    // ...and the hook actually uses its whole budget (it does not serialise).
    expect(peak).toBe(MAX_CONCURRENT_WORLD_RECORDS);

    // Release the gate; every queued track must still settle.
    open();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.records).toHaveLength(40);
    expect(result.current.records.every((r) => r != null)).toBe(true);
  });
});

describe('useCatalog', () => {
  it('returns the community catalog', async () => {
    const { result } = renderHook(() => useCatalog(12), { wrapper: wrapper(makeClient()) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.[0]?.user_id).toBe('u1');
  });
});

describe('useStatus', () => {
  it('returns worker run metadata', async () => {
    const { result } = renderHook(() => useStatus(), { wrapper: wrapper(makeClient()) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.users).toBe(9707);
  });
});

describe('useUserProfile', () => {
  it('returns the archived profile', async () => {
    const { result } = renderHook(() => useUserProfile('u1'), { wrapper: wrapper(makeClient()) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.user).toEqual({ user_id: 'u1' });
  });

  it('stays idle for a null user id', () => {
    const client = makeClient();
    renderHook(() => useUserProfile(null), { wrapper: wrapper(client) });
    expect(fetch).not.toHaveBeenCalled();
  });
});
