/** ErrorNote — the canonical inline error surface (DESIGN §4). */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function ErrorNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-slot="error-note"
      role="alert"
      className={cn('border border-red-500/25 bg-red-500/8 px-4 py-3 text-base text-red-300', className)}
    >
      {children}
    </div>
  );
}
