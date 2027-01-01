/**
 * Leaderboard — browse a track's leaderboard and look up a single player.
 *
 * Server state lives in TanStack Query: the paginated board and the player's
 * own entry are two cached queries. The QueryClient owns retry (429/5xx,
 * honouring `Retry-After`) and cancellation, so this file holds no fetch loop,
 * no "already loading" guard and no manual loading flags.
 *
 * The searched player is located with the API's exact `userTokenHash` lookup
 * (the same mechanism as `useUserStats`), never by re-deriving their index —
 * a board that shifts under them must not flip a found player to "not found".
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  Search,
  Trophy,
  User,
  Circle,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  List,
  Keyboard,
} from 'lucide-react';

import Navigation from '@/components/Navigation';
import { PageShell, PageTitle, Panel, Spinner, ErrorNote, MedalBadge, StatTile } from '@/components/shell';
import { SectionHeader } from '@/components/ui/section-header';
import { TextField } from '@/components/ui/text-field';
import { Chip } from '@/components/ui/chip';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { OFFICIAL_TRACKS, COMMUNITY_TRACKS } from '@/lib/tracks';
import {
  fetchLeaderboard,
  buildRecordingsUrl,
  fetchWithRetry,
  HttpError,
  sha256Hex,
  API_VERSION,
  formatTime,
  type LeaderboardEntry,
} from '@/lib/polytrack';
import { queryKeys } from '@/lib/query/keys';
import { getMedal, getRankMedal } from '@/lib/stats';

const AMOUNT = 10; // Page size.
const PREDEFINED_TRACKS = [...OFFICIAL_TRACKS, ...COMMUNITY_TRACKS];

type InputType = 'userid' | 'usertoken' | 'rank';

const INPUT_LABEL: Record<InputType, string> = {
  userid: 'User ID',
  usertoken: 'User Token',
  rank: 'Rank',
};

/** A row enriched with the rank and percentile the API does not send. */
interface Row extends LeaderboardEntry {
  rank: number;
  percent?: number;
}

function VerifiedMark({ state }: { state: number | undefined }) {
  if (state === 1) {
    return (
      <span className="inline-flex items-center gap-1 text-emerald-400" title="Verified">
        <CheckCircle className="h-4 w-4" /> verified
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-zinc-400" title="Unverified">
      <Circle className="h-4 w-4" /> unverified
    </span>
  );
}

/**
 * Car colours — four square swatches.
 *
 * Each swatch is a real <button> with its hex as the accessible name, wrapped
 * in the one canonical Tooltip primitive. Radix owns every tooltip id, so no
 * two elements on the page ever share one.
 */
function CarColors({ value, onCopy }: { value: string; onCopy: (text: string) => void }) {
  const colors = value ? value.match(/.{1,6}/g) : null;
  if (!value) return <span className="text-zinc-400">No Color Data</span>;
  if (!colors) return <span className="text-zinc-400">Invalid Color Data</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {colors.map((c, i) => {
        const hex = `#${c.padEnd(6, '0')}`;
        return (
          <Tooltip key={i}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={hex}
                onClick={() => onCopy(hex)}
                className="h-4 w-4 border border-white/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
                style={{ backgroundColor: hex }}
              />
            </TooltipTrigger>
            <TooltipContent>{hex}</TooltipContent>
          </Tooltip>
        );
      })}
      <button
        type="button"
        aria-label="Copy car colors"
        onClick={() => onCopy(value)}
        className="inline-flex h-4 items-center text-zinc-400 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
      >
        <Copy className="h-3 w-3" />
      </button>
    </span>
  );
}

/**
 * Ghost-playback recording cell.
 *
 * The `recordings` endpoint hands back one serialised replay per entry id. This
 * shows it (truncated) beside a square, flat copy control — the shared
 * `CopyButton`, so the copy behaviour and its confirmation stay in one place.
 * A missing recording (empty page, fetch failure, id not in the response) shows
 * "No Data" rather than an empty cell, and never throws.
 */
function RecordingCell({ value }: { value: string | null }) {
  if (!value) return <span className="text-zinc-400">No Data</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span className="truncate font-mono text-[13px] text-blue-300">{value}</span>
      <CopyButton
        text={value}
        label="recording data"
        aria-label="Copy recording data"
        title="Copy Recording Data"
        className="shrink-0 text-zinc-400 transition-colors hover:text-white"
      >
        <Copy className="h-3 w-3" />
      </CopyButton>
    </span>
  );
}

const Leaderboard = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  // --- Form state (seeded from the URL so a shared link opens ready to re-run) ---
  const [userInputType, setUserInputType] = useState<InputType>('userid');
  const [userInput, setUserInput] = useState(() => searchParams.get('userId') ?? '');
  const [trackIdInput, setTrackIdInput] = useState(() => searchParams.get('trackId') ?? '');
  const [isOtherTrack, setIsOtherTrack] = useState(() => {
    const t = searchParams.get('trackId');
    return t ? !PREDEFINED_TRACKS.some((x) => x.id === t) : false;
  });
  const [formOnlyVerified, setFormOnlyVerified] = useState(
    () => (searchParams.get('verified') ?? 'true') !== 'false'
  );

  const [page, setPage] = useState(1);
  const [goToPos, setGoToPos] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // --- Applied query (the URL is the single source of truth) ---
  const applied = useMemo(() => {
    const userId = searchParams.get('userId') ?? '';
    const trackId = searchParams.get('trackId') ?? '';
    const onlyVerified = (searchParams.get('verified') ?? 'true') !== 'false';
    return userId && trackId ? { userId, trackId, onlyVerified } : null;
  }, [searchParams]);

  const skip = (page - 1) * AMOUNT;

  // The paginated board. `keepPreviousData` keeps the current rows mounted while
  // the next page loads, so paginating never collapses the table.
  const listQuery = useQuery({
    queryKey: applied
      ? queryKeys.leaderboard({
          trackId: applied.trackId,
          skip,
          amount: AMOUNT,
          onlyVerified: applied.onlyVerified,
        })
      : (['leaderboard', 'idle'] as const),
    queryFn: ({ signal }) => {
      const a = applied!;
      return fetchLeaderboard(
        { trackId: a.trackId, skip, amount: AMOUNT, onlyVerified: a.onlyVerified },
        { signal, attempts: 1 }
      );
    },
    enabled: Boolean(applied),
    placeholderData: keepPreviousData,
  });

  // The player's own entry, located by the exact userTokenHash lookup. The key
  // is extended with the hash so two players never share a cached `userEntry`.
  const userQuery = useQuery({
    queryKey: applied
      ? ([
          ...queryKeys.leaderboard({
            trackId: applied.trackId,
            skip: 0,
            amount: 1,
            onlyVerified: applied.onlyVerified,
          }),
          applied.userId,
        ] as const)
      : (['leaderboard-user', 'idle'] as const),
    queryFn: async ({ signal }) => {
      const a = applied!;
      // The API's exact `userTokenHash` lookup returns only the user's
      // position/frames/verified state — NOT their name, id or car colours.
      // Read the full row at the user's own position and merge it in, so the
      // "Your Stats" card shows the real name/colours instead of
      // "Name Unavailable" / "No Color Data" (the two-step fetch the original
      // page did). A board that shifted under the user must not flip them to
      // "not found", so the row is only merged when it is still theirs.
      const lookup = await fetchLeaderboard(
        {
          trackId: a.trackId,
          skip: 0,
          amount: 1,
          onlyVerified: a.onlyVerified,
          userTokenHash: a.userId,
        },
        { signal, attempts: 1 }
      );
      const minimal = lookup.userEntry;
      if (!minimal || typeof minimal.position !== 'number') return lookup;
      try {
        const atPosition = await fetchLeaderboard(
          {
            trackId: a.trackId,
            skip: Math.max(0, minimal.position - 1),
            amount: 1,
            onlyVerified: a.onlyVerified,
            userTokenHash: a.userId,
          },
          { signal, attempts: 1 }
        );
        const full = atPosition.entries[0];
        if (full && full.userId === a.userId) {
          return { ...lookup, userEntry: { ...full, position: minimal.position } };
        }
      } catch {
        // Enrichment is best-effort; the minimal lookup still drives the card.
      }
      return lookup;
    },
    enabled: Boolean(applied),
  });

  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / AMOUNT));

  const rows: Row[] = useMemo(() => {
    const data = listQuery.data;
    if (!data) return [];
    return data.entries.map((e, i) => {
      const rank = typeof e.position === 'number' ? e.position : skip + i + 1;
      return { ...e, rank, percent: data.total > 0 ? (rank / data.total) * 100 : undefined };
    });
  }, [listQuery.data, skip]);

  const userEntry = userQuery.data?.userEntry ?? null;
  const userTotal = userQuery.data?.total ?? 0;
  const userRank = userEntry && typeof userEntry.position === 'number' ? userEntry.position : undefined;
  const userPercent =
    userTotal > 0 && userRank !== undefined ? (userRank / userTotal) * 100 : undefined;

  // Ghost-playback recordings for every entry on screen, plus the user's own
  // entry so their card can show one too. One cached query per id-set: the key
  // is the joined ids, so paging back to a seen page is served from cache and
  // two tabs never share a stale payload. The recordings endpoint returns one
  // object per requested id, in order, so the response is zipped back onto the
  // ids to give an id → recording lookup.
  const recordingIds = useMemo(() => {
    const ids = rows.map((r) => r.id);
    const selfId = userEntry?.id;
    if (typeof selfId === 'number' && !ids.includes(selfId)) ids.push(selfId);
    return ids;
  }, [rows, userEntry]);

  const recordingIdsKey = recordingIds.join(',');

  const recordingsQuery = useQuery({
    queryKey: ['recordings', recordingIdsKey] as const,
    queryFn: async ({ signal }) => {
      const ids = recordingIdsKey ? recordingIdsKey.split(',').map(Number) : [];
      const response = await fetchWithRetry(
        buildRecordingsUrl(ids),
        {},
        { signal, attempts: 1 }
      );
      if (!response.ok) throw new HttpError(response.status, 'Recordings request');
      const raw = (await response.json()) as ({ recording?: string } | null)[] | null;
      const map: Record<number, string | null> = {};
      ids.forEach((id, i) => {
        map[id] = raw?.[i]?.recording ?? null;
      });
      return map;
    },
    enabled: recordingIdsKey.length > 0,
  });

  // A failed or absent recordings fetch is not an error the user needs to see —
  // the cell just reads "No Data".
  const recordingFor = (id: number | undefined): string | null =>
    (typeof id === 'number' ? recordingsQuery.data?.[id] : null) ?? null;

  // --- Actions ---

  const copyToClipboard = useCallback((text: string) => {
    if (!navigator.clipboard) {
      console.warn('Clipboard API is not available in this context.');
      return;
    }
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedText(text);
        if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
        copyTimeoutRef.current = setTimeout(() => setCopiedText(null), 2000);
      })
      .catch((err) => console.error('Failed to copy: ', err));
  }, []);

  const runSearch = useCallback(async () => {
    const raw = userInput.trim();
    if (!raw) {
      setError(`Please enter a value for ${INPUT_LABEL[userInputType]}.`);
      return;
    }
    if (!trackIdInput) {
      setError('Please select or enter a Track ID.');
      return;
    }
    setError(null);

    let userId = raw;
    if (userInputType === 'usertoken') {
      try {
        userId = await sha256Hex(raw);
      } catch {
        setError('Failed to hash user token.');
        return;
      }
    } else if (userInputType === 'rank') {
      const rank = parseInt(raw, 10);
      if (!Number.isFinite(rank) || rank < 1) {
        setError('Please enter a valid positive number for Rank.');
        return;
      }
      // A rank IS an index, so resolving it to a user id is a positional read.
      // From there the player is always fetched by the exact userTokenHash.
      setResolving(true);
      try {
        const data = await fetchLeaderboard({
          trackId: trackIdInput,
          skip: rank - 1,
          amount: 1,
          onlyVerified: formOnlyVerified,
        });
        const found = data.entries[0];
        if (!found) {
          setError(`No user found at rank ${rank} on this track.`);
          return;
        }
        userId = found.userId;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch user by rank.');
        return;
      } finally {
        setResolving(false);
      }
    }

    const params = new URLSearchParams();
    params.set('userId', userId);
    params.set('trackId', trackIdInput);
    params.set('verified', String(formOnlyVerified));
    setPage(1);
    setSearchParams(params);
  }, [userInput, userInputType, trackIdInput, formOnlyVerified, setSearchParams]);

  // Pagination has no loading guard: a repeated click just sets the page again,
  // which is benign. There is nothing to race.
  const goToPage = useCallback(
    (target: number) => {
      setPage(Math.min(Math.max(1, target), totalPages));
    },
    [totalPages]
  );

  const handleGoToPosition = useCallback(() => {
    const pos = parseInt(goToPos, 10);
    if (!Number.isFinite(pos) || pos < 1 || pos > total) {
      setError(`Invalid position. Please enter a number between 1 and ${total || 'N/A'}.`);
      return;
    }
    setError(null);
    goToPage(Math.ceil(pos / AMOUNT));
    setGoToPos('');
  }, [goToPos, total, goToPage]);

  const inputPlaceholder = INPUT_LABEL[userInputType];

  return (
    <div>
      <Navigation />
      <PageShell>
        <TooltipProvider delayDuration={100}>
          <PageTitle
            title="Leaderboard"
            subtitle="Search a track's leaderboard by User ID, User Token or Rank."
          />

          {/* Search form */}
          <Panel className="overflow-hidden">
            <SectionHeader>Leaderboard Search</SectionHeader>
            <div className="space-y-4 p-4 sm:p-5">
              {/* Input type */}
              <div className="flex flex-wrap gap-2">
                {(['userid', 'usertoken', 'rank'] as const).map((t) => (
                  <Chip
                    key={t}
                    active={userInputType === t}
                    onClick={() => {
                      setUserInputType(t);
                      setUserInput('');
                      setError(null);
                    }}
                  >
                    {INPUT_LABEL[t]}
                  </Chip>
                ))}
              </div>

              {/* Value */}
              <TextField
                value={userInput}
                onChange={setUserInput}
                placeholder={inputPlaceholder}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void runSearch();
                }}
                className="w-full"
              />

              {/* Track */}
              {isOtherTrack ? (
                <div className="flex items-center gap-2">
                  <TextField
                    value={trackIdInput}
                    onChange={setTrackIdInput}
                    placeholder="Enter Track ID"
                    className="flex-1"
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Select from predefined tracks"
                    title="Select from predefined tracks"
                    onClick={() => {
                      setIsOtherTrack(false);
                      setTrackIdInput('');
                    }}
                  >
                    <List className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Select
                    value={trackIdInput || ''}
                    onValueChange={(value) => {
                      if (value === 'other') {
                        setIsOtherTrack(true);
                        setTrackIdInput('');
                      } else {
                        setTrackIdInput(value);
                      }
                    }}
                  >
                    <SelectTrigger className="flex-1" aria-label="Track">
                      <SelectValue placeholder="Select Track" />
                    </SelectTrigger>
                    <SelectContent>
                      {PREDEFINED_TRACKS.map((track) => (
                        <SelectItem key={track.id} value={track.id}>
                          {track.name}
                        </SelectItem>
                      ))}
                      <SelectItem value="other">Other…</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Enter track ID manually"
                    title="Enter track ID manually"
                    onClick={() => {
                      setIsOtherTrack(true);
                      setTrackIdInput('');
                    }}
                  >
                    <Keyboard className="h-4 w-4" />
                  </Button>
                </div>
              )}

              {/* Only verified */}
              <div className="flex items-center gap-2">
                <Switch
                  id="verified-toggle"
                  checked={formOnlyVerified}
                  onCheckedChange={setFormOnlyVerified}
                />
                <Label htmlFor="verified-toggle">Only Verified</Label>
              </div>

              <Button
                onClick={() => void runSearch()}
                disabled={resolving}
                className="w-full"
              >
                {resolving ? (
                  <>
                    <Spinner className="h-4 w-4" /> Loading…
                  </>
                ) : (
                  <>
                    <Search className="h-4 w-4" /> Search
                  </>
                )}
              </Button>
            </div>
          </Panel>

          {/* Input validation error */}
          {error && <ErrorNote className="mt-4">{error}</ErrorNote>}

          {/* Results */}
          {applied && (
            <div className="mt-6 space-y-6">
              {/* Your Stats */}
              <Panel className="overflow-hidden">
                <SectionHeader>Your Stats</SectionHeader>
                <div className="p-4 sm:p-5">
                  {userQuery.isPending ? (
                    <p className="flex items-center gap-2 text-base text-zinc-300">
                      <Spinner /> Loading your stats…
                    </p>
                  ) : userQuery.isError ? (
                    <p className="text-base text-red-300">
                      Could not load your stats: {userQuery.error instanceof Error ? userQuery.error.message : 'unknown error'}
                    </p>
                  ) : !userEntry ? (
                    <p className="text-base text-zinc-300">User not found on this track.</p>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <User className="h-5 w-5 text-purple-300" />
                        <h2 className="text-xl font-bold text-white">
                          {userEntry.name || 'Name Unavailable'}
                        </h2>
                        {(() => {
                          const rankMedal = getRankMedal(userRank);
                          const mineral = getMedal(userPercent);
                          return (
                            <>
                              {rankMedal && <MedalBadge {...rankMedal} size="sm" />}
                              {mineral && <MedalBadge {...mineral} size="sm" />}
                            </>
                          );
                        })()}
                      </div>
                      <p className="mt-1 text-2xl font-semibold tabular-nums text-violet-200">
                        {formatTime(userEntry.frames)}
                      </p>

                      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <StatTile label="Rank" value={userRank ?? 'N/A'} />
                        <StatTile
                          label="Top"
                          value={userPercent !== undefined ? `${userPercent.toFixed(4)}%` : 'N/A'}
                        />
                        <StatTile label="Frames" value={userEntry.frames} />
                        <StatTile label="Verified" value={<VerifiedMark state={userEntry.verifiedState} />} />
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-3 text-[15px] text-zinc-300">
                        <span className="flex items-center gap-2">
                          <span className="font-semibold text-zinc-400">User ID:</span>
                          <span className="break-all font-mono">{userEntry.userId}</span>
                          <button
                            type="button"
                            aria-label="Copy user ID"
                            title="Copy User ID"
                            onClick={() => copyToClipboard(userEntry.userId)}
                            className="text-zinc-400 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="font-semibold text-zinc-400">Car Colors:</span>
                          <CarColors value={userEntry.carColors} onCopy={copyToClipboard} />
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-3 text-[15px] text-zinc-300">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="font-semibold text-zinc-400">Recording:</span>
                          <RecordingCell value={recordingFor(userEntry.id)} />
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </Panel>

              {/* Board */}
              <Panel className="overflow-hidden">
                <SectionHeader>
                  <span className="flex items-center gap-2">
                    <Trophy className="h-4 w-4" />
                    Leaderboard
                    <span className="ml-1 text-[15px] font-normal normal-case text-zinc-400">
                      Total entries: {listQuery.isPending ? '…' : total.toLocaleString()}
                    </span>
                  </span>
                </SectionHeader>

                {listQuery.isError ? (
                  <div className="p-4">
                    <ErrorNote>
                      {listQuery.error instanceof Error
                        ? listQuery.error.message
                        : 'Failed to load the leaderboard.'}
                    </ErrorNote>
                  </div>
                ) : (
                  <>
                    <ul className="divide-y divide-white/10" aria-busy={listQuery.isFetching}>
                      {rows.map((row) => {
                        const isSelf = row.userId === applied.userId;
                        const rankMedal = getRankMedal(row.rank);
                        const mineral = getMedal(row.percent);
                        return (
                          <li
                            key={row.id}
                            className={cn(
                              'flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 transition-colors',
                              isSelf ? 'bg-purple-500/10' : 'hover:bg-white/[0.03]'
                            )}
                          >
                            <span className="flex w-16 shrink-0 items-center gap-2">
                              <span className="text-base font-bold tabular-nums text-zinc-300">
                                #{row.rank}
                              </span>
                              {rankMedal && <MedalBadge {...rankMedal} size="sm" />}
                            </span>

                            <span className="min-w-0 flex-1 truncate text-base font-medium text-white">
                              {row.name || 'Name Unavailable'}
                              {isSelf && (
                                <span className="ml-2 bg-purple-500/25 px-1.5 py-0.5 text-[13px] font-semibold uppercase text-purple-200">
                                  You
                                </span>
                              )}
                            </span>

                            <span className="font-mono text-base tabular-nums text-violet-200">
                              {formatTime(row.frames)}
                            </span>

                            <span className="flex items-center gap-1 text-[15px] text-zinc-400">
                              <span className="font-semibold text-zinc-500">Top</span>
                              <span className="tabular-nums">
                                {row.percent !== undefined ? `${row.percent.toFixed(4)}%` : 'N/A'}
                              </span>
                              {mineral && <MedalBadge {...mineral} size="sm" />}
                            </span>

                            <span className="text-[15px]">
                              <VerifiedMark state={row.verifiedState} />
                            </span>

                            <span className="flex items-center gap-2">
                              <CarColors value={row.carColors} onCopy={copyToClipboard} />
                            </span>

                            <span className="flex min-w-0 items-center gap-2 text-[13px] text-zinc-400">
                              <span className="font-semibold text-zinc-500">Recording:</span>
                              <RecordingCell value={recordingFor(row.id)} />
                            </span>

                            <span className="flex w-full items-center gap-2 text-[13px] text-zinc-500 sm:w-auto">
                              <span className="truncate font-mono">{row.userId}</span>
                              <button
                                type="button"
                                aria-label="Copy user ID"
                                title="Copy User ID"
                                onClick={() => copyToClipboard(row.userId)}
                                className="shrink-0 text-zinc-500 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                            </span>
                          </li>
                        );
                      })}
                    </ul>

                    {rows.length === 0 && !listQuery.isPending && (
                      <p className="px-4 py-6 text-center text-base text-zinc-400">
                        No entries on this page.
                      </p>
                    )}

                    {/* Pagination */}
                    <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 p-4">
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="First page"
                        onClick={() => goToPage(1)}
                        disabled={page === 1}
                      >
                        <ChevronsLeft className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Previous page"
                        onClick={() => goToPage(page - 1)}
                        disabled={page === 1}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <span className="px-1 text-[15px] text-zinc-300">
                        Page {page} of {totalPages}
                      </span>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Next page"
                        onClick={() => goToPage(page + 1)}
                        disabled={page >= totalPages}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Jump forward ten pages"
                        onClick={() => goToPage(page + 10)}
                        disabled={page + 10 > totalPages}
                      >
                        +10
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Last page"
                        onClick={() => goToPage(totalPages)}
                        disabled={page >= totalPages}
                      >
                        <ChevronsRight className="h-4 w-4" />
                      </Button>
                      {userRank !== undefined && (
                        <Button
                          variant="secondary"
                          onClick={() => goToPage(Math.ceil(userRank / AMOUNT))}
                        >
                          Go to your page ({Math.ceil(userRank / AMOUNT)})
                        </Button>
                      )}
                      <div className="flex items-center gap-2">
                        <TextField
                          value={goToPos}
                          onChange={setGoToPos}
                          placeholder="Go to pos."
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleGoToPosition();
                          }}
                          className="w-28"
                        />
                        <Button variant="secondary" onClick={handleGoToPosition}>
                          Go
                        </Button>
                      </div>
                    </div>
                  </>
                )}
              </Panel>
            </div>
          )}

          {/* Footer */}
          <footer className="mt-10 text-center text-[15px] text-zinc-400">
            <p>Game version: {API_VERSION}</p>
            <p>
              Play the game:{' '}
              <a
                href="https://www.kodub.com/apps/polytrack"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-300 underline underline-offset-4 hover:text-white"
              >
                Polytrack
              </a>
            </p>
          </footer>

          {copiedText && (
            <div
              role="status"
              className="pt-enter fixed bottom-4 left-1/2 z-50 -translate-x-1/2 border-2 border-white/25 bg-[#102052] px-4 py-3 text-base text-white"
            >
              Copied: {copiedText}
            </div>
          )}
        </TooltipProvider>
      </PageShell>
    </div>
  );
};

export default Leaderboard;
