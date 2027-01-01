# PolyStats

Statistics dashboard for [PolyTrack](https://www.kodub.com/apps/polytrack) — look up
user stats across every official and community track, browse leaderboards, and find
user IDs by rank.

Built with React 19, TypeScript, Vite and Tailwind CSS v4.

## Architecture (two repos)

PolyStats is split across two repositories:

| Repo | Role |
| --- | --- |
| **this repo** (`roowus/polystats`) | The frontend SPA. Deployed to Vercel at <https://polystats.roow.us>. |
| [`roowus/polystats-proxy`](https://github.com/roowus/polystats-proxy) | The backend: a Cloudflare Worker at `polystats-proxy.roowus.workers.dev` with D1 (database), R2 (car images), a `/catalog` + `/car` API, and cron jobs that ingest the PolyTrack API. |

PolyTrack's own API (`https://vps.kodub.com/v6/`, game version **0.6.x**) only serves
requests whose `Origin` header is the game's own origin, so browser requests from this
site must go through the backend worker, which adds the correct `Origin` header and
caches/aggregates the data in D1.

> The backend is **not** in this repo. An older single-file CORS-proxy copy used to live
> in `worker/` here; it was never the deployed worker and has been removed to stop the
> documentation from pointing at it.

### Key modules (frontend)

| Module | Purpose |
| --- | --- |
| `src/lib/polytrack.ts` | API client: URL builders, typed fetchers, response normalisation, car-style decoding, time formatting |
| `src/lib/catalog.ts`, `src/lib/liveTracks.ts` | Track catalog (official + community) with current v6 track IDs |
| `src/components/` | UI: user stats viewer, leaderboard browser, utils (user-ID finder) |

## Frontend architecture

The app is a React 19 SPA with three layers, from the outside in.

### 1. Server state — TanStack Query

Server data is read through TanStack Query, never fetched by hand in a
component. The pieces:

| Path | Role |
| --- | --- |
| `src/app/queryClient.ts` | The one `QueryClient`: `staleTime` 30s, `gcTime` 5 min, no refetch-on-focus, and the shared retry policy. |
| `src/app/providers.tsx` | `AppProviders` — mounts `QueryClientProvider`. Wrapped around the router in `src/main.tsx`. |
| `src/lib/query/keys.ts` | Stable query keys, derived only from a fetcher's arguments. |
| `src/lib/query/http.ts` | `ApiError` (status + `Retry-After`), `fetchJson`, abort/status helpers. |
| `src/lib/query/retry.ts` | `shouldRetry` / `retryDelay`: never retry 4xx or aborts, retry 429/5xx a bounded number of times, honouring `Retry-After`. |
| `src/lib/query/use*.ts` | One hook per resource: `useLeaderboard`, `useTotw`, `useWorldRecords`, `useCatalog`, `useStatus`, `useUserProfile`. |

**How a page migrates to it.** Replace the `useState` + `useEffect` + manual
fetch with the matching hook:

```tsx
// before: local state, a manual effect, a manual retry loop
const [data, setData] = useState<LeaderboardData | null>(null);
useEffect(() => { fetchLeaderboard({ trackId }).then(setData); }, [trackId]);

// after: cached, deduplicated, retried and cancelled by the QueryClient
const { data, isPending, error } = useLeaderboard({ trackId, amount: 50 });
```

The hooks return TanStack's standard `UseQueryResult` (`data`, `isPending`,
`isError`, `error`, `refetch`), so the page keeps its own loading/error UI.

> **Not yet migrated:** the streaming user scan in `src/hooks/useUserStats.ts`
> still fetches per-track imperatively through `fetchWithRetry`, because it
> needs bounded concurrency, abort-on-new-scan and per-request progress that do
> not map onto a single query. Routing its per-track fetches through
> `queryClient.fetchQuery` (so scans share the cache and dedupe with the
> `useWorldRecords` hook) is a planned follow-up; it is left alone here rather
> than half-done.

### 2. Route-level code splitting

`src/main.tsx` loads every page with `React.lazy` inside a `Suspense` boundary
(`RouteFallback` in `src/app/route-fallback.tsx`), so each page is its own
chunk and a visitor downloads only the page they open.

### 3. Component layer — shadcn/ui on the PolyTrack design tokens

`src/components/ui/` is the canonical component layer: shadcn-style primitives
built with CVA + Radix on the tokens in `src/index.css` (`docs/DESIGN.md`). It
is the implementation style only — the flat navy PolyTrack look is the brand:
square corners, three shades, a visible `focus-visible` outline, no shadows.

- Re-implemented app primitives: `panel`, `chip` (`Chip`/`SortButton`),
  `stat-tile`, `section-header`, `text-field`, `freshness`, `medal-badge`,
  `spinner`, `error-note`.
- Added primitives: `badge`, `table`, `tooltip`, `skeleton`, `separator`.

`src/components/shell.tsx` and `src/components/ui-system.tsx` re-export these,
so existing `@/components/shell` and `@/components/ui-system` imports keep
working. `shell.tsx` still owns the page chrome (`PageShell`, `PageTitle`) and
re-exports the layout tokens (`PAGE_WIDTH`, `NAV_HEIGHT`, `PAGE_OFFSET`,
`TEXT`), which are defined in `src/components/ui/tokens.ts`.

The proxy URL is resolved in this order:

1. `localStorage["polystats_proxy_url"]` (runtime override)
2. `VITE_PROXY_URL` build-time environment variable
3. `DEFAULT_PROXY_URL` in `src/lib/polytrack.ts`

## Development

```bash
npm install
npm run dev            # start dev server
npm test               # run Vitest suite
npm run test:watch     # watch mode
npm run test:coverage  # Vitest with V8 coverage (all of src/)
npm run lint           # ESLint
npm run build          # type-check (strict) + production build
npm run verify:ui      # build, boot `vite preview`, drive a headless Chromium
```

## Type checking

`tsc -b` builds the project references declared in `tsconfig.json`:

- `tsconfig.app.json` — the app (`src/`), **strict**, with `noUnusedLocals` and
  `noUnusedParameters`.
- `tsconfig.node.json` — the Vite config.

Both are `composite`, so `npm run build` and CI type-check the strict app config for
real; it is no longer possible for the lax top-level config to be the only one that runs.
To check the app config on its own: `npx tsc -p tsconfig.app.json --noEmit`.

## Deployment

**Vercel is the single production target** at <https://polystats.roow.us>. `vercel.json`
sets the SPA rewrite (all non-asset paths → `/index.html`) and long-lived cache headers
for `/cars/*` and `/assets/*`.

A second, conflicting GitHub Pages workflow (`deploy-pages.yml`) used to build without a
SPA fallback, without `VITE_PROXY_URL` (so it fell back to the broken default proxy), and
on a different Node version. It was removed: two deploy targets with divergent
assumptions produced a site that half-worked depending on which one last ran.

`VITE_PROXY_URL` is supplied by the Vercel project environment, not committed. If it is
unset, the build falls back to `DEFAULT_PROXY_URL` in `src/lib/polytrack.ts`.

## Analytics

Google Analytics is loaded **only in production**: the gtag snippet in `index.html`
checks `location.hostname === 'polystats.roow.us'` before injecting the script, so dev
servers, `vite preview`, CI and the Playwright runs never hit GA.

Page views are reported from a single place — `src/components/Analytics.tsx`, mounted on
every route. The gtag config in `index.html` sets `send_page_view: false` to suppress
gtag's own automatic initial `page_view`, so the initial load is counted once, not twice.

## Bundle size

The build used to emit a single JS chunk (~857 kB minified). Route-level
`React.lazy` (see **Frontend architecture §2**) now splits it: the shared runtime
stays in `index-*.js` (~342 kB min), the heaviest page code (`useUserStats`, the
streaming scan) is its own ~210 kB chunk, and each page is a small chunk
(`Home`, `Leaderboard`, `UserPage`, …) loaded on demand. Vite's 500 kB
`chunkSizeWarningLimit` is left at its default so any future regression stays
visible. If the common chunk grows again, the next lever is
`build.rollupOptions.output.manualChunks` to split the vendored libraries from
app code.

## Tests

The Vitest suite covers the API client (URL building, response normalisation, car-style
decoding, time formatting, hashing), the track catalog, and component rendering. CI
(`.github/workflows/ci.yml`, job `verify`) runs strict type-check, lint, tests and build
on every push and pull request.

`npm run verify:ui` is a DOM/style smoke test (navy background, no rounded boxes,
consistent filter chips, no console errors) that boots `vite preview` and drives a
headless Chromium. It is **not** part of the required `verify` job because it talks to
the live proxy and PolyTrack API, which makes it network-dependent; it runs on demand via
`.github/workflows/ui-verify.yml` (`workflow_dispatch`) and locally.

## API notes (v6)

- Base: `https://vps.kodub.com/v6/`, every request includes `version=0.6.3`
- `GET leaderboard?trackId&skip&amount&onlyVerified[&userTokenHash]` →
  `{ total, entries, userEntry }`
- `GET user?userToken` → `{ nickname, countryCode, carStyle, isVerifier }`
- `GET leaderboardUserEntry?trackId&userTokenHash&onlyVerified`
- `GET recordings?ids=a,b,c`
- `GET trackOfTheWeek`
- Entry times are milliseconds (field `frames`); entries expose `nickname` and a
  serialized `carStyle` string, which this app normalises to `name` and four
  hex `carColors`
- Track IDs are 64-character hex hashes; track IDs from the old 0.5.x API no
  longer resolve

See [`docs/POLYTRACK_API.md`](docs/POLYTRACK_API.md) for the full reverse-engineered
reference.
