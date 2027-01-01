import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import Leaderboard from './Leaderboard';

const TRACK = 'b'.repeat(64);
const USER = 'a'.repeat(64);
const OTHER = 'c'.repeat(64);

// ---------------------------------------------------------------------------
// Fixtures — one normalised leaderboard entry.
// ---------------------------------------------------------------------------

/**
 * Build a valid PolyTrack `carStyle` (base64url, 16 bytes) that decodes to the
 * given colours — the normaliser re-derives `carColors` from `carStyle`, so a
 * fixture that only sets `carColors` renders "No Color Data".
 */
function carStyleWith(hexes: string[]): string {
  const bytes = [0, 0, 0, 0];
  for (const hex of hexes) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    bytes.push(b, g, r); // little-endian: blue, green, red
  }
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const CAR_STYLE = carStyleWith(['ff0000', '00ff00', '0000ff', 'ffffff']);

function entry(
  position: number,
  frames: number,
  nickname: string,
  over: Partial<Record<string, unknown>> = {}
) {
  return {
    id: position,
    userId: `${position}`.padStart(64, '0'),
    nickname,
    name: nickname,
    carStyle: CAR_STYLE,
    frames,
    verifiedState: position === 1 ? 1 : 0,
    position,
    ...over,
  };
}

/** A board of 25 players; the searched user sits at position 3. */
const BOARD = Array.from({ length: 25 }, (_, i) => entry(i + 1, 120000 + i * 1000, `player${i + 1}`));

const SELF = {
  id: 3,
  userId: USER,
  nickname: 'Ada',
  name: 'Ada',
  carStyle: CAR_STYLE,
  frames: 123456, // 02:03.456 in the canonical format
  verifiedState: 1,
  position: 3,
};

// ---------------------------------------------------------------------------
// fetch mock — answers the proxied leaderboard endpoint.
// ---------------------------------------------------------------------------

/** Pull the query params out of the (proxied) request URL. */
function innerParams(rawUrl: string): URLSearchParams {
  const outer = new URL(rawUrl);
  const inner = outer.searchParams.get('url') ?? rawUrl;
  return new URL(inner).searchParams;
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

interface MockOptions {
  /** Total entries the board reports. */
  total?: number;
  /** A userTokenHash lookup returns this as `userEntry` (null → not found). */
  userEntry?: Record<string, unknown> | null;
  /** The list the board returns (ignored for userTokenHash lookups). */
  board?: Record<string, unknown>[];
  /** When set, list requests at this skip return someone OTHER than the target. */
  shiftList?: boolean;
}

/** A recordings payload parallel to the requested ids (one entry per id). */
function recordingsFor(ids: number[]): { recording: string; frames: number; verifiedState: number; carColors: string }[] {
  return ids.map((id) => ({
    recording: `REC-${id}`,
    frames: 120000 + id,
    verifiedState: id === 1 ? 1 : 0,
    carColors: CAR_STYLE,
  }));
}

function installFetch(opts: MockOptions = {}) {
  const { total = BOARD.length, board = BOARD } = opts;
  const userEntry = 'userEntry' in opts ? opts.userEntry : SELF;
  const impl = vi.fn(async (input: unknown) => {
    const p = innerParams(String(input));
    if (p.get('ids')) {
      // The recordings endpoint: one recording object per requested id, in order.
      const ids = String(p.get('ids'))
        .split(',')
        .map((n) => Number(n));
      return jsonResponse(recordingsFor(ids));
    }
    if (p.get('userTokenHash')) {
      // The exact user lookup: the API hands back the user's own entry.
      return jsonResponse({ total, entries: userEntry ? [userEntry] : [], userEntry });
    }
    const skip = Number(p.get('skip') ?? 0);
    const amount = Number(p.get('amount') ?? 10);
    // `shiftList` simulates a leaderboard that moved under the user: the row at
    // the expected index now belongs to someone else.
    const source = opts.shiftList
      ? board.map((e, i) => (i === 2 ? { ...e, userId: OTHER, nickname: 'someone-else' } : e))
      : board;
    return jsonResponse({ total, entries: source.slice(skip, skip + amount), userEntry: null });
  });
  vi.stubGlobal('fetch', impl);
  return impl;
}

/** A QueryClient with retries off so tests never wait on backoff. */
function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } } });
}

/** Stub `navigator.clipboard.writeText`; returns the spy. */
function stubClipboard() {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
    writable: true,
  });
  return writeText;
}

function renderAt(path: string, client: QueryClient = makeClient()) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Leaderboard />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  // Drop the clipboard stub so it never leaks between tests.
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
});

// ---------------------------------------------------------------------------
// Main path
// ---------------------------------------------------------------------------

describe('Leaderboard — main path', () => {
  it('loads a shared URL and shows the user card plus the board rows', async () => {
    installFetch();
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    // The user's own entry (exact lookup) drives the "Your Stats" card.
    await waitFor(() => expect(screen.getByText('Ada')).toBeInTheDocument());
    // The canonical time formatter (mm:ss.mmm), not the old "2m  3.456s".
    expect(screen.getByText('02:03.456')).toBeInTheDocument();
    // Rank 3 of 25, shown in the user's card.
    const statsCard = screen.getByText('Your Stats').closest('.pt-panel') as HTMLElement;
    expect(within(statsCard).getByText('3')).toBeInTheDocument();
    // The board itself rendered (10 rows on page 1).
    expect(screen.getByText('player1')).toBeInTheDocument();
    expect(screen.getByText('player10')).toBeInTheDocument();
    expect(screen.queryByText('player11')).not.toBeInTheDocument();
    // No stale error card.
    expect(screen.queryByText(/Error loading your stats/i)).not.toBeInTheDocument();
  });

  it('searches by User ID through the form', async () => {
    installFetch();
    renderAt('/leaderboard');

    await userEvent.click(screen.getByRole('button', { name: /enter track id manually/i }));
    await userEvent.type(screen.getByPlaceholderText('Enter Track ID'), TRACK);
    await userEvent.type(screen.getByPlaceholderText('User ID'), USER);
    await userEvent.click(screen.getByRole('button', { name: /^search$/i }));

    await waitFor(() => expect(screen.getByText('Ada')).toBeInTheDocument());
    expect(screen.getByText('player1')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Defect 1 — the "Your Stats" card was never populated.
// ---------------------------------------------------------------------------

describe('Leaderboard — Your Stats card is populated (defect 1)', () => {
  it('shows the user’s name and time instead of the permanent error card', async () => {
    installFetch();
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    await waitFor(() => expect(screen.getByText('Ada')).toBeInTheDocument());
    expect(screen.queryByText(/Error loading your stats/i)).not.toBeInTheDocument();
  });

  // The real API's `userTokenHash` lookup returns only the user's
  // position/frames — no name, id or car colours. The card must enrich that
  // minimal entry from the user's own row, or it shows "Name Unavailable"
  // even though the same page's board row has the name.
  it('resolves name/colours from the user’s own row when the exact lookup is minimal', async () => {
    const MINIMAL = { position: 3, frames: 123456, verifiedState: 1, id: 3 };
    const impl = vi.fn(async (input: unknown) => {
      const p = innerParams(String(input));
      if (p.get('userTokenHash')) {
        const skip = Number(p.get('skip') ?? 0);
        // skip 0 is the exact lookup (minimal); the positional read is skip > 0.
        return skip === 0
          ? jsonResponse({ total: BOARD.length, entries: [MINIMAL], userEntry: MINIMAL })
          : jsonResponse({ total: BOARD.length, entries: [SELF], userEntry: MINIMAL });
      }
      return jsonResponse({ total: BOARD.length, entries: BOARD.slice(0, 10), userEntry: null });
    });
    vi.stubGlobal('fetch', impl);
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    await waitFor(() => expect(screen.getByText('Ada')).toBeInTheDocument());
    expect(screen.queryByText('Name Unavailable')).not.toBeInTheDocument();
    expect(screen.queryByText('No Color Data')).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Defect 2 — rank lookup must use the exact userTokenHash lookup.
// ---------------------------------------------------------------------------

describe('Leaderboard — exact user lookup (defect 2)', () => {
  it('still finds the user when the board has shifted under them', async () => {
    // The list at the user's old index now returns somebody else, but the
    // exact userTokenHash lookup still returns the user.
    installFetch({ shiftList: true });
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    await waitFor(() => expect(screen.getByText('Ada')).toBeInTheDocument());
    expect(screen.queryByText(/User not found on this track/i)).not.toBeInTheDocument();
  });

  it('reports not-found when the user has no entry on the track', async () => {
    installFetch({ userEntry: null });
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    await waitFor(() => expect(screen.getByText(/User not found on this track/i)).toBeInTheDocument());
  });
});

// ---------------------------------------------------------------------------
// Defect 4 — car-colour swatches must be real, labelled controls (one tooltip).
// ---------------------------------------------------------------------------

describe('Leaderboard — car colours (defect 4)', () => {
  it('renders each colour as a labelled, keyboard-reachable button', async () => {
    installFetch();
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    await waitFor(() => expect(screen.getByText('player1')).toBeInTheDocument());
    const swatches = screen.getAllByRole('button', { name: '#ff0000' });
    expect(swatches.length).toBeGreaterThan(0);
    // Every swatch is a focusable <button>, so the tooltip has a single owner.
    expect(swatches[0].tagName).toBe('BUTTON');
  });

  it('never renders two elements with the same DOM id', async () => {
    installFetch();
    const { container } = renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);
    await waitFor(() => expect(screen.getByText('player1')).toBeInTheDocument());

    const ids = Array.from(container.querySelectorAll('[id]')).map((el) => el.id);
    expect(ids.length).toBe(new Set(ids).size);
  });
});

// ---------------------------------------------------------------------------
// Defect 5 — the "Only Verified" label must point at its switch.
// ---------------------------------------------------------------------------

describe('Leaderboard — Only Verified label (defect 5)', () => {
  it('associates the label with the switch control', () => {
    installFetch();
    renderAt('/leaderboard');
    expect(screen.getByLabelText(/only verified/i)).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Defect 6 — pagination must keep the table mounted.
// ---------------------------------------------------------------------------

describe('Leaderboard — pagination keeps the table mounted (defect 6)', () => {
  it('keeps the previous page visible while the next page loads', async () => {
    let pageTwoResolve: ((r: Response) => void) | null = null;
    const impl = vi.fn(async (input: unknown) => {
      const p = innerParams(String(input));
      if (p.get('userTokenHash')) return jsonResponse({ total: BOARD.length, entries: [SELF], userEntry: SELF });
      const skip = Number(p.get('skip') ?? 0);
      if (skip > 0) {
        // Hold page 2 open so we can assert the table survived the transition.
        return new Promise<Response>((resolve) => {
          pageTwoResolve = resolve;
        });
      }
      return jsonResponse({ total: BOARD.length, entries: BOARD.slice(0, 10), userEntry: null });
    });
    vi.stubGlobal('fetch', impl);

    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);
    await waitFor(() => expect(screen.getByText('player1')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: /next page/i }));

    // Still mounted — the page-2 request has not resolved yet.
    expect(screen.getByText('player1')).toBeInTheDocument();
    expect(screen.getByText(/total/i)).toBeInTheDocument();

    // Let it settle so the test does not leak a pending promise.
    await waitFor(() => expect(pageTwoResolve).not.toBeNull());
    pageTwoResolve!(jsonResponse({ total: BOARD.length, entries: BOARD.slice(10, 20), userEntry: null }));
    await waitFor(() => expect(screen.getByText('player11')).toBeInTheDocument());
  });
});

// ---------------------------------------------------------------------------
// Defect 7 — pagination controls must keep a visible focus indicator.
// ---------------------------------------------------------------------------

describe('Leaderboard — focus indicators (defect 7)', () => {
  it('paginates with buttons that keep a focus-visible outline', async () => {
    installFetch();
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);
    await waitFor(() => expect(screen.getByText('player1')).toBeInTheDocument());

    const next = screen.getByRole('button', { name: /next page/i });
    expect(next.className).toContain('focus-visible:outline-2');
    expect(next.className).not.toContain('focus:outline-none');
    expect(next.className).not.toContain('focus:ring-0');
  });
});

// ---------------------------------------------------------------------------
// Defect 8 — one canonical time format.
// ---------------------------------------------------------------------------

describe('Leaderboard — canonical time format (defect 8)', () => {
  it('formats every time as mm:ss.mmm', async () => {
    installFetch({ board: [entry(1, 123456, 'Ada')], userEntry: null, total: 1 });
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    await waitFor(() => expect(screen.getByText('02:03.456')).toBeInTheDocument());
    expect(screen.queryByText(/2m\s+3\.456s/)).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Defect 9 — one canonical medal system.
// ---------------------------------------------------------------------------

describe('Leaderboard — canonical medals (defect 9)', () => {
  it('uses lib/stats rank medals (Top 10) with their canonical colours', async () => {
    const board = [
      entry(1, 100000, 'wr'),
      entry(2, 101000, 'p2'),
      entry(7, 107000, 'seventh'),
      ...Array.from({ length: 7 }, (_, i) => entry(i + 3, 110000 + i, `mid${i}`)),
    ];
    installFetch({ board, total: 25, userEntry: SELF });
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    await waitFor(() => expect(screen.getByText('seventh')).toBeInTheDocument());
    // Rank 7 → "Top 10" (the old local medal helper only knew WR/Podium).
    const top10 = screen.getAllByTitle('Top 10')[0];
    expect(top10).toBeInTheDocument();
    expect(top10).toHaveStyle({ color: '#9370DB' });
    // Rank 1 → "WR" with the canonical gold.
    expect(screen.getByTitle('WR')).toHaveStyle({ color: '#FFD700' });
  });
});

// ---------------------------------------------------------------------------
// Defect 10 — canonical page chrome, not the old hand-rolled pt-24 shell.
// ---------------------------------------------------------------------------

describe('Leaderboard — canonical page chrome (defect 10)', () => {
  it('uses PageShell (pt-page) and not a hand-rolled pt-24 offset', () => {
    installFetch();
    const { container } = renderAt('/leaderboard');
    expect(container.querySelector('.pt-page')).not.toBeNull();
    expect(container.querySelector('.pt-24')).toBeNull();
    // The canonical page title.
    expect(screen.getByRole('heading', { name: /leaderboard/i })).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Defect 11 — a benign double-click on pagination must stay silent.
// ---------------------------------------------------------------------------

describe('Leaderboard — rapid pagination clicks (defect 11)', () => {
  it('does not surface an "Already loading" error on a double click', async () => {
    const impl = vi.fn(async (input: unknown) => {
      const p = innerParams(String(input));
      if (p.get('userTokenHash')) return jsonResponse({ total: BOARD.length, entries: [SELF], userEntry: SELF });
      const skip = Number(p.get('skip') ?? 0);
      if (skip > 0) return new Promise<Response>(() => {}); // hold
      return jsonResponse({ total: BOARD.length, entries: BOARD.slice(0, 10), userEntry: null });
    });
    vi.stubGlobal('fetch', impl);

    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);
    await waitFor(() => expect(screen.getByText('player1')).toBeInTheDocument());

    const next = screen.getByRole('button', { name: /next page/i });
    await userEvent.click(next);
    await userEvent.click(next);

    expect(screen.queryByText(/already loading/i)).not.toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Ghost playback — the "Recording" feature the rewrite dropped (restored).
// ---------------------------------------------------------------------------

describe('Leaderboard — ghost playback recordings (restored)', () => {
  it('renders a Recording cell with a copy button for each row', async () => {
    installFetch();
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    await waitFor(() => expect(screen.getByText('player1')).toBeInTheDocument());

    // The visible rows (page 1) each carry their own recording.
    await waitFor(() => expect(screen.getByText('REC-1')).toBeInTheDocument());
    expect(screen.getByText('REC-10')).toBeInTheDocument();

    // One copy button per row, plus the user card's own recording field.
    const copyButtons = screen.getAllByRole('button', { name: /copy recording data/i });
    expect(copyButtons.length).toBeGreaterThanOrEqual(10);
    expect(copyButtons.every((b) => b.tagName === 'BUTTON')).toBe(true);
  });

  it('shows the user card’s recording field for the searched player', async () => {
    installFetch();
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    await waitFor(() => expect(screen.getByText('Ada')).toBeInTheDocument());
    // The user (position 3) has their own recording in the card.
    const statsCard = screen.getByText('Your Stats').closest('.pt-panel') as HTMLElement;
    await waitFor(() => expect(within(statsCard).getByText('REC-3')).toBeInTheDocument());
    expect(within(statsCard).getByText(/recording/i)).toBeInTheDocument();
  });

  it('copies the recording data to the clipboard', async () => {
    const writeText = stubClipboard();
    installFetch();
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    await waitFor(() => expect(screen.getByText('REC-1')).toBeInTheDocument());

    // Click the copy button in the row that shows REC-1.
    const row = screen.getByText('REC-1').closest('li') as HTMLElement;
    await userEvent.click(within(row).getByRole('button', { name: /copy recording data/i }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith('REC-1'));
  });

  it('degrades gracefully when the recordings fetch fails', async () => {
    const impl = vi.fn(async (input: unknown) => {
      const p = innerParams(String(input));
      if (p.get('ids')) return new Response('nope', { status: 500 });
      if (p.get('userTokenHash')) {
        return jsonResponse({ total: BOARD.length, entries: [SELF], userEntry: SELF });
      }
      return jsonResponse({ total: BOARD.length, entries: BOARD.slice(0, 10), userEntry: null });
    });
    vi.stubGlobal('fetch', impl);

    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    // The board still renders, and every recording field falls back to "No Data"
    // rather than crashing the page.
    await waitFor(() => expect(screen.getByText('player1')).toBeInTheDocument());
    expect(screen.getAllByText('No Data').length).toBeGreaterThan(0);
    expect(screen.getByText('Ada')).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// Failure paths
// ---------------------------------------------------------------------------

describe('Leaderboard — failure paths', () => {
  it('shows a validation error when searching with no input', async () => {
    installFetch();
    renderAt('/leaderboard');

    await userEvent.click(screen.getByRole('button', { name: /enter track id manually/i }));
    await userEvent.type(screen.getByPlaceholderText('Enter Track ID'), TRACK);
    await userEvent.click(screen.getByRole('button', { name: /^search$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/user id/i);
  });

  it('surfaces a board fetch failure as an error note', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('nope', { status: 500 }))
    );
    renderAt(`/leaderboard?userId=${USER}&trackId=${TRACK}`);

    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
  });
});
