import { describe, expect, it, afterEach } from 'vitest';
import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import Analytics from '@/components/Analytics';

const w = window as unknown as Record<string, unknown>;

function installDataLayer(): unknown[] {
  const dataLayer: unknown[] = [];
  w.dataLayer = dataLayer;
  return dataLayer;
}

const pageViews = (dataLayer: unknown[]) =>
  dataLayer.filter((e) => (e as { event?: string }).event === 'page_view');

afterEach(() => {
  delete w.dataLayer;
});

/** A minimal route target so a test can navigate between two distinct paths. */
function GoToTotw() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate('/totw')}>
      go
    </button>
  );
}

describe('Analytics', () => {
  it('pushes page_view with the current path into dataLayer', () => {
    const dataLayer = installDataLayer();
    render(
      <MemoryRouter initialEntries={['/user/abc']}>
        <Analytics />
      </MemoryRouter>
    );
    const events = pageViews(dataLayer);
    expect(events.length).toBeGreaterThan(0);
    expect((events[0] as { page_path?: string }).page_path).toBe('/user/abc');
  });

  it('reports exactly one page_view per navigation, even under StrictMode', () => {
    const dataLayer = installDataLayer();
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/user/abc']}>
          <Analytics />
        </MemoryRouter>
      </StrictMode>
    );
    // StrictMode double-invokes effects; a page_view must not be double-counted.
    expect(pageViews(dataLayer)).toHaveLength(1);
  });

  it('reports one page_view for each distinct navigation', async () => {
    const dataLayer = installDataLayer();
    render(
      <MemoryRouter initialEntries={['/user/abc']}>
        <Analytics />
        <GoToTotw />
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(pageViews(dataLayer).map((e) => (e as { page_path?: string }).page_path)).toEqual([
      '/user/abc',
      '/totw',
    ]);
  });

  it('does not throw and pushes nothing when window.dataLayer is absent', () => {
    delete w.dataLayer;
    expect(() =>
      render(
        <MemoryRouter initialEntries={['/user/abc']}>
          <Analytics />
        </MemoryRouter>
      )
    ).not.toThrow();
    expect(w.dataLayer).toBeUndefined();
  });
});
