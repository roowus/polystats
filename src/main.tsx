import { StrictMode, Suspense, lazy, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  createBrowserRouter,
  Outlet,
  RouterProvider,
  type RouteObject,
} from "react-router-dom";
import { AppProviders } from "./app/providers";
import { RouteFallback } from "./app/route-fallback";
import "./index.css";

// Route-level code splitting: each page is its own chunk, so a visitor only
// downloads the page they open (plus the shared runtime) instead of the whole
// app up front.
const Home = lazy(() => import("./features/home"));
const HowToUse = lazy(() => import("./features/how-to-use"));
const Leaderboard = lazy(() => import("./features/leaderboard"));
const Utils = lazy(() => import("./features/utils"));
const UserPage = lazy(() => import("./features/user"));
const TotwPage = lazy(() => import("./features/totw"));
const WrPage = lazy(() => import("./features/wr"));
const ComparePage = lazy(() => import("./features/compare"));
const HistoryPage = lazy(() => import("./features/history"));
const NotFound = lazy(() => import("./components/NotFound"));
const Analytics = lazy(() => import("./components/Analytics"));

/** Wrap a lazily-loaded route in its own Suspense boundary. */
function page(node: ReactNode): ReactNode {
  return <Suspense fallback={<RouteFallback />}>{node}</Suspense>;
}

/**
 * Root layout.
 *
 * Analytics is mounted here — once, above the routes — rather than as a
 * catch-all route: it still reports a page_view on every route change, while
 * `path="*"` is left free to render the real 404 page. Its own Suspense
 * boundary falls back to null, so the tiny analytics chunk never blocks the
 * page or flashes a spinner.
 */
function RootLayout() {
  return (
    <>
      <Suspense fallback={null}>
        <Analytics />
      </Suspense>
      <Outlet />
    </>
  );
}

/**
 * The route table. Exported so tests can drive the real configuration through
 * `createMemoryRouter` instead of re-declaring it.
 */
export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    children: [
      { path: "/", element: page(<Home />) },
      { path: "/user/:userId?", element: page(<UserPage />) },
      { path: "/totw", element: page(<TotwPage />) },
      { path: "/wr", element: page(<WrPage />) },
      { path: "/compare", element: page(<ComparePage />) },
      { path: "/history", element: page(<HistoryPage />) },
      { path: "/how-to-use", element: page(<HowToUse />) },
      { path: "/leaderboard", element: page(<Leaderboard />) },
      { path: "/utils", element: page(<Utils />) },
      // A real 404 instead of the blank page the old catch-all rendered.
      { path: "*", element: page(<NotFound />) },
    ],
  },
];

const rootElement = document.getElementById("root");
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <AppProviders>
        <RouterProvider router={createBrowserRouter(routes)} />
      </AppProviders>
    </StrictMode>
  );
}
