/**
 * Freshness — the tan "data as of" line (DESIGN §2).
 *
 * The timestamp parsing/formatting helpers live in `@/components/Freshness`
 * (owned by another module); this is the primitive that renders them, so the
 * two never drift. `.text-timestamp` supplies the tan colour and 14px size.
 */
import { formatTimestamp } from '@/components/Freshness';

export function Freshness({ date }: { date?: string | null }) {
  const formatted = formatTimestamp(date);
  if (!formatted) return null;
  return (
    <p data-slot="freshness" className="text-timestamp">
      Data as of {formatted}
    </p>
  );
}
