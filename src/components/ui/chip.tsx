/**
 * Chip / SortButton — the app's filter and sort controls (DESIGN §2/§7).
 *
 * Square, flat, accent fill when active. A visible focus-visible outline keeps
 * them keyboard-reachable without a bright ring in the resting state.
 */
import type { ReactNode } from 'react';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const chipVariants = cva(
  'border-2 px-3 py-1.5 text-[15px] font-semibold uppercase tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70',
  {
    variants: {
      state: {
        inactive: 'border-transparent text-zinc-300 hover:bg-white/10 hover:text-white',
        active: 'border-white/25 bg-[#1a2450] text-white',
      },
    },
    defaultVariants: { state: 'inactive' },
  }
);

export function Chip({
  active,
  onClick,
  children,
  className,
  title,
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={Boolean(active)}
      className={cn(chipVariants({ state: active ? 'active' : 'inactive' }), className)}
    >
      {children}
    </button>
  );
}

const sortButtonVariants = cva(
  'px-2 py-0.5 text-[15px] font-semibold uppercase transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70',
  {
    variants: {
      state: {
        inactive: 'text-zinc-300 hover:text-white',
        active: 'bg-[#1a2450] text-white',
      },
    },
    defaultVariants: { state: 'inactive' },
  }
);

/** Small sort switcher used next to filter chips. */
export function SortButton({
  active,
  onClick,
  children,
}: {
  active?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={Boolean(active)}
      className={sortButtonVariants({ state: active ? 'active' : 'inactive' })}
    >
      {children}
    </button>
  );
}
