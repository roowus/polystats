/**
 * PolyStats design language — the public path to the shared UI primitives.
 *
 * Rules (see docs/DESIGN.md):
 *  - Flat surfaces, square corners. No border-radius anywhere (the sole
 *    exception is the data-driven MedalBadge pill and the Spinner ring).
 *  - Three PolyTrack shades only: base #212b58, panel #102052, accent #1a2450.
 *  - Extra-dark #102052 is reserved for INPUTS; panels use it too, chrome uses base.
 *  - Borders are subtle: white/10 default, white/25 for the selected state.
 *    Never pure white, never bright/neon rings.
 *  - All text is white; secondary text is #cfcfe4 / #e2e2f0.
 *  - Parallelograms (pt-skew) only in the top navigation bar.
 *  - Body font is ForcedSquare everywhere, including inputs and numbers.
 *
 * The primitives themselves live in `src/components/ui/` (the canonical
 * shadcn-style layer); this module re-exports them so existing imports from
 * `@/components/ui-system` keep working.
 */
import { useReducedMotion as useFramerReducedMotion } from 'framer-motion';

export { Chip, SortButton } from './ui/chip';
export { SectionHeader } from './ui/section-header';
export { TextField } from './ui/text-field';

/**
 * True when the user has asked their OS for reduced motion.
 *
 * index.css already neutralises CSS transitions and animations under
 * `prefers-reduced-motion`, but framer-motion animates through inline styles
 * (JS), which that media query cannot reach. Pages that use `motion.*` must
 * gate their animation on this hook:
 *
 *   const reduce = usePrefersReducedMotion();
 *   <motion.div initial={reduce ? false : 'hidden'} animate="visible" />
 *
 * It wraps framer-motion's own hook so the whole app reads one signal.
 */
export function usePrefersReducedMotion(): boolean {
  return useFramerReducedMotion() ?? false;
}

export const COLORS = {
  base: '#212b58',
  panel: '#102052',
  accent: '#1a2450',
  border: 'rgba(255,255,255,0.10)',
  borderSelected: 'rgba(255,255,255,0.25)',
} as const;
