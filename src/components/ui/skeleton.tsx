/**
 * Skeleton — a square, flat loading placeholder (DESIGN §1).
 *
 * No rounded corners and no shadow, matching every other surface.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';

function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn('animate-pulse bg-white/10', className)}
      {...props}
    />
  );
}

export { Skeleton };
