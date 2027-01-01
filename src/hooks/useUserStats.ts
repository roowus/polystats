import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchLeaderboard,
  fetchTrackOfTheWeek,
  mapLimit,
  type LeaderboardData,
  type LeaderboardEntry,
} from '@/lib/polytrack';
import { ALL_TRACKS, OFFICIAL_TRACKS } from '@/lib/tracks';
import { getTrackCatalog } from '@/lib/liveTracks';
import type { UserTrackEntry } from '@/lib/stats';

export type ScanStatus =
  | { phase: 'idle' }
  | { phase: 'scanning'; done: number; total: number }
  | { phase: 'enriching'; found: number }
  | {
      phase: 'done';
      nickname: string | null;
      entries: UserTrackEntry[];
      /** True when some track requests failed, so the profile may be incomplete. */
      partial?: boolean;
      /** How many track requests failed (phase 1 + phase 2). */
      failed?: number;
    }
  | { phase: 'no-entries' }
  | { phase: 'error'; message: string };

interface FoundTrack {
  trackId: string;
  trackName: string;
  trackGroup: 'official' | 'community' | 'totw';
  /** The scanned user's own leaderboard entry, fetched once in phase 1. */
  entry: LeaderboardEntry;
  /** Number of ranked players on this track (for the percentile). */
  total: number;
}

const PHASE1_CONCURRENCY = 10;
const PHASE2_CONCURRENCY = 6;

/**
 * Classify a track id. Only OFFICIAL_TRACKS are official; everything else in
 * the (embedded + live) catalog is a community track. Using ALL_TRACKS here
 * wrongly labelled every community track as official.
 */
function classify(trackId: string, totwId?: string): 'official' | 'community' | 'totw' {
  if (totwId && trackId === totwId) return 'totw';
  return OFFICIAL_TRACKS.some((t) => t.id === trackId) ? 'official' : 'community';
}

/**
 * Resolve the scanned user's own entry from a leaderboard page.
 *
 * The API resolves `userEntry` from the `userTokenHash` we send, so when it is
 * present it IS the scanned user's own entry — and it carries NO `userId` field,
 * only `{ position, frames, verifiedState, id }`. Requiring `userEntry.userId`
 * to match the scanned user therefore always failed, dropping every real user
 * to the position-less `entries` fallback and rendering rank 0. We now trust
 * `userEntry` when present (its `position` is the real rank) and only reject it
 * if it explicitly claims a *different* user, which the real API never does.
 *
 * `userEntry` omits the display fields (nickname, carStyle, carColors) that
 * live on the leaderboard row, so those are merged from the scanned user's own
 * `entries` row when it happens to be on the page. When `userEntry` is absent
 * we fall back to an exact `entries` lookup; a row belonging to another player
 * is never attributed to the scanned user.
 */
function resolveUserEntry(page: LeaderboardData, userId: string): LeaderboardEntry | null {
  const candidate = page.userEntry;
  const claimsDifferentUser =
    typeof candidate?.userId === 'string' &&
    candidate.userId.length > 0 &&
    candidate.userId !== userId;
  if (candidate && !claimsDifferentUser) {
    // Merge the display fields `userEntry` does not carry, but only from the
    // scanned user's own row — never another player's.
    const row = page.entries.find((e) => e.userId === userId);
    if (!row) return candidate;
    return {
      ...candidate,
      nickname: candidate.nickname || row.nickname,
      name: candidate.name || row.name,
      carStyle: candidate.carStyle || row.carStyle,
      carColors: candidate.carColors || row.carColors,
    };
  }
  return page.entries.find((e) => e.userId === userId) ?? null;
}

/**
 * Fast user-scan pipeline:
 *  1. one full request per track (leaderboard + userTokenHash) — "does the user
 *     appear here?", and it already carries the user's own entry.
 *  2. WR fetch only for tracks where the user actually has a time.
 * Total requests ≈ tracks + (number of tracks played) instead of 2×all tracks.
 *
 * Phase 1 and the old phase-2 lookup built the identical URL, so a played track
 * was fetched twice; phase 1 now fetches the full entry once and phase 2 reuses
 * it, halving the per-played-track reads against the worker's D1 budget.
 *
 * Every request is abortable and retried on 429/5xx with backoff (see
 * `fetchWithRetry`). Switching users or unmounting aborts the in-flight scan.
 */
export function useUserStats() {
  const [status, setStatus] = useState<ScanStatus>({ phase: 'idle' });
  const runId = useRef(0);
  const controller = useRef<AbortController | null>(null);

  const abortCurrent = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
  }, []);

  // Cancel any in-flight scan when the component unmounts.
  useEffect(() => () => abortCurrent(), [abortCurrent]);

  const scan = useCallback(
    async (userId: string) => {
      // A new scan supersedes the previous one: abort its requests first.
      abortCurrent();
      const id = ++runId.current;
      const ac = new AbortController();
      controller.current = ac;
      const { signal } = ac;
      const alive = () => runId.current === id && !signal.aborted;

      setStatus({ phase: 'scanning', done: 0, total: ALL_TRACKS.length + 1 });

      // Resolve the current Track of the Week (optional).
      let totwId: string | undefined;
      let totwName: string | undefined;
      try {
        const totw = await fetchTrackOfTheWeek({ signal });
        if (totw) {
          totwId = totw.trackId;
          totwName = totw.name;
        }
      } catch {
        // optional
      }
      if (!alive()) return;

      // Live catalog: includes tracks added in newer game versions automatically.
      let catalog = ALL_TRACKS;
      try {
        catalog = (await getTrackCatalog()).tracks;
      } catch {
        // embedded catalog is the fallback
      }

      const tracks = [
        ...(totwId
          ? [{ id: totwId, name: `Track of the Week: ${totwName}`, group: 'totw' as const }]
          : []),
        ...catalog.map((t) => ({ id: t.id, name: t.name, group: classify(t.id, totwId) })),
      ];

      // Phase 1 — one full request per track: presence check AND the user's own
      // entry, in a single call. This is the only per-track leaderboard request.
      const found: FoundTrack[] = [];
      let done = 0;
      let failed = 0;
      await mapLimit(tracks, PHASE1_CONCURRENCY, async (track) => {
        if (!alive()) return;
        try {
          const page = await fetchLeaderboard(
            { trackId: track.id, skip: 0, amount: 1, onlyVerified: false, userTokenHash: userId },
            { signal }
          );
          // Only an entry whose userId matches the scanned user is attributed
          // to them; otherwise fall back to an exact lookup, else a miss.
          const entry = resolveUserEntry(page, userId);
          if (entry) {
            // Reuse the group already computed above; never re-derive it.
            found.push({
              trackId: track.id,
              trackName: track.name,
              trackGroup: track.group,
              entry,
              total: page.total || 1,
            });
          }
        } catch {
          // A failed track means the profile may be incomplete — count it and
          // surface it below rather than silently showing a partial profile.
          if (alive()) failed += 1;
        }
        done += 1;
        if (alive()) setStatus({ phase: 'scanning', done, total: tracks.length });
      });
      if (!alive()) return;

      if (found.length === 0) {
        if (failed > 0) {
          setStatus({
            phase: 'error',
            message: `Scan incomplete: ${failed} track${failed === 1 ? '' : 's'} failed (rate limited or server error). Please retry.`,
          });
          return;
        }
        setStatus({ phase: 'no-entries' });
        return;
      }

      // Phase 2 — the user's own entry was already fetched in phase 1, so only
      // the world record still needs a request. Bounded concurrency.
      setStatus({ phase: 'enriching', found: found.length });
      const entries: UserTrackEntry[] = [];
      let enrichFailed = 0;

      await mapLimit(found, PHASE2_CONCURRENCY, async (f) => {
        if (!alive()) return;
        try {
          const wr = await fetchLeaderboard(
            { trackId: f.trackId, skip: 0, amount: 1, onlyVerified: true },
            { signal }
          ).catch(() => null);
          if (!alive()) return;
          const full = f.entry;
          const position = full.position ?? 0;
          const wrTime = wr?.entries[0]?.frames ?? null;
          const total = f.total || 1;
          // The conventional racing gap divides by the WR time, not the user's.
          const wrPercentGap =
            wrTime !== null && wrTime > 0 && full.frames > 0
              ? ((full.frames - wrTime) / wrTime) * 100
              : undefined;
          entries.push({
            ...full,
            trackId: f.trackId,
            trackName: f.trackName,
            trackGroup: f.trackGroup,
            position,
            rank: position,
            percent: (position / total) * 100,
            wrTime: wrTime ?? undefined,
            wrTimeGap: wrTime !== null ? full.frames - wrTime : undefined,
            wrPercentGap,
          });
        } catch {
          // Could not load this track's details; count it for the partial flag.
          if (alive()) enrichFailed += 1;
        }
      });
      if (!alive()) return;

      if (entries.length === 0) {
        setStatus({
          phase: 'error',
          message: `Scan incomplete: no track details could be loaded (${enrichFailed} failed). Please retry.`,
        });
        return;
      }

      entries.sort((a, b) => a.trackName.localeCompare(b.trackName));
      // Deterministic nickname: take it from the first entry (by track name)
      // that has one, so it never depends on which request resolved first.
      const nickname = entries.find((e) => e.nickname)?.nickname ?? null;
      const totalFailed = failed + enrichFailed;
      setStatus({
        phase: 'done',
        nickname,
        entries,
        ...(totalFailed > 0 ? { partial: true, failed: totalFailed } : {}),
      });
    },
    [abortCurrent]
  );

  const reset = useCallback(() => {
    abortCurrent();
    runId.current += 1;
    setStatus({ phase: 'idle' });
  }, [abortCurrent]);

  return { status, scan, reset };
}
