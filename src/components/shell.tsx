import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { PAGE_WIDTH, PAGE_OFFSET } from './ui/tokens';

/**
 * Page chrome and the public path to the layout tokens + shared primitives.
 *
 * The primitives themselves now live in the canonical shadcn-style layer under
 * `src/components/ui/`; this module re-exports them so pages keep importing
 * from `@/components/shell` unchanged. The layout tokens (`PAGE_WIDTH`,
 * `NAV_HEIGHT`, `PAGE_OFFSET`, `TEXT`) are defined in `./ui/tokens` and
 * re-exported here.
 */
export { PAGE_WIDTH, NAV_HEIGHT, PAGE_OFFSET, TEXT } from './ui/tokens';
export { Panel } from './ui/panel';
export { StatTile } from './ui/stat-tile';
export { MedalBadge } from './ui/medal-badge';
export { Spinner } from './ui/spinner';
export { ErrorNote } from './ui/error-note';

/** Page background + centered content shell with consistent spacing. */
export function PageShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="min-h-screen bg-[#212b58] text-white">
      <main className={cn('pt-enter', PAGE_OFFSET, 'pb-10', PAGE_WIDTH, className)}>
        {children}
      </main>
    </div>
  );
}

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="mb-8">
      <h1 className="font-game text-3xl font-bold uppercase tracking-wide text-white sm:text-4xl">
        {title}
      </h1>
      {subtitle && <p className="mt-1.5 max-w-2xl text-base text-zinc-400">{subtitle}</p>}
    </header>
  );
}
