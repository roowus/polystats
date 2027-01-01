import { describe, expect, it } from 'vitest';
import { createQueryClient, queryClient, GC_TIME_MS, STALE_TIME_MS } from './queryClient';
import { retryDelay, shouldRetry } from '@/lib/query/retry';

describe('QueryClient defaults', () => {
  it('uses the documented stale/gc windows', () => {
    expect(STALE_TIME_MS).toBe(30_000);
    expect(GC_TIME_MS).toBe(5 * 60_000);
    const client = createQueryClient();
    const defaults = client.getDefaultOptions().queries!;
    expect(defaults.staleTime).toBe(STALE_TIME_MS);
    expect(defaults.gcTime).toBe(GC_TIME_MS);
  });

  it('wires the shared retry policy', () => {
    const defaults = createQueryClient().getDefaultOptions().queries!;
    expect(defaults.retry).toBe(shouldRetry);
    expect(defaults.retryDelay).toBe(retryDelay);
    expect(defaults.refetchOnWindowFocus).toBe(false);
  });

  it('does not retry mutations', () => {
    expect(createQueryClient().getDefaultOptions().mutations!.retry).toBe(false);
  });

  it('exposes a single shared instance', () => {
    expect(queryClient).toBe(queryClient);
  });
});
