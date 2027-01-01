/**
 * TextField — labeled text input in the panel shade (DESIGN §2).
 *
 * `.pt-input` (index.css) supplies the flat panel fill and the visible
 * focus-visible outline, so the input look is defined once in the palette.
 */
import type { KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

export function TextField({
  value,
  onChange,
  placeholder,
  onKeyDown,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  className?: string;
}) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      className={cn('pt-input px-4 py-3 text-base outline-none transition', className)}
    />
  );
}
