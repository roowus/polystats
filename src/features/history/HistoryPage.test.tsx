import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HistoryPage from './HistoryPage';
import { getProxyUrl } from '@/lib/polytrack';

vi.mock('@/lib/polytrack', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/polytrack')>();
  return { ...actual, getProxyUrl: vi.fn() };
});

const H1 = '5803f9e963625804e3de3246d043dc7dde847aa32e991f7f7326b0453f1fa038';

function mockHistory(rows: unknown) {
  (getProxyUrl as ReturnType<typeof vi.fn>).mockReturnValue('https://worker.example/?url=');
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: unknown) => {
    const u = String(url);
    if (u.includes('/status')) {
      return new Response(JSON.stringify({ last_fresh_run: '2026-10-13T00:00:00Z', last_backfill_run: null }), { status: 200 });
    }
    return new Response(JSON.stringify({ history: rows }), { status: 200 });
  });
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe('HistoryPage', () => {
  it('renders progression rows with calculated improvements', async () => {
    mockHistory([
      { track_id: H1, player: 'pioneer', time_ms: 22329, set_at: '2026-03-10 15:48:59Z' },
      { track_id: H1, player: 'charger', time_ms: 22326, set_at: '2026-03-10 16:49:36Z' },
      { track_id: H1, player: 'solan', time_ms: 22063, set_at: '2026-10-12 13:17:26Z' },
    ]);
    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('solan').length).toBeGreaterThanOrEqual(1));
    // all players listed
    expect(screen.getAllByText('pioneer').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('charger').length).toBeGreaterThanOrEqual(1);
    // improvements: 3ms then 263ms
    expect(screen.getByText('−00:00.003')).toBeInTheDocument();
    expect(screen.getByText('−00:00.263')).toBeInTheDocument();
    expect(screen.getByText('first record')).toBeInTheDocument();
    // summary tiles
    expect(screen.getAllByText('00:22.063').length).toBeGreaterThanOrEqual(1); // current WR (tile + table row)
    expect(screen.getAllByText('3').length).toBeGreaterThanOrEqual(1); // record holders
  });

  it('shows an empty state when no history exists', async () => {
    mockHistory([]);
    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText(/No history recorded/i)).toBeInTheDocument());
  });

  it('requests history for the selected track through the worker', async () => {
    mockHistory([]);
    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );
    await waitFor(() => {
      const calls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));
      expect(calls.some((u) => u.includes(`/history?trackId=${H1}`))).toBe(true);
    });
  });

  it('normalises zone-less worker timestamps so "over N days" is a real span', async () => {
    // The worker returns `YYYY-MM-DD HH:MM:SSZ` (space separator, trailing Z).
    // A raw `new Date(set_at)` treats that inconsistently; parseTimestamp does not.
    mockHistory([
      { track_id: H1, player: 'pioneer', time_ms: 22329, set_at: '2026-03-10 15:48:59Z' },
      { track_id: H1, player: 'charger', time_ms: 22326, set_at: '2026-03-10 16:49:36Z' },
      { track_id: H1, player: 'solan', time_ms: 22063, set_at: '2026-10-12 13:17:26Z' },
    ]);
    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('solan').length).toBeGreaterThanOrEqual(1));
    // 2026-03-10 -> 2026-10-12 is 216 days; the tile must report that, not NaN.
    expect(screen.getByText(/over 216 days/)).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });

  it('never renders NaN when a timestamp cannot be parsed', async () => {
    mockHistory([
      { track_id: H1, player: 'pioneer', time_ms: 22329, set_at: 'not-a-timestamp' },
      { track_id: H1, player: 'charger', time_ms: 22063, set_at: 'still-not-a-timestamp' },
    ]);
    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('pioneer').length).toBeGreaterThanOrEqual(1));
    // Unparseable dates must degrade to a stated fallback, never "over NaN days".
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
    expect(screen.getByText(/span unknown/i)).toBeInTheDocument();
  });

  it('renders the progression chart for zone-less worker timestamps', async () => {
    mockHistory([
      { track_id: H1, player: 'pioneer', time_ms: 22329, set_at: '2026-03-10 15:48:59Z' },
      { track_id: H1, player: 'charger', time_ms: 22326, set_at: '2026-03-10 16:49:36Z' },
      { track_id: H1, player: 'solan', time_ms: 22063, set_at: '2026-10-12 13:17:26Z' },
    ]);
    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    // A mis-parsed date drops every point and the chart silently disappears.
    await waitFor(() =>
      expect(screen.getByRole('img', { name: /progression chart/i })).toBeInTheDocument()
    );
  });

  it('renders the improvements count from the record chain', async () => {
    mockHistory([
      { track_id: H1, player: 'pioneer', time_ms: 22329, set_at: '2026-03-10 15:48:59Z' },
      { track_id: H1, player: 'charger', time_ms: 22326, set_at: '2026-03-10 16:49:36Z' },
      { track_id: H1, player: 'solan', time_ms: 22063, set_at: '2026-10-12 13:17:26Z' },
    ]);
    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('solan').length).toBeGreaterThanOrEqual(1));
    // Two faster times after the first record.
    expect(screen.getByText(/2 improvements/)).toBeInTheDocument();
  });
});
