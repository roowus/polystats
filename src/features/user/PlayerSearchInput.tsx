import { useEffect, useId, useRef, useState } from 'react';
import { searchUsers, type UserSearchResult } from '@/lib/catalog';
import { cn } from '@/lib/utils';
import { CarPic } from '@/components/CarPic';

type Status = 'idle' | 'searching' | 'done';

/**
 * Text input with live autocomplete against the player catalog.
 * Suggests by username (case-insensitive); picking a suggestion returns
 * the full user id via onPick.
 *
 * Implements the ARIA combobox pattern (role=combobox + listbox/option,
 * aria-expanded / aria-activedescendant, ArrowUp/Down/Enter/Escape) so the
 * suggestions are reachable and announceable without a mouse.
 *
 * Shows an explicit empty state when a search returns nothing, so a miss is
 * distinguishable from the dropdown simply not having opened yet.
 */
export function PlayerSearchInput({
  value,
  onChange,
  onPick,
  placeholder,
  className,
  /** Accessible name for the field. Falls back to the placeholder. */
  label,
  /** How many suggestions to request. The list is height-capped and scrolls. */
  limit = 12,
}: {
  value: string;
  onChange: (v: string) => void;
  onPick: (userId: string) => void;
  placeholder?: string;
  className?: string;
  label?: string;
  limit?: number;
}) {
  const [suggestions, setSuggestions] = useState<UserSearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [searched, setSearched] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Monotonic id of the most recent search request; a response whose id is not
  // the current one is stale and must not overwrite newer suggestions.
  const requestIdRef = useRef(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const reactId = useId();
  const listboxId = `${reactId}-listbox`;
  const optionId = (i: number) => `${reactId}-option-${i}`;

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Debounced suggestion fetch, guarded against out-of-order responses.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const q = value.trim();
    if (q.length < 2 || /^[a-f0-9]{64}$/i.test(q)) {
      // Invalidate any in-flight request so a late response cannot repopulate
      // the list after the query has been cleared or became a hex id.
      requestIdRef.current += 1;
      setSuggestions([]);
      setOpen(false);
      setStatus('idle');
      setActiveIndex(-1);
      return;
    }
    setStatus('searching');
    setOpen(true);
    const requestId = ++requestIdRef.current;
    debounceRef.current = setTimeout(async () => {
      const users = await searchUsers(q, limit);
      // A newer search has started since this one; drop the stale result.
      if (requestId !== requestIdRef.current) return;
      setSuggestions(users);
      setSearched(q);
      setStatus('done');
      setOpen(true);
      setActiveIndex(-1);
    }, 250);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [value, limit]);

  const showEmpty = open && status === 'done' && suggestions.length === 0 && searched.length >= 2;
  const listVisible = open && (suggestions.length > 0 || showEmpty || status === 'searching');
  // A completed search for a valid query — either matches or an empty result.
  // Independent of `open`, so refocusing reopens the list for an unchanged value.
  const hasResult = status === 'searching' || (status === 'done' && searched.length >= 2);

  const choose = (index: number) => {
    const u = suggestions[index];
    if (!u) return;
    setOpen(false);
    setActiveIndex(-1);
    onPick(u.user_id);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      if (suggestions.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      if (suggestions.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setActiveIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      if (open && activeIndex >= 0 && suggestions[activeIndex]) {
        e.preventDefault();
        choose(activeIndex);
      }
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setOpen(false);
        setActiveIndex(-1);
      }
    }
  };

  return (
    <div ref={boxRef} className={cn('relative', className)}>
      <input
        type="text"
        role="combobox"
        aria-expanded={listVisible}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={open && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        aria-label={label ?? placeholder ?? 'Search players'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => hasResult && setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="pt-input w-full px-4 py-3 text-base transition"
      />
      {listVisible && (
        <div
          role="listbox"
          id={listboxId}
          className="pt-panel absolute left-0 right-0 top-full z-30 mt-1 max-h-[26rem] overflow-y-auto"
        >
          {status === 'searching' && suggestions.length === 0 && (
            <div className="px-4 py-3 text-base text-zinc-400">Searching…</div>
          )}

          {showEmpty && <div className="px-4 py-3 text-base text-zinc-400">No user found with this name</div>}

          {suggestions.map((u, i) => (
            <div
              key={u.user_id}
              id={optionId(i)}
              role="option"
              aria-selected={i === activeIndex}
              onClick={() => choose(i)}
              onMouseEnter={() => setActiveIndex(i)}
              className={cn(
                'flex w-full cursor-pointer items-center gap-4 border-b border-white/8 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-white/10',
                i === activeIndex && 'bg-white/10'
              )}
            >
              <CarPic carStyle={u.car_style} size={40} className="shrink-0" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-base font-semibold text-white">
                  {u.nickname ?? 'Unknown'}
                </span>
                <span className="truncate font-mono text-[15px] text-zinc-400">{u.user_id}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
