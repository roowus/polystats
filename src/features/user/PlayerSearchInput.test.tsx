import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PlayerSearchInput } from './PlayerSearchInput';

/**
 * The component is controlled, so tests need something that actually stores the
 * typed value. Passing a no-op onChange leaves the input empty and nothing
 * ever searches.
 */
function Harness({ onPick = () => {} }: { onPick?: (id: string) => void }) {
  const [value, setValue] = useState('');
  return <PlayerSearchInput value={value} onChange={setValue} onPick={onPick} />;
}

const searchUsers = vi.fn();
vi.mock('@/lib/catalog', () => ({
  searchUsers: (...args: unknown[]) => searchUsers(...args),
}));

describe('PlayerSearchInput', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    searchUsers.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows an explicit empty state when no user matches', async () => {
    searchUsers.mockResolvedValue([]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Harness />);

    await user.type(screen.getByRole('combobox'), 'zzzznotarealuser');
    await vi.advanceTimersByTimeAsync(400);

    await waitFor(() => {
      expect(screen.getByText('No user found with this name')).toBeTruthy();
    });
  });

  it('lists matches with the full user id, not a truncated one', async () => {
    const id = 'a'.repeat(64);
    searchUsers.mockResolvedValue([{ user_id: id, nickname: 'Monstrosity', car_style: null }]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Harness />);

    await user.type(screen.getByRole('combobox'), 'mons');
    await vi.advanceTimersByTimeAsync(400);

    await waitFor(() => {
      expect(screen.getByText('Monstrosity')).toBeTruthy();
      expect(screen.getByText(id)).toBeTruthy();
    });
  });

  it('calls onPick with the user id when a suggestion is chosen', async () => {
    const id = 'b'.repeat(64);
    const onPick = vi.fn();
    searchUsers.mockResolvedValue([{ user_id: id, nickname: 'Neki', car_style: null }]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Harness onPick={onPick} />);

    await user.type(screen.getByRole('combobox'), 'nek');
    await vi.advanceTimersByTimeAsync(400);

    const option = await screen.findByText('Neki');
    await user.click(option);
    expect(onPick).toHaveBeenCalledWith(id);
  });

  it('does not search until at least two characters are typed', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Harness />);

    await user.type(screen.getByRole('combobox'), 'a');
    await vi.advanceTimersByTimeAsync(400);
    expect(searchUsers).not.toHaveBeenCalled();
  });

  it('skips the search for a pasted 64-char user id', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Harness />);

    await user.type(screen.getByRole('combobox'), 'c'.repeat(64));
    await vi.advanceTimersByTimeAsync(400);
    expect(searchUsers).not.toHaveBeenCalled();
  });

  it('exposes combobox semantics and toggles aria-expanded with the list', async () => {
    const id = 'd'.repeat(64);
    searchUsers.mockResolvedValue([{ user_id: id, nickname: 'Delta', car_style: null }]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Harness />);

    const input = screen.getByRole('combobox');
    expect(input).toHaveAttribute('aria-label');
    expect(input).toHaveAttribute('aria-expanded', 'false');

    await user.type(input, 'del');
    await vi.advanceTimersByTimeAsync(400);

    await waitFor(() => expect(screen.getByRole('option', { name: /Delta/ })).toBeTruthy());
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('listbox')).toBeTruthy();
  });

  it('navigates suggestions with the keyboard and picks on Enter', async () => {
    const a = 'a'.repeat(64);
    const b = 'b'.repeat(64);
    const onPick = vi.fn();
    searchUsers.mockResolvedValue([
      { user_id: a, nickname: 'Alpha', car_style: null },
      { user_id: b, nickname: 'Bravo', car_style: null },
    ]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Harness onPick={onPick} />);

    const input = screen.getByRole('combobox');
    await user.type(input, 'ab');
    await vi.advanceTimersByTimeAsync(400);
    await waitFor(() => expect(screen.getByRole('option', { name: /Alpha/ })).toBeTruthy());

    // ArrowDown selects the first option and points aria-activedescendant at it.
    await user.keyboard('{ArrowDown}');
    const first = screen.getByRole('option', { name: /Alpha/ });
    expect(input).toHaveAttribute('aria-activedescendant', first.id);

    // ArrowDown again moves to the second option.
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('option', { name: /Bravo/ })).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{Enter}');
    expect(onPick).toHaveBeenCalledWith(b);
  });

  it('closes the list on Escape', async () => {
    const id = 'e'.repeat(64);
    searchUsers.mockResolvedValue([{ user_id: id, nickname: 'Echo', car_style: null }]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Harness />);

    const input = screen.getByRole('combobox');
    await user.type(input, 'ech');
    await vi.advanceTimersByTimeAsync(400);
    await waitFor(() => expect(screen.getByRole('listbox')).toBeTruthy());

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  it('reopens the list on refocus for an unchanged value with an empty result', async () => {
    searchUsers.mockResolvedValue([]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Harness />);

    const input = screen.getByRole('combobox');
    await user.type(input, 'zzzz');
    await vi.advanceTimersByTimeAsync(400);
    await waitFor(() => expect(screen.getByText('No user found with this name')).toBeTruthy());

    // Clicking outside closes the list without changing the value.
    await user.click(document.body);
    await waitFor(() => expect(screen.queryByText('No user found with this name')).toBeNull());

    // Refocusing the unchanged input must reopen the list.
    await user.click(input);
    expect(screen.getByText('No user found with this name')).toBeTruthy();
  });

  it('ignores a stale slow response that resolves after a newer one', async () => {
    const stale = 'a'.repeat(64);
    const fresh = 'b'.repeat(64);
    let resolveSlow: (v: { user_id: string; nickname: string; car_style: null }[]) => void = () => {};
    const slowPromise = new Promise<{ user_id: string; nickname: string; car_style: null }[]>((res) => {
      resolveSlow = res;
    });
    searchUsers
      .mockImplementationOnce(() => slowPromise)
      .mockImplementationOnce(() => Promise.resolve([{ user_id: fresh, nickname: 'Newer', car_style: null }]));

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<Harness />);

    const input = screen.getByRole('combobox');
    await user.type(input, 'sl');
    await vi.advanceTimersByTimeAsync(300); // fires search 1 (slow, still pending)
    await user.type(input, 'ow'); // value is now "slow"
    await vi.advanceTimersByTimeAsync(300); // fires search 2 (fast)

    await waitFor(() => expect(screen.getByText('Newer')).toBeTruthy());

    // The earlier request finally resolves — it must not replace the newer list.
    resolveSlow([{ user_id: stale, nickname: 'Stale', car_style: null }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(screen.queryByText('Stale')).toBeNull();
    expect(screen.getByText('Newer')).toBeTruthy();
  });
});
