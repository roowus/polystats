import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Navigation, { NAV_ITEMS } from '@/components/Navigation';

function renderNav(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Navigation />
    </MemoryRouter>
  );
}

describe('Navigation', () => {
  it('renders the brand and main sections', () => {
    renderNav();
    expect(screen.getByText('Poly')).toBeInTheDocument();
    expect(screen.getByText('Stats')).toBeInTheDocument();
    expect(screen.getByText('Track of the Week')).toBeInTheDocument();
    expect(screen.getByText('Compare')).toBeInTheDocument();
    expect(screen.getByText('World Records')).toBeInTheDocument();
    expect(screen.getByText('Leaderboard')).toBeInTheDocument();
    expect(screen.getByText('User Stats')).toBeInTheDocument();
    expect(screen.getByText('Utils')).toBeInTheDocument();
  });

  it('gives every nav item an accessible name', () => {
    renderNav();
    for (const { label } of NAV_ITEMS) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
  });

  it('keeps nav labels on a single line (nowrap class contract)', () => {
    renderNav();
    // The visible label span must not wrap to two lines.
    expect(screen.getByText('Track of the Week').className).toContain('whitespace-nowrap');
    expect(screen.getByText('Record History').className).toContain('whitespace-nowrap');
  });

  it('exposes a labelled disclosure that toggles the mobile menu', async () => {
    const user = userEvent.setup();
    renderNav();

    const toggle = screen.getByRole('button', { name: 'Open menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', 'primary-nav');

    await user.click(toggle);

    const close = screen.getByRole('button', { name: 'Close menu' });
    expect(close).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('primary-nav')).toBeInTheDocument();
  });

  it('marks the active route with aria-current="page"', () => {
    renderNav('/leaderboard');
    expect(screen.getByRole('button', { name: 'Leaderboard' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByRole('button', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });
});
