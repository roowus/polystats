import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { TrackInfo } from '@/lib/tracks';

// The hook pulls its track list from the live catalog; mock it so each test
// controls exactly which tracks are scanned.
vi.mock('@/lib/liveTracks', () => ({ getTrackCatalog: vi.fn() }));

import { useUserStats } from '@/hooks/useUserStats';
import { getTrackCatalog } from '@/lib/liveTracks';
import { COMMUNITY_TRACKS } from '@/lib/tracks';

const getCatalogMock = getTrackCatalog as unknown as ReturnType<typeof vi.fn>;

const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers });

interface Cfg {
  catalog: TrackInfo[];
  /** Track ids that report a user entry in phase 1. */
  found: Set<string>;
  /** Nickname the API returns for the scanned user (phase 2 userEntry). */
  nickFor?: (id: string) => string | null;
  /** Nickname of a *different* player that appears as entries[0]. */
  otherNick?: string;
  wrFrames?: number;
  /** Force a failure status for phase-1 lookups on these ids. */
  phase1Fail?: (id: string) => number | null;
  wrDelayMs?: number;
  wrDelayFor?: (id: string) => number;
  onWrStart?: () => void;
  onWrEnd?: () => void;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

let signals: (AbortSignal | undefined)[] = [];

function installFetch(cfg: Cfg) {
  signals = [];
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const raw = typeof input === 'string' ? input : (input as Request).url;
    const decoded = decodeURIComponent(raw);
    signals.push((init as RequestInit | undefined)?.signal ?? undefined);

    if (decoded.includes('trackOfTheWeek')) return json({ current: null });

    if (decoded.includes('leaderboard?')) {
      const q = decoded.slice(decoded.indexOf('leaderboard?') + 'leaderboard?'.length);
      const p = new URLSearchParams(q);
      const trackId = p.get('trackId') ?? '';
      const onlyVerified = p.get('onlyVerified') === 'true';
      const hasHash = p.has('userTokenHash');

      if (onlyVerified) {
        cfg.onWrStart?.();
        const d = cfg.wrDelayFor ? cfg.wrDelayFor(trackId) : cfg.wrDelayMs ?? 0;
        if (d) await delay(d);
        cfg.onWrEnd?.();
        return json({
          total: 100,
          entries: [
            { id: 0, userId: 'wr', nickname: 'WR', carStyle: '', frames: cfg.wrFrames ?? 8000, verifiedState: 1 },
          ],
        });
      }

      if (hasHash) {
        const fail = cfg.phase1Fail?.(trackId);
        if (fail) return new Response('', { status: fail, headers: { 'Retry-After': '0' } });
        if (cfg.found.has(trackId)) {
          const nick = cfg.nickFor ? cfg.nickFor(trackId) : 'ScanUser';
          return json({
            total: 100,
            userEntry: {
              id: 1,
              userId: 'scan',
              nickname: nick,
              carStyle: '',
              frames: 10000,
              position: 3,
              verifiedState: 1,
            },
            entries: cfg.otherNick
              ? [{ id: 2, userId: 'other', nickname: cfg.otherNick, carStyle: '', frames: 9999 }]
              : [],
          });
        }
        return json({ total: 100, userEntry: null, entries: [] });
      }

      // A page request without a token hash (the old position-based phase-2
      // lookup). The API returns a window of the leaderboard whose first row
      // may belong to a different player.
      return json({
        total: 100,
        entries: [
          { id: 2, userId: 'other', nickname: cfg.otherNick ?? 'PagePlayer', carStyle: '', frames: 9999 },
        ],
      });
    }
    return new Response('', { status: 404 });
  });
}

async function runScan(cfg: Cfg) {
  getCatalogMock.mockResolvedValue({ tracks: cfg.catalog, source: 'embedded' });
  installFetch(cfg);
  const { result } = renderHook(() => useUserStats());
  await act(async () => {
    await result.current.scan('scan');
  });
  return result.current.status;
}

const COMMUNITY = COMMUNITY_TRACKS[0]; // 'Amberbound'

beforeEach(() => {
  localStorage.clear();
  getCatalogMock.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe('useUserStats classification', () => {
  it('labels a community track as community, not official', async () => {
    const status = await runScan({ catalog: [COMMUNITY], found: new Set([COMMUNITY.id]) });
    expect(status.phase).toBe('done');
    if (status.phase !== 'done') return;
    expect(status.entries).toHaveLength(1);
    expect(status.entries[0].trackGroup).toBe('community');
  });
});

describe('useUserStats WR gap', () => {
  it('divides the gap by the WR time, not the user time', async () => {
    // user 10000, WR 8000 -> (10000-8000)/8000*100 = 25%, not 20%.
    const status = await runScan({
      catalog: [COMMUNITY],
      found: new Set([COMMUNITY.id]),
      wrFrames: 8000,
    });
    expect(status.phase).toBe('done');
    if (status.phase !== 'done') return;
    expect(status.entries[0].wrPercentGap).toBeCloseTo(25, 5);
    expect(status.entries[0].wrTimeGap).toBe(2000);
  });
});

describe('useUserStats phase-2 exact lookup', () => {
  it('never attaches another player\'s nickname to the scanned user', async () => {
    const status = await runScan({
      catalog: [COMMUNITY],
      found: new Set([COMMUNITY.id]),
      otherNick: 'OtherUser', // entries[0] belongs to someone else
    });
    expect(status.phase).toBe('done');
    if (status.phase !== 'done') return;
    expect(status.entries[0].nickname).toBe('ScanUser');
    expect(status.nickname).toBe('ScanUser');
  });
});

describe('useUserStats deterministic nickname', () => {
  it('picks the nickname from the first track by name, not the first to resolve', async () => {
    // 'Zzz' resolves first (no WR delay) so a racy implementation would take
    // its nickname; the deterministic pick is 'Aaa' (first by track name).
    const t1: TrackInfo = { id: 'a'.repeat(64), name: 'Aaa', environment: 'summer' };
    const t2: TrackInfo = { id: 'b'.repeat(64), name: 'Zzz', environment: 'summer' };
    const status = await runScan({
      catalog: [t1, t2],
      found: new Set([t1.id, t2.id]),
      nickFor: (id) => (id === t1.id ? 'AlphaNick' : 'ZetaNick'),
      wrDelayFor: (id) => (id === t1.id ? 40 : 0),
    });
    expect(status.phase).toBe('done');
    if (status.phase !== 'done') return;
    expect(status.nickname).toBe('AlphaNick'); // from the first entry by trackName
  });
});

describe('useUserStats retry', () => {
  it('recovers from a 429 on the first try and still completes', async () => {
    getCatalogMock.mockResolvedValue({ tracks: [COMMUNITY], source: 'embedded' });
    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const decoded = decodeURIComponent(typeof input === 'string' ? input : (input as Request).url);
      if (decoded.includes('trackOfTheWeek')) return json({ current: null });
      if (decoded.includes('leaderboard?')) {
        const q = decoded.slice(decoded.indexOf('leaderboard?') + 'leaderboard?'.length);
        const p = new URLSearchParams(q);
        if (p.get('onlyVerified') === 'true') {
          return json({ total: 1, entries: [{ id: 0, userId: 'wr', nickname: 'WR', carStyle: '', frames: 8000 }] });
        }
        calls += 1;
        if (calls === 1) return new Response('', { status: 429, headers: { 'Retry-After': '0' } });
        return json({
          total: 100,
          userEntry: { id: 1, userId: 'scan', nickname: 'ScanUser', carStyle: '', frames: 10000, position: 3 },
          entries: [],
        });
      }
      return new Response('', { status: 404 });
    });

    const { result } = renderHook(() => useUserStats());
    await act(async () => {
      await result.current.scan('scan');
    });
    expect(result.current.status.phase).toBe('done');
  });
});

describe('useUserStats failure surfacing', () => {
  it('sets the error phase when every track request fails', async () => {
    const status = await runScan({
      catalog: [COMMUNITY],
      found: new Set(),
      phase1Fail: () => 500,
    });
    expect(status.phase).toBe('error');
    if (status.phase !== 'error') return;
    expect(status.message).toMatch(/incomplete/i);
  });

  it('marks the profile partial when some tracks fail but others succeed', async () => {
    const t1: TrackInfo = { id: 'a'.repeat(64), name: 'Aaa', environment: 'summer' };
    const t2: TrackInfo = { id: 'b'.repeat(64), name: 'Bbb', environment: 'summer' };
    const status = await runScan({
      catalog: [t1, t2],
      found: new Set([t1.id]),
      phase1Fail: (id) => (id === t1.id ? null : 500),
    });
    expect(status.phase).toBe('done');
    if (status.phase !== 'done') return;
    expect(status.partial).toBe(true);
    expect(status.failed).toBe(1);
    expect(status.entries).toHaveLength(1);
  });
});

describe('useUserStats cancellation', () => {
  it('aborts in-flight requests on unmount', async () => {
    getCatalogMock.mockResolvedValue({ tracks: [COMMUNITY], source: 'embedded' });
    installFetch({ catalog: [COMMUNITY], found: new Set([COMMUNITY.id]), wrDelayMs: 30 });
    const { result, unmount } = renderHook(() => useUserStats());
    act(() => {
      void result.current.scan('scan');
    });
    // Give the scan a tick to start issuing requests, then unmount.
    await act(async () => {
      await delay(0);
    });
    unmount();
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((s) => s?.aborted)).toBe(true);
  });
});

describe('useUserStats phase-2 concurrency', () => {
  it('caps concurrent phase-2 requests', async () => {
    const tracks = COMMUNITY_TRACKS.slice(0, 12);
    let inFlight = 0;
    let peak = 0;
    const status = await runScan({
      catalog: tracks,
      found: new Set(tracks.map((t) => t.id)),
      wrDelayMs: 20,
      onWrStart: () => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
      },
      onWrEnd: () => {
        inFlight -= 1;
      },
    });
    expect(status.phase).toBe('done');
    // 12 tracks but no more than the phase-2 cap (6) run at once.
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(6);
  });
});

// ---------------------------------------------------------------------------
// Regression tests for the read-budget / identity fixes.
// ---------------------------------------------------------------------------

/** Classify a leaderboard URL the way the hook's two phases issue them. */
function classifyLeaderboardUrl(decoded: string) {
  const q = decoded.slice(decoded.indexOf('leaderboard?') + 'leaderboard?'.length);
  const p = new URLSearchParams(q);
  return { onlyVerified: p.get('onlyVerified') === 'true', hasHash: p.has('userTokenHash') };
}

describe('useUserStats read budget (bug: duplicate per-track request)', () => {
  it('issues exactly one token-hash request per played track', async () => {
    getCatalogMock.mockResolvedValue({ tracks: [COMMUNITY], source: 'embedded' });
    const hashUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const decoded = decodeURIComponent(typeof input === 'string' ? input : (input as Request).url);
      if (decoded.includes('trackOfTheWeek')) return json({ current: null });
      if (decoded.includes('leaderboard?')) {
        const { onlyVerified, hasHash } = classifyLeaderboardUrl(decoded);
        if (onlyVerified) {
          return json({ total: 1, entries: [{ id: 0, userId: 'wr', nickname: 'WR', carStyle: '', frames: 8000 }] });
        }
        if (hasHash) {
          hashUrls.push(decoded);
          return json({
            total: 100,
            userEntry: { id: 1, userId: 'scan', nickname: 'ScanUser', carStyle: '', frames: 10000, position: 3 },
            entries: [],
          });
        }
      }
      return new Response('', { status: 404 });
    });

    const { result } = renderHook(() => useUserStats());
    await act(async () => {
      await result.current.scan('scan');
    });

    expect(result.current.status.phase).toBe('done');
    // Phase 1 and phase 2 used to build the identical URL, so a single played
    // track cost two reads. It must now cost exactly one.
    expect(hashUrls).toHaveLength(1);
  });
});

describe('useUserStats phase-1 hit is never silently dropped (bug 1)', () => {
  it('keeps the track when a later full-entry lookup would miss', async () => {
    const t1: TrackInfo = { id: 'a'.repeat(64), name: 'Aaa', environment: 'summer' };
    getCatalogMock.mockResolvedValue({ tracks: [t1], source: 'embedded' });
    let hashCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const decoded = decodeURIComponent(typeof input === 'string' ? input : (input as Request).url);
      if (decoded.includes('trackOfTheWeek')) return json({ current: null });
      if (decoded.includes('leaderboard?')) {
        const { onlyVerified, hasHash } = classifyLeaderboardUrl(decoded);
        if (onlyVerified) {
          return json({ total: 1, entries: [{ id: 0, userId: 'wr', nickname: 'WR', carStyle: '', frames: 8000 }] });
        }
        if (hasHash) {
          hashCalls += 1;
          // The first (presence) request finds the user; any later full-entry
          // request comes back empty, as an inconsistent backend might return.
          if (hashCalls === 1) {
            return json({
              total: 100,
              userEntry: { id: 1, userId: 'scan', nickname: 'ScanUser', carStyle: '', frames: 10000, position: 3 },
              entries: [],
            });
          }
          return json({ total: 100, userEntry: null, entries: [] });
        }
      }
      return new Response('', { status: 404 });
    });

    const { result } = renderHook(() => useUserStats());
    await act(async () => {
      await result.current.scan('scan');
    });

    // A found track must not vanish (the old code returned silently and
    // reported "no track details could be loaded (0 failed)").
    expect(result.current.status.phase).toBe('done');
    if (result.current.status.phase !== 'done') return;
    expect(result.current.status.entries).toHaveLength(1);
    expect(result.current.status.entries[0].nickname).toBe('ScanUser');
  });
});

describe('useUserStats identity hardening (bug 3)', () => {
  const userEntryUrl = (input: string | URL | Request) =>
    decodeURIComponent(typeof input === 'string' ? input : (input as Request).url);

  it('never attributes a mismatched userEntry to the scanned user', async () => {
    const t1: TrackInfo = { id: 'a'.repeat(64), name: 'Aaa', environment: 'summer' };
    getCatalogMock.mockResolvedValue({ tracks: [t1], source: 'embedded' });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const decoded = userEntryUrl(input);
      if (decoded.includes('trackOfTheWeek')) return json({ current: null });
      if (decoded.includes('leaderboard?')) {
        const { onlyVerified, hasHash } = classifyLeaderboardUrl(decoded);
        if (onlyVerified) {
          return json({ total: 1, entries: [{ id: 0, userId: 'wr', nickname: 'WR', carStyle: '', frames: 8000 }] });
        }
        if (hasHash) {
          // The API hands back a DIFFERENT player as `userEntry`; the scanned
          // user's real row is in `entries`.
          return json({
            total: 100,
            userEntry: { id: 9, userId: 'imposter', nickname: 'Imposter', carStyle: '', frames: 1, position: 1 },
            entries: [{ id: 1, userId: 'scan', nickname: 'RealMe', carStyle: '', frames: 10000, position: 3 }],
          });
        }
      }
      return new Response('', { status: 404 });
    });

    const { result } = renderHook(() => useUserStats());
    await act(async () => {
      await result.current.scan('scan');
    });

    expect(result.current.status.phase).toBe('done');
    if (result.current.status.phase !== 'done') return;
    expect(result.current.status.entries[0].userId).toBe('scan');
    expect(result.current.status.entries[0].nickname).toBe('RealMe');
    expect(result.current.status.nickname).toBe('RealMe');
  });

  it('treats a mismatched userEntry with no matching row as a miss', async () => {
    const t1: TrackInfo = { id: 'a'.repeat(64), name: 'Aaa', environment: 'summer' };
    getCatalogMock.mockResolvedValue({ tracks: [t1], source: 'embedded' });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const decoded = userEntryUrl(input);
      if (decoded.includes('trackOfTheWeek')) return json({ current: null });
      if (decoded.includes('leaderboard?')) {
        const { onlyVerified, hasHash } = classifyLeaderboardUrl(decoded);
        if (onlyVerified) {
          return json({ total: 1, entries: [{ id: 0, userId: 'wr', nickname: 'WR', carStyle: '', frames: 8000 }] });
        }
        if (hasHash) {
          return json({
            total: 100,
            userEntry: { id: 9, userId: 'imposter', nickname: 'Imposter', carStyle: '', frames: 1, position: 1 },
            entries: [],
          });
        }
      }
      return new Response('', { status: 404 });
    });

    const { result } = renderHook(() => useUserStats());
    await act(async () => {
      await result.current.scan('scan');
    });

    // No entry can be attributed to the scanned user, so it is a miss — never
    // the imposter's entry.
    expect(result.current.status.phase).toBe('no-entries');
  });
});

// ---------------------------------------------------------------------------
// Regression: rank `#0` on every track (userEntry has no `userId`).
//
// The real v6 API resolves `userEntry` from the `userTokenHash` we send, so it
// IS the scanned user's entry — and it carries only { position, frames,
// verifiedState, id }, with NO `userId`. The old guard required
// `userEntry.userId === userId`, so it always failed, fell back to an `entries`
// row that has no `position`, and reported rank 0 for every track.
// ---------------------------------------------------------------------------

describe('useUserStats userEntry position (bug: rank #0 on every track)', () => {
  const track1: TrackInfo = { id: 'a'.repeat(64), name: 'Aaa', environment: 'summer' };

  it('takes the position from userEntry when it has no userId (real API shape)', async () => {
    getCatalogMock.mockResolvedValue({ tracks: [track1], source: 'embedded' });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const decoded = decodeURIComponent(typeof input === 'string' ? input : (input as Request).url);
      if (decoded.includes('trackOfTheWeek')) return json({ current: null });
      if (decoded.includes('leaderboard?')) {
        const { onlyVerified, hasHash } = classifyLeaderboardUrl(decoded);
        if (onlyVerified) {
          return json({ total: 100, entries: [{ id: 0, userId: 'wr', nickname: 'WR', carStyle: '', frames: 8000 }] });
        }
        if (hasHash) {
          // Exactly the real API shape: userEntry has NO userId and NO nickname.
          return json({
            total: 100,
            userEntry: { position: 1, frames: 28517, verifiedState: 1, id: 87942726 },
            // The display fields live on the leaderboard row, which has no position.
            entries: [{ id: 87942726, userId: 'scan', nickname: 'Anubis', carStyle: '', frames: 28517 }],
          });
        }
      }
      return new Response('', { status: 404 });
    });

    const { result } = renderHook(() => useUserStats());
    await act(async () => {
      await result.current.scan('scan');
    });

    expect(result.current.status.phase).toBe('done');
    if (result.current.status.phase !== 'done') return;
    expect(result.current.status.entries).toHaveLength(1);
    // The bug rendered 0 here (position came from a position-less entries row).
    expect(result.current.status.entries[0].position).toBe(1);
    expect(result.current.status.entries[0].rank).toBe(1);
    // Display fields are merged from the scanned user's own entries row.
    expect(result.current.status.entries[0].nickname).toBe('Anubis');
    expect(result.current.status.nickname).toBe('Anubis');
  });

  it('falls back to the entries lookup when userEntry is absent', async () => {
    getCatalogMock.mockResolvedValue({ tracks: [track1], source: 'embedded' });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const decoded = decodeURIComponent(typeof input === 'string' ? input : (input as Request).url);
      if (decoded.includes('trackOfTheWeek')) return json({ current: null });
      if (decoded.includes('leaderboard?')) {
        const { onlyVerified, hasHash } = classifyLeaderboardUrl(decoded);
        if (onlyVerified) {
          return json({ total: 100, entries: [{ id: 0, userId: 'wr', nickname: 'WR', carStyle: '', frames: 8000 }] });
        }
        if (hasHash) {
          // No userEntry — the user's own row is in `entries` with a position.
          return json({
            total: 100,
            userEntry: null,
            entries: [{ id: 7, userId: 'scan', nickname: 'FallbackNick', carStyle: '', frames: 9000, position: 4 }],
          });
        }
      }
      return new Response('', { status: 404 });
    });

    const { result } = renderHook(() => useUserStats());
    await act(async () => {
      await result.current.scan('scan');
    });

    expect(result.current.status.phase).toBe('done');
    if (result.current.status.phase !== 'done') return;
    expect(result.current.status.entries[0].userId).toBe('scan');
    expect(result.current.status.entries[0].nickname).toBe('FallbackNick');
    expect(result.current.status.entries[0].position).toBe(4);
  });

  it('does not attribute a mismatched entries row to the scanned user', async () => {
    getCatalogMock.mockResolvedValue({ tracks: [track1], source: 'embedded' });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const decoded = decodeURIComponent(typeof input === 'string' ? input : (input as Request).url);
      if (decoded.includes('trackOfTheWeek')) return json({ current: null });
      if (decoded.includes('leaderboard?')) {
        const { onlyVerified, hasHash } = classifyLeaderboardUrl(decoded);
        if (onlyVerified) {
          return json({ total: 100, entries: [{ id: 0, userId: 'wr', nickname: 'WR', carStyle: '', frames: 8000 }] });
        }
        if (hasHash) {
          // No userEntry and no row for the scanned user — only a foreign player.
          return json({
            total: 100,
            userEntry: null,
            entries: [{ id: 2, userId: 'other', nickname: 'OtherPlayer', carStyle: '', frames: 9999, position: 1 }],
          });
        }
      }
      return new Response('', { status: 404 });
    });

    const { result } = renderHook(() => useUserStats());
    await act(async () => {
      await result.current.scan('scan');
    });

    // The foreign row must never be attributed to the scanned user.
    expect(result.current.status.phase).toBe('no-entries');
  });
});
