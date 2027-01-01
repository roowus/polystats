# PolyStats design language

The single source of truth for UI in this repo. Every component must follow
these rules; new pages should reuse the primitives in
[`src/components/ui-system.tsx`](../src/components/ui-system.tsx) and
[`src/components/shell.tsx`](../src/components/shell.tsx) rather than
hand-rolling styles.

## 1. Shape

- **Square corners everywhere.** No `rounded-*` classes on app components.
  (Shadcn primitives have had their radii stripped to match.)
- **Parallelograms are navigation-only.** `pt-nav-item` (desktop tabs) and
  `pt-skew` are used in the top bar and nowhere else. Both skew the box by
  `-6deg` and counter-skew the content by `+6deg`, so labels/icons stay
  upright. `pt-nav-item` is a no-op below `lg`, where the nav is a plain
  stacked list.
- Cards, tables and panels are plain flat rectangles with a 2px border.

### Legacy shadcn primitives (deprecated)

`src/components/ui/*` (button, card, input, label, alert, select, switch) are
**deprecated**. They have been stripped of their shadcn styling so they are
square, flat, use DESIGN tokens and show a visible focus ring, but they are not
the design system. New code — and the rebuilt pages — must use the primitives
in `src/components/ui-system.tsx` and `src/components/shell.tsx`.

## 2. Colour

Only three PolyTrack shades plus white text:

| Token | Value | Used for |
| --- | --- | --- |
| base | `#212b58` | page background, nav bar |
| panel | `#102052` | panels, cards, **and input/select fields** |
| accent | `#1a2450` | selected chip / nav tab fill |
| timestamp | `#d9b878` | "data as of" lines |

Borders: `border-white/10` by default, `border-white/25` for the **selected**
state. Never pure white, never bright or neon rings, never purple/blue accents.

Text: white primary; `#e2e2f0` secondary; `#cfcfe4` tertiary. No gray-on-gray.

Placeholders and other "dimmed but readable" text use `#9a9ab8` (the
`--pt-placeholder` token), which measures ~5.7:1 on the panel shade and clears
WCAG AA. Do not go darker — the old `#6f6f92` was ~3:1 and failed.

The tokens above live once, in `:root` in `src/index.css`. That file is the
only palette; there is no light/dark switch.

## 3. Type

- Body font is **ForcedSquare** (self-hosted, see `public/forced_square.woff2`),
  applied to body text, inputs, and numeric/time values.
- Page titles: `font-game`, uppercase, 4xl-5xl.
- Panel section headers: `SectionHeader` (2xl, uppercase, tracking-wide, 2px
  underline border).
- Numbers and times keep `tabular-nums` for column alignment.

### Scale

Use the `TEXT` tokens in `src/components/shell.tsx`. Do not hand-write sizes.

| Token | Size | Used for |
| --- | --- | --- |
| `TEXT.title` | 36-48px | page title |
| `TEXT.heading` | 24px | panel / section heading |
| `TEXT.value` | 24px | stat and metric values |
| `TEXT.body` | 16px | default body copy |
| `TEXT.muted` | 15px | secondary copy |
| `TEXT.label` | 13px | stat labels, table headers, small caps |
| `.text-timestamp` | 14px | "Data as of" lines |

**13px is the floor.** Nothing on the site renders smaller. Earlier revisions
used 10-11px labels next to 16-40px panel padding, which read as mostly empty
boxes; sizes are deliberately paired with tight padding now.

### Padding

Panels are dense on purpose. A single line of text gets a compact strip
(`px-4 py-5`), not a tall box. Reserve `p-4`/`p-5` for panels with several rows
of content, and avoid `p-8`+ entirely.

## 4. Components

| Primitive | Purpose |
| --- | --- |
| `PageShell` / `PageTitle` | page chrome: background, max-width container, title block |
| `Panel` | flat panel (2px border, panel shade) |
| `StatTile` | label + value metric tile |
| `Chip` | filter/selector chip; identical active state on every page |
| `SortButton` | small sort switcher used beside chips |
| `SectionHeader` | header row inside a panel |
| `TextField` | standard text input (panel shade) |
| `Freshness` | tan "Data as of …" timestamp line |
| `MedalBadge` | medal pill |
| `Spinner` / `ErrorNote` | loading and error states |

## 5. Layout

- Every page renders `<Navigation />` then `<PageShell>` with a `PageTitle`.
- **One top offset.** The fixed nav is `--pt-nav-h` (`3.5rem`) tall; the
  `.pt-page` class (`padding-top: calc(var(--pt-nav-h) + 2.5rem)`) clears it
  and adds the standard 40px. `PageShell` applies `.pt-page` for you. A page
  that renders its own chrome instead of `PageShell` **must** add the
  `PAGE_OFFSET` token (`'pt-page'`, exported from `shell.tsx`) rather than
  hand-writing `pt-20`/`pt-24`. Never hard-code a nav offset again.
- Content container: the `PAGE_WIDTH` token (`mx-auto w-full max-w-[1600px]
  px-4 sm:px-6`), shared by the nav bar and every page so they stay aligned.
- Tables live in a `Panel` with `SectionHeader`; row hover is `hover:bg-white/5`.

## 6. Motion

- One entrance animation: the `pt-enter` class (fade + 10px rise).
- Respect `prefers-reduced-motion`. `index.css` neutralises CSS transitions and
  animations, but **framer-motion animates with inline styles (JS) that the
  media query cannot reach.** Any page using `motion.*` must gate its animation
  on the `usePrefersReducedMotion()` hook exported from
  `src/components/ui-system.tsx`:

  ```tsx
  const reduce = usePrefersReducedMotion();
  <motion.div initial={reduce ? false : 'hidden'} animate="visible" />
  ```

- No layout-thrashing animations, no springy scale effects on page content.

## 7. Accessibility

- Every interactive control has an accessible name at every width. Nav items
  carry an `aria-label` and a visible, single-line label; the mobile nav is a
  labelled disclosure (`aria-expanded` / `aria-controls`).
- Focus is always visible: use `focus-visible:outline-2 outline-offset-2
  outline-white/70`. Never `focus:outline-none` / `focus:ring-0` without a
  visible replacement.

## 8. Known platform limitation: car images

PolyTrack has **no API that returns a car PNG**. The game renders car
thumbnails client-side: the renderer takes a `carStyle`, draws it with WebGL,
and calls `canvas.toDataURL()` (verified in `main.bundle.js`). Anything you see
as a `data:image/png;base64,…` car image was produced in-browser by that
renderer.

PolyStats therefore draws an approximation: `CarPic` decodes the 16-byte
`carStyle` (pattern, rims, exhaust, four RGB colours) and renders a stylised
top-down open-wheel car in SVG using those colours. Replacing this with the
exact game render would require porting the game's WebGL car renderer.
