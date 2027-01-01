import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Home from './Home';
import { getProxyUrl } from '@/lib/polytrack';

vi.mock('@/lib/polytrack', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/polytrack')>();
  return { ...actual, getProxyUrl: vi.fn() };
});

/** Home reads /status through TanStack Query, so every render needs a provider. */
function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function renderHome() {
  return render(
    <Providers>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </Providers>
  );
}

function mockStatus(status: Record<string, unknown>) {
  (getProxyUrl as ReturnType<typeof vi.fn>).mockReturnValue('https://worker.example/?url=');
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: unknown) => {
    if (String(url).includes('/status')) {
      return new Response(JSON.stringify(status), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  });
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

describe('Home — database stats', () => {
  it('renders live database counts from /status', async () => {
    mockStatus({ users: 9701, results: 14050, wr_history: 409, snapshots: 900, totw_archive: 1, last_fresh_run: '2026-10-13T18:00:00Z' });
    renderHome();
    await waitFor(() => expect(screen.getByText('9,701')).toBeInTheDocument());
    expect(screen.getByText('14,050')).toBeInTheDocument();
    expect(screen.getByText('409')).toBeInTheDocument();
    expect(screen.getByText('900')).toBeInTheDocument();
    expect(screen.getByText('Players cataloged')).toBeInTheDocument();
    expect(screen.getByText('Database')).toBeInTheDocument();
  });

  it('renders feature cards for all sections', () => {
    mockStatus({});
    renderHome();
    // nav + feature cards both contain these labels
    expect(screen.getAllByText('Track of the Week').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Compare Players').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('World Records').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Leaderboards').length).toBeGreaterThanOrEqual(1);
  });

  it('hides the stats panel when the status fetch fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'));
    (getProxyUrl as ReturnType<typeof vi.fn>).mockReturnValue('https://worker.example/?url=');
    renderHome();
    await waitFor(() => {
      expect(screen.queryByText('Players cataloged')).not.toBeInTheDocument();
    });
    expect(screen.getAllByText('Track of the Week').length).toBeGreaterThanOrEqual(1); // page still works
  });

  // The panel used to vanish entirely on failure; it must now always render one
  // of loading / error / empty / data so it never silently disappears.
  it('shows a loading state before /status resolves', () => {
    (getProxyUrl as ReturnType<typeof vi.fn>).mockReturnValue('https://worker.example/?url=');
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
    renderHome();
    expect(screen.getByText('Database')).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText('Players cataloged')).not.toBeInTheDocument();
  });

  it('shows an error state with a retry when /status fails', async () => {
    (getProxyUrl as ReturnType<typeof vi.fn>).mockReturnValue('https://worker.example/?url=');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'));
    renderHome();
    expect(await screen.findByText(/couldn’t load database statistics/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    expect(screen.queryByText('Players cataloged')).not.toBeInTheDocument();
  });

  it('shows an empty state when /status has no counts', async () => {
    mockStatus({ last_fresh_run: '2026-10-13T18:00:00Z' });
    renderHome();
    expect(await screen.findByText(/available yet/i)).toBeInTheDocument();
    expect(screen.queryByText('Players cataloged')).not.toBeInTheDocument();
  });

  it('recovers and shows counts when Retry is clicked after a failure', async () => {
    (getProxyUrl as ReturnType<typeof vi.fn>).mockReturnValue('https://worker.example/?url=');
    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: unknown) => {
      if (String(url).includes('/status')) {
        calls += 1;
        if (calls === 1) throw new Error('down');
        return new Response(JSON.stringify({ users: 42 }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    });
    renderHome();
    await userEvent.click(await screen.findByRole('button', { name: /retry/i }));
    expect(await screen.findByText('42')).toBeInTheDocument();
  });
});
