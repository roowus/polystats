/**
 * @deprecated shadcn-era primitive.
 *
 * The canonical PolyStats primitives are in `@/components/ui-system`
 * (Chip, SortButton, TextField) and `@/components/shell` (Panel, PageShell,
 * StatTile, …). This file is kept DESIGN-compliant — square corners, flat
 * surfaces, DESIGN tokens, a visible focus ring — so the not-yet-migrated
 * pages keep rendering, but new code should not import it.
 * See docs/DESIGN.md §4.
 */
import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap text-[15px] font-semibold uppercase tracking-wide transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 aria-invalid:border-red-400",
  {
    variants: {
      variant: {
        default:
          "border-2 border-white/35 bg-[#212b58] text-white hover:border-white hover:bg-[#1a2450]",
        destructive:
          "border-2 border-red-400/60 bg-[#212b58] text-red-200 hover:bg-red-500/20 hover:text-white",
        outline:
          "border-2 border-white/25 bg-transparent text-white hover:bg-white/10",
        secondary:
          "border-2 border-white/25 bg-[#1a2450] text-white hover:bg-white/10",
        ghost:
          "border-2 border-transparent text-white hover:bg-white/10",
        link: "text-white underline underline-offset-4 hover:text-[#cfcfe4]",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8  gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10  px-6 has-[>svg]:px-4",
        icon: "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : "button"

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
