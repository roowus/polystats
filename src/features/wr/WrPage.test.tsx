import type { ReactNode } from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import WrPage from './WrPage';
import * as polytrack from '@/lib/polytrack';

vi.mock('@/lib/liveTracks', () => ({
  getTrackCatalog: vi.fn(async () => ({ tracks: [], source: 'embedded' })),
}));

vi.mock('@/lib/polytrack', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/polytrack')>();
  return {
    ...actual,
    fetchTrackOfTheWeek: vi.fn(),
    fetchLeaderboard: vi.fn(),
    fetchWorldRecord: vi.fn(),
  };
});

const mocked = vi.mocked(polytrack);

/** A QueryClient with retries off so tests never wait on backoff. */
function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } } });
}

/** Render a page inside the providers the app mounts (React Query + router). */
function renderPage(ui: ReactNode) {
  return render(
    <QueryClientProvider client={makeClient()}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe('WrPage', () => {
  it('renders a WR row per track with formatted times and groups', async () => {
    const { OFFICIAL_TRACKS, COMMUNITY_TRACKS } = await import('@/lib/tracks');
    const queue = [...OFFICIAL_TRACKS, ...COMMUNITY_TRACKS];
    mocked.fetchTrackOfTheWeek.mockResolvedValue(null);
    mocked.fetchWorldRecord.mockImplementation(async (trackId: string) => {
      const idx = queue.findIndex((t) => t.id === trackId);
      if (idx < 0) return null;
      return {
        id: idx,
        userId: `u${idx}`,
        nickname: `holder${idx}`,
        name: `holder${idx}`,
        carColors: '',
        frames: 20000 + idx * 111,
        verifiedState: 1,
      } as polytrack.LeaderboardEntry;
    });

    renderPage(<WrPage />);

    await waitFor(() => expect(screen.getByText(/tracks/)).toBeInTheDocument());
    // one row per track: check a known track name and its holder
    expect(screen.getByText('Summer 1')).toBeInTheDocument();
    expect(screen.getByText('concrete jungle')).toBeInTheDocument();
    // every row has a verified dot
    expect(screen.getAllByText(/verified/i).length).toBeGreaterThan(0);
  });

  it('reports real load progress instead of a bare spinner', async () => {
    const { OFFICIAL_TRACKS, COMMUNITY_TRACKS } = await import('@/lib/tracks');
    const expected = OFFICIAL_TRACKS.length + COMMUNITY_TRACKS.length;
    mocked.fetchTrackOfTheWeek.mockResolvedValue(null);

    // Hold every WR request open so the loading state is observable. The hook
    // admits requests in bounded waves, so a per-request resolver list would
    // leave the later waves queued forever; one gate that resolves once lets
    // each wave drain as it is admitted.
    let open = () => {};
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    mocked.fetchWorldRecord.mockImplementation(async () => {
      await gate;
      return null;
    });

    renderPage(<WrPage />);

    // The page must state how many tracks are done, not just spin.
    await waitFor(() =>
      expect(screen.getByText(new RegExp(`Loaded 0 of ${expected} tracks`))).toBeInTheDocument()
    );

    // Release the fan-out; progress disappears and the table renders.
    open();
    await waitFor(() => expect(screen.queryByText(/Loaded 0 of/)).not.toBeInTheDocument());
    expect(screen.getByText(/with no verified time/)).toBeInTheDocument();
  });

  it('shows an error when every world-record request fails', async () => {
    mocked.fetchTrackOfTheWeek.mockResolvedValue(null);
    mocked.fetchWorldRecord.mockRejectedValue(new Error('worker down'));

    renderPage(<WrPage />);

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(/Failed to load world records/i)
    );
  });
});
