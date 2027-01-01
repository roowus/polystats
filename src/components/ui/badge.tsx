/**
 * Badge — a small square status label (DESIGN §1/§2).
 *
 * Square, flat, one of the three palette shades. Not a pill: the only pill in
 * the app is MedalBadge, whose tint is data-driven.
 */
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 border-2 px-2 py-0.5 text-[13px] font-semibold uppercase tracking-wider whitespace-nowrap',
  {
    variants: {
      variant: {
        default: 'border-white/25 bg-[#1a2450] text-white',
        outline: 'border-white/25 bg-transparent text-zinc-200',
        muted: 'border-transparent bg-transparent text-zinc-300',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge };
