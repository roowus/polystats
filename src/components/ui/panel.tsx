/**
 * Panel — the canonical flat navy surface (DESIGN §1/§2).
 *
 * Square corners, 2px border, panel shade. `.pt-panel` (index.css) carries the
 * exact background/border so the look is defined once in the palette, not here.
 */
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const panelVariants = cva('pt-panel rounded-none', {
  variants: {
    padding: {
      default: 'p-4',
      none: 'p-0',
      sm: 'p-3',
    },
  },
  defaultVariants: {
    padding: 'default',
  },
});

function Panel({
  className,
  padding,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof panelVariants>) {
  return (
    <div
      data-slot="panel"
      className={cn(panelVariants({ padding }), className)}
      {...props}
    />
  );
}

export { Panel };
