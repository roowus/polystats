import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import ComparePage from './ComparePage';
import { useUserStats } from '@/hooks/useUserStats';
import type { UserTrackEntry } from '@/lib/stats';

vi.mock('@/hooks/useUserStats');

const scan = vi.fn();
const reset = vi.fn();

function entry(frames: number, trackId: string, trackName: string): UserTrackEntry {
  return {
    id: 1, userId: 'x', nickname: 'p', name: 'p', carColors: '', frames,
    verifiedState: 1, trackId, trackName, trackGroup: 'official', position: 1, rank: 1,
  };
}

const ID_A = 'a'.repeat(64);
const ID_B = 'b'.repeat(64);
const ID_C = 'c'.repeat(64);

const A = {
  phase: 'done' as const,
  nickname: 'Alice',
  entries: [entry(20000, 'summer', 'Summer 1'), entry(30000, 'winter', 'Winter 1')],
};
const B = {
  phase: 'done' as const,
  nickname: 'Bob',
  entries: [entry(21000, 'summer', 'Summer 1'), entry(29000, 'winter', 'Winter 1')],
};
const C = {
  phase: 'done' as const,
  nickname: 'Cara',
  entries: [entry(19500, 'summer', 'Summer 1')],
};

function mockCalls(statuses: typeof A[]) {
  if (statuses.length === 0) statuses = [{ phase: 'idle' } as unknown as typeof A];
  (useUserStats as ReturnType<typeof vi.fn>).mockReset();
  // rerenders re-call the hook; cycle through statuses instead of a one-shot queue
  (useUserStats as ReturnType<typeof vi.fn>).mockImplementation(() => {
    const next = (useUserStats as ReturnType<typeof vi.fn>).mock.calls.length % statuses.length;
    return { status: statuses[next], scan, reset };
  });
}

beforeEach(() => vi.clearAllMocks());

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ComparePage />
    </MemoryRouter>
  );
}

describe('ComparePage — multi-player', () => {
  it('renders three player summaries side by side', () => {
    mockCalls([A, B, C]);
    renderAt(`/compare?ids=${ID_A},${ID_B},${ID_C}`);
    expect(screen.getAllByText('Alice').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Bob').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Cara').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('3/6 players loaded')).toBeInTheDocument();
  });

  it('builds the head-to-head table across all players and highlights the best time', () => {
    mockCalls([A, B, C]);
    renderAt(`/compare?ids=${ID_A},${ID_B},${ID_C}`);
    // 2 shared tracks (Summer 1 has all 3, Winter 1 has 2)
    expect(screen.getByText(/2 shared tracks/)).toBeInTheDocument();
    // best times highlighted: Summer 1 -> Cara 19500; Winter 1 -> Bob 29000
    expect(screen.getAllByText('00:19.500').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('00:29.000').length).toBeGreaterThanOrEqual(1);
    // missing entry for Cara on Winter 1 renders a dash
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1);
  });

  it('caps the player note at the limit', () => {
    mockCalls([]);
    const sixIds = [ID_A, ID_B, ID_C, 'd'.repeat(64), 'e'.repeat(64), 'f'.repeat(64)].join(',');
    renderAt(`/compare?ids=${sixIds}`);
    expect(screen.getByText('6/6 players loaded')).toBeInTheDocument();
  });

  it('shows the add-player form', () => {
    mockCalls([]);
    renderAt('/compare');
    expect(screen.getByPlaceholderText(/Add a player by name or User ID/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add/i })).toBeInTheDocument();
  });

  it('explains why Add is disabled when the input is not a 64-char id', async () => {
    mockCalls([]);
    const user = userEvent.setup();
    renderAt('/compare');
    const input = screen.getByPlaceholderText(/Add a player by name or User ID/i);
    await user.type(input, 'mons');
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled();
    expect(screen.getByText(/paste a full 64-character User ID/i)).toBeInTheDocument();
  });

  it('explains why Add is disabled once the player limit is reached', () => {
    mockCalls([]);
    const sixIds = [ID_A, ID_B, ID_C, 'd'.repeat(64), 'e'.repeat(64), 'f'.repeat(64)].join(',');
    renderAt(`/compare?ids=${sixIds}`);
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled();
    expect(screen.getByText(/Maximum of 6 players reached/i)).toBeInTheDocument();
  });

  it('keeps a player’s column colour stable as another player finishes scanning', () => {
    const Bdone = { phase: 'done' as const, nickname: 'Bob', entries: [entry(21000, 'summer', 'Summer 1')] };
    const Cdone = { phase: 'done' as const, nickname: 'Cara', entries: [entry(19500, 'summer', 'Summer 1')] };
    const Adone = { phase: 'done' as const, nickname: 'Alice', entries: [entry(20000, 'summer', 'Summer 1')] };
    const Ascanning = { phase: 'scanning' as const, done: 0, total: 10 };

    let aFinished = false;
    (useUserStats as ReturnType<typeof vi.fn>).mockReset();
    // Column order is B, A, C. A is still scanning on the first render; B and C
    // are done, so the head-to-head table already shows C's colour.
    (useUserStats as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const i = (useUserStats as ReturnType<typeof vi.fn>).mock.calls.length % 3;
      if (i === 0) return { status: Bdone, scan, reset };
      if (i === 1) return { status: aFinished ? Adone : Ascanning, scan, reset };
      return { status: Cdone, scan, reset };
    });

    const ui = () => (
      <MemoryRouter initialEntries={[`/compare?ids=${ID_B},${ID_A},${ID_C}`]}>
        <ComparePage />
      </MemoryRouter>
    );
    const colourOf = (name: string) =>
      screen
        .queryAllByText(name)
        .map((el) => el.closest('th'))
        .find(Boolean)?.style.color;

    const { rerender } = render(ui());
    const caraBefore = colourOf('Cara');
    expect(caraBefore).toBeTruthy();
    expect(colourOf('Alice')).toBeUndefined(); // A has not finished, no column yet

    // A finishes: a new column is inserted before C — C's colour must not shift.
    aFinished = true;
    rerender(ui());
    expect(colourOf('Alice')).toBeTruthy();
    expect(colourOf('Cara')).toBe(caraBefore);
  });
});
