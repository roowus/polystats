/**
 * Community player catalog as a cached query.
 *
 * `fetchCatalog` is best-effort: it returns `null` when the worker is
 * unreachable rather than throwing, so the query resolves to `null` and the
 * retry policy does not apply. That is deliberate — the catalog is optional
 * chrome, not data the page depends on.
 */
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { fetchCatalog, type CatalogUser } from '@/lib/catalog';
import { queryKeys } from './keys';

export function useCatalog(limit = 50): UseQueryResult<CatalogUser[] | null> {
  return useQuery({
    queryKey: queryKeys.catalog(limit),
    queryFn: () => fetchCatalog(limit),
  });
}
