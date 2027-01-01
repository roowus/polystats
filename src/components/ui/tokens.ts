/**
 * Layout tokens — the single source of truth for page width, the nav height
 * offset, and the type scale.
 *
 * Lives here (a leaf module) so UI primitives can import the tokens without a
 * cycle through `shell.tsx`; `shell.tsx` re-exports them, and that is the path
 * pages use.
 */

/**
 * Single source of truth for content width.
 *
 * Every page container, panel, and the nav use this, so panels stay aligned
 * instead of each page picking its own max-width.
 */
export const PAGE_WIDTH = 'mx-auto w-full max-w-[1600px] px-4 sm:px-6';

/**
 * Height of the fixed top navigation bar.
 *
 * Reads `--pt-nav-h` from index.css, so the bar and the page offset can never
 * drift apart. Used by Navigation.tsx.
 */
export const NAV_HEIGHT = 'h-[var(--pt-nav-h)]';

/**
 * The one page top offset.
 *
 * `.pt-page` (index.css) clears the fixed nav and adds the standard 2.5rem of
 * breathing room. `PageShell` applies it for you; a page that renders its own
 * chrome instead of `PageShell` must add this class so every page agrees on
 * where content starts.
 */
export const PAGE_OFFSET = 'pt-page';

/**
 * Type scale.
 *
 * Sizes are generous on purpose: panels carry real padding, so small text left
 * a lot of dead space. Body copy is 16px, secondary 15px, and the smallest tier
 * is 13px (previously 10-11px, which was unreadable).
 */
export const TEXT = {
  /** Page title */
  title: 'font-game text-4xl font-bold uppercase tracking-wide sm:text-5xl',
  /** Sub-heading under a page title */
  subtitle: 'text-base text-zinc-300',
  /** Panel / section heading */
  heading: 'font-game text-2xl font-bold uppercase tracking-wide',
  /** Stat label, table header, small caps */
  label: 'text-[13px] font-semibold uppercase tracking-wider text-zinc-300',
  /** Default body copy */
  body: 'text-base text-zinc-200',
  /** Secondary copy */
  muted: 'text-[15px] text-zinc-300',
  /** Numeric / time values */
  value: 'text-2xl font-semibold tabular-nums',
} as const;
