/**
 * @deprecated shadcn-era primitive.
 *
 * Canonical input is `TextField` in `@/components/ui-system`. Kept
 * DESIGN-compliant (flat, square, panel shade, AA placeholder) for the
 * not-yet-migrated pages. See docs/DESIGN.md §4.
 */
import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-9 w-full min-w-0 border-2 border-white/20 bg-[#102052] px-3 py-1 text-base text-white transition-colors placeholder:text-[#9a9ab8] selection:bg-[#1a2450] selection:text-white file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        "focus-visible:border-white/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/60",
        "aria-invalid:border-red-400",
        className
      )}
      {...props}
    />
  )
}

export { Input }
