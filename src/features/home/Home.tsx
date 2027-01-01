import { useNavigate } from 'react-router-dom';
import {
  Users, Settings, ExternalLink, Swords, Trophy, CalendarDays, BarChart2, ArrowRight,
} from 'lucide-react';
import Navigation from '@/components/Navigation';
import { PageShell, Panel, StatTile } from '@/components/shell';
import { Freshness } from '@/components/ui/freshness';
import { ErrorNote } from '@/components/ui/error-note';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { formatTimestamp } from '@/components/Freshness';
import { useStatus } from '@/lib/query';

const FEATURES = [
  {
    title: 'Track of the Week',
    description: 'This week’s community spotlight: live leaderboard, cover art, and a countdown to rotation.',
    icon: CalendarDays,
    path: '/totw',
  },
  {
    title: 'User Statistics',
    description: 'Full per-player breakdown: ranks, WR gaps, medals and percentiles across every track.',
    icon: Users,
    path: '/user',
  },
  {
    title: 'Compare Players',
    description: 'Head-to-head on every shared track, with per-track deltas and a winner for each.',
    icon: Swords,
    path: '/compare',
  },
  {
    title: 'World Records',
    description: 'Every verified world record across official, community and Track of the Week, in one table.',
    icon: Trophy,
    path: '/wr',
  },
  {
    title: 'Leaderboards',
    description: 'Browse any track’s full leaderboard with pagination, verified filters and ghost playback.',
    icon: BarChart2,
    path: '/leaderboard',
  },
  {
    title: 'Utils',
    description: 'Find a User ID from a token or a rank, decode car colors, and more.',
    icon: Settings,
    path: '/utils',
  },
];

/**
 * The "Database" panel.
 *
 * Reads `/status` through TanStack Query and always renders one of four states
 * — loading, error (with retry), empty, or the counts — so the panel never
 * silently disappears when the fetch fails (its previous behaviour).
 */
const DatabasePanel = () => {
  const { data: status, isPending, isError, refetch } = useStatus();
  const hasStats = !!status && typeof status.users === 'number';

  return (
    <Panel className="mt-10 p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-game text-base font-bold uppercase tracking-wider text-white">Database</h2>
        {isPending ? <Spinner /> : hasStats ? <Freshness date={status?.last_fresh_run} /> : null}
      </div>

      {isPending && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-busy="true">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="border border-white/10 p-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-2.5 h-6 w-16" />
            </div>
          ))}
        </div>
      )}

      {isError && (
        <ErrorNote className="flex flex-wrap items-center justify-between gap-3">
          <span>Couldn’t load database statistics.</span>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center border-2 border-white/25 px-3 py-1.5 text-[13px] font-semibold uppercase tracking-wide text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
          >
            Retry
          </button>
        </ErrorNote>
      )}

      {!isPending && !isError && !hasStats && (
        <p className="text-base text-zinc-400">Database statistics aren’t available yet.</p>
      )}

      {status && typeof status.users === 'number' && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <StatTile label="Players cataloged" value={status.users.toLocaleString()} />
            <StatTile label="Best times stored" value={(status.results ?? 0).toLocaleString()} />
            <StatTile label="WR records" value={(status.wr_history ?? 0).toLocaleString()} />
            <StatTile label="Daily snapshots" value={(status.snapshots ?? 0).toLocaleString()} />
            <StatTile label="TOTW archived" value={(status.totw_archive ?? 0).toLocaleString()} />
          </div>
          {status.last_backfill_run && (
            <p className="mt-3 text-timestamp">
              Long-tail backfill last ran {formatTimestamp(status.last_backfill_run)}
            </p>
          )}
        </>
      )}
    </Panel>
  );
};

const Home = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#212b58] text-white">
      <Navigation />
      <PageShell>
        {/* Hero */}
        <div className="mb-12 text-center">
          <h1 className="font-game text-4xl font-bold uppercase tracking-wide sm:text-5xl">
            <span className="text-white">Poly</span>
            <span className="text-[#7f9cf5]">Stats</span>
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-zinc-400 sm:text-base">
            Deep statistics for{' '}
            <a
              href="https://www.kodub.com/apps/polytrack"
              target="_blank"
              rel="noopener noreferrer"
              className="text-purple-300 underline-offset-2 hover:underline"
            >
              PolyTrack
            </a>{' '}
            : player profiles, world records, Track of the Week and head-to-head
            comparisons, powered by the live leaderboards.
          </p>
        </div>

        {/* Feature grid */}
        <div className="pt-enter grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ title, description, icon: Icon, path }) => (
            <button
              key={path}
              onClick={() => navigate(path)}
              className="group border border-white/10 bg-[#212b58] p-5 text-left backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:border-white/25 hover:bg-[rgba(28,28,62,0.7)]"
            >
              <div className="mb-3 inline-flex bg-[#1a2450] p-2.5 text-[#bed8f7]">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="flex items-center gap-1.5 font-semibold">
                {title}
                <ArrowRight className="h-3.5 w-3.5 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-purple-300" />
              </h3>
              <p className="mt-1.5 text-base leading-relaxed text-zinc-400">{description}</p>
            </button>
          ))}
        </div>

        <DatabasePanel />

        <Panel className="mt-6 flex flex-col items-center justify-between gap-3 p-4 text-[15px] text-zinc-400 sm:flex-row">
          <span>Data: vps.kodub.com v6 API · game 0.6.3</span>
          <a
            href="https://www.kodub.com/apps/polytrack"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-purple-300 hover:underline"
          >
            Play PolyTrack <ExternalLink className="h-3 w-3" />
          </a>
        </Panel>
      </PageShell>
    </div>
  );
};

export default Home;
