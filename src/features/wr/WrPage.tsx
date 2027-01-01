import { useEffect, useMemo, useState } from 'react';
import Navigation from '@/components/Navigation';
import { PageShell, PageTitle, Panel, Spinner, ErrorNote } from '@/components/shell';
import { Freshness, useDataStatus } from '@/components/Freshness';
import { LeaderboardTable } from '@/features/leaderboard/LeaderboardTable';
import { Chip } from '@/components/ui-system';
import { type LeaderboardEntry } from '@/lib/polytrack';
import { OFFICIAL_TRACKS, COMMUNITY_TRACKS, type TrackInfo } from '@/lib/tracks';
import { getTrackCatalog } from '@/lib/liveTracks';
import { useTotw, useWorldRecords } from '@/lib/query';

interface WrRow extends LeaderboardEntry {
  trackName: string;
  trackGroup: 'official' | 'community' | 'totw';
}

type GroupedTrack = TrackInfo & { group: 'official' | 'community' | 'totw' };

/** Embedded catalog, tagged with the group the page filters by. */
const EMBEDDED_GROUPED: GroupedTrack[] = [
  ...OFFICIAL_TRACKS.map((t) => ({ ...t, group: 'official' as const })),
  ...COMMUNITY_TRACKS.map((t) => ({ ...t, group: 'community' as const })),
];

const WrPage = () => {
  const dataStatus = useDataStatus();
  const [filter, setFilter] = useState<'all' | 'official' | 'community' | 'totw'>('all');
  const [catalogTracks, setCatalogTracks] = useState<GroupedTrack[]>(EMBEDDED_GROUPED);
  const { data: totw } = useTotw();

  // The live catalog may contain newer tracks than the embedded list.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { tracks: live } = await getTrackCatalog();
        const known = new Set(EMBEDDED_GROUPED.map((t) => t.id));
        const merged = [...EMBEDDED_GROUPED];
        for (const t of live) {
          if (!known.has(t.id)) merged.push({ ...t, group: 'community' });
        }
        if (!cancelled) setCatalogTracks(merged);
      } catch {
        // embedded list still works
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const tracks = useMemo<GroupedTrack[]>(
    () =>
      totw
        ? [
            { name: `Track of the Week: ${totw.name}`, id: totw.trackId, group: 'totw' as const },
            ...catalogTracks,
          ]
        : catalogTracks,
    [totw, catalogTracks]
  );

  const trackIds = useMemo(() => tracks.map((t) => t.id), [tracks]);

  // One cached query per track: TanStack dedupes and cancels for us, shares the
  // cache with the TOTW page's WR tile, and keeps a single failing track from
  // sinking the rest.
  const { results } = useWorldRecords(trackIds);

  const total = trackIds.length;
  const settled = results.filter((r) => r.status !== 'pending').length;
  const loading = settled < total;

  const rows: WrRow[] = [];
  tracks.forEach((t, i) => {
    const record = results[i]?.data;
    if (record) rows.push({ ...record, trackName: t.name, trackGroup: t.group });
  });
  rows.sort((a, b) => a.trackName.localeCompare(b.trackName));

  const visible = rows.filter((r) => filter === 'all' || r.trackGroup === filter);
  const missing = results.filter((r) => r.status !== 'pending' && !r.data).length;
  const allErrored = results.length > 0 && results.every((r) => r.isError);

  return (
    <div>
      <Navigation />
      <PageShell>
        <PageTitle
          title="World Records"
          subtitle="The verified world record on every track: official, community, and the current Track of the Week."
        />
        <Freshness date={dataStatus?.last_fresh_run} />

        {loading && (
          <Panel className="px-6 py-6 text-center">
            <Spinner className="h-6 w-6" />
            <p className="mt-3 text-base text-zinc-400">
              Loaded {settled} of {total} tracks…
            </p>
          </Panel>
        )}
        {!loading && allErrored && <ErrorNote>Failed to load world records.</ErrorNote>}

        {!loading && !allErrored && (
          <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-white/8 px-4 py-3">
              {(['all', 'official', 'community', 'totw'] as const).map((f) => (
                <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
                  {f === 'totw' ? 'Track of the Week' : f}
                </Chip>
              ))}
              <span className="ml-auto text-[15px] text-zinc-400">
                {visible.length} tracks{missing > 0 ? ` · ${missing} with no verified time` : ''}
              </span>
            </div>
            <LeaderboardTable rows={visible.map((r) => ({ ...r, subtitle: r.trackName, subtitleSeason: true }))} showMedal emptyLabel="No records loaded." />
          </Panel>
        )}
      </PageShell>
    </div>
  );
};

export default WrPage;
