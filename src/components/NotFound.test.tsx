import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, RouterProvider, createMemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NotFound from '@/components/NotFound';
import { routes } from '@/main';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (window as unknown as Record<string, unknown>).dataLayer;
});

describe('NotFound', () => {
  it('renders a 404 message, the primary nav and a link home', () => {
    render(
      <MemoryRouter initialEntries={['/nope']}>
        <NotFound />
      </MemoryRouter>
    );
    expect(screen.getByText(/page not found/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/');
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument();
  });
});

describe('routing — unknown paths', () => {
  it('renders NotFound on an unmatched route instead of a blank page', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/definitely-not-a-page'] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByText(/page not found/i)).toBeInTheDocument();
  });

  it('still renders a known route and reports exactly one page_view (Analytics stays mounted)', async () => {
    const dataLayer: unknown[] = [];
    (window as unknown as Record<string, unknown>).dataLayer = dataLayer;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ users: 1 }), { status: 200 }))
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 0 } },
    });
    const router = createMemoryRouter(routes, { initialEntries: ['/'] });
    render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    );
    expect(await screen.findByText(/Deep statistics for/i)).toBeInTheDocument();
    const pageViews = dataLayer.filter((e) => (e as { event?: string }).event === 'page_view');
    expect(pageViews).toHaveLength(1);
  });
});
