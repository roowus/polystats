/** SectionHeader — the title strip inside a panel (DESIGN §3). */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function SectionHeader({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-slot="section-header"
      className={cn(
        'border-b-2 border-white/12 px-4 py-3 text-base font-semibold uppercase tracking-wide text-white',
        className
      )}
    >
      {children}
    </div>
  );
}
