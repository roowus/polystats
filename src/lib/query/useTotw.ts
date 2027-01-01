/** The current Track of the Week, cached. */
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { fetchTrackOfTheWeek, type TrackOfTheWeek } from '@/lib/polytrack';
import { queryKeys } from './keys';

export function useTotw(): UseQueryResult<TrackOfTheWeek | null> {
  return useQuery({
    queryKey: queryKeys.totw(),
    queryFn: ({ signal }) => fetchTrackOfTheWeek({ signal, attempts: 1 }),
  });
}
