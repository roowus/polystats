import type { ReactNode } from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TotwPage from './TotwPage';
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

const TOTW = {
  trackId: 'b'.repeat(64),
  name: 'Velvoire',
  author: 'Jurre',
  environment: 0,
  endTime: new Date(Date.now() + 86400000).toISOString(),
  thumbnailUrl: 'https://vps.kodub.com/x.png',
  coverUrl: 'https://vps.kodub.com/cover.png',
};

function boardEntry(n: number, frames: number, nickname: string) {
  return {
    id: n,
    userId: `u${n}`,
    nickname,
    name: nickname,
    carColors: '',
    frames,
    verifiedState: n === 1 ? 1 : 0,
    position: n,
  };
}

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

describe('TotwPage', () => {
  it('renders track info, countdown and the leaderboard', async () => {
    mocked.fetchTrackOfTheWeek.mockResolvedValue(TOTW);
    mocked.fetchLeaderboard.mockResolvedValue({
      total: 306,
      entries: [boardEntry(1, 127975, 'Jake'), boardEntry(2, 127982, 'hummus')],
      userEntry: null,
    });
    mocked.fetchWorldRecord.mockResolvedValue(null);

    renderPage(<TotwPage />);

    await waitFor(() => expect(screen.getByText('Velvoire')).toBeInTheDocument());
    expect(screen.getByText(/by Jurre/)).toBeInTheDocument();
    expect(screen.getByText(/Summer environment/i)).toBeInTheDocument();
    expect(screen.getByText(/Rotates in/)).toBeInTheDocument();
    // leaderboard rows with formatted times (127975ms -> 02:07.975)
    expect(screen.getByText('02:07.975')).toBeInTheDocument();
    expect(screen.getAllByText('Jake').length).toBeGreaterThan(0);
    // entries count tile
    expect(screen.getByText('306')).toBeInTheDocument();
  });

  it('routes the cover image through the CORS proxy, not the raw game-API URL', async () => {
    localStorage.clear();
    mocked.fetchTrackOfTheWeek.mockResolvedValue(TOTW);
    mocked.fetchLeaderboard.mockResolvedValue({
      total: 1,
      entries: [boardEntry(1, 127975, 'Jake')],
      userEntry: null,
    });
    mocked.fetchWorldRecord.mockResolvedValue(null);

    renderPage(<TotwPage />);

    const cover = await screen.findByTestId('totw-cover');
    const src = cover.getAttribute('src') ?? '';

    // The raw vps.kodub.com URL is blocked by Origin in the browser
    // (ERR_BLOCKED_BY_ORB); the cover must go through the proxy instead.
    expect(src).not.toBe(TOTW.coverUrl);
    expect(src.startsWith(polytrack.DEFAULT_PROXY_URL)).toBe(true);
    // The proxied target is exactly the original cover URL.
    expect(decodeURIComponent(src.slice(polytrack.DEFAULT_PROXY_URL.length))).toBe(TOTW.coverUrl);
  });

  it('shows an error when no TOTW is available', async () => {
    mocked.fetchTrackOfTheWeek.mockResolvedValue(null);
    renderPage(<TotwPage />);
    await waitFor(() => expect(screen.getByText(/No Track of the Week available/i)).toBeInTheDocument());
  });

  it('labels the WR tile with the verified world record, not the fastest unverified entry', async () => {
    mocked.fetchTrackOfTheWeek.mockResolvedValue(TOTW);
    // The board's fastest entry is UNVERIFIED — it must not be presented as the WR.
    mocked.fetchLeaderboard.mockResolvedValue({
      total: 306,
      entries: [
        { ...boardEntry(1, 127975, 'Speedster'), verifiedState: 0 },
        boardEntry(2, 127982, 'hummus'),
      ],
      userEntry: null,
    });
    mocked.fetchWorldRecord.mockResolvedValue({
      id: 9,
      userId: 'v9',
      nickname: 'VerifiedGuy',
      name: 'VerifiedGuy',
      carColors: '',
      frames: 128500,
      verifiedState: 1,
    } as polytrack.LeaderboardEntry);

    renderPage(<TotwPage />);

    await waitFor(() => expect(screen.getByText('Velvoire')).toBeInTheDocument());
    // The verified WR is fetched (with onlyVerified: true, via the world-record query).
    await waitFor(() =>
      expect(mocked.fetchWorldRecord).toHaveBeenCalledWith(TOTW.trackId, expect.anything())
    );

    const wrTile = screen.getByText('WR', { selector: 'p' }).closest('[data-slot="panel"]') as HTMLElement;
    await waitFor(() => expect(within(wrTile).getByText('VerifiedGuy')).toBeInTheDocument());
    expect(within(wrTile).queryByText('Speedster')).not.toBeInTheDocument();
  });

  it('shows n/a for the WR tile when no verified time exists', async () => {
    mocked.fetchTrackOfTheWeek.mockResolvedValue(TOTW);
    mocked.fetchLeaderboard.mockResolvedValue({
      total: 2,
      entries: [{ ...boardEntry(1, 127975, 'Speedster'), verifiedState: 0 }],
      userEntry: null,
    });
    mocked.fetchWorldRecord.mockResolvedValue(null);

    renderPage(<TotwPage />);

    await waitFor(() => expect(screen.getByText('Velvoire')).toBeInTheDocument());
    const wrTile = screen.getByText('WR', { selector: 'p' }).closest('[data-slot="panel"]') as HTMLElement;
    await waitFor(() => expect(within(wrTile).getByText('n/a')).toBeInTheDocument());
    expect(within(wrTile).getByText(/no verified times/i)).toBeInTheDocument();
  });
});
