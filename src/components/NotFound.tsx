import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Navigation from './Navigation';
import { PageShell } from './shell';

/**
 * 404 page for any unmatched route.
 *
 * Previously the catch-all (`path="*"`) mapped to Analytics, which renders
 * null, so an unknown URL produced a blank page. Analytics now lives in the
 * root layout in `main.tsx` (so it still reports a page_view on every route)
 * and this page owns the catch-all.
 */
export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#212b58] text-white">
      <Navigation />
      <PageShell>
        <div className="mx-auto max-w-xl pt-16 text-center">
          <p className="font-game text-5xl font-bold uppercase tracking-widest text-[#7f9cf5]">
            404
          </p>
          <h1 className="mt-4 font-game text-3xl font-bold uppercase tracking-wide text-white">
            Page not found
          </h1>
          <p className="mt-3 text-base text-zinc-400">
            We couldn’t find that page. It may have moved, or the link may be out of date.
          </p>
          <Link
            to="/"
            className="mt-8 inline-flex items-center gap-2 border-2 border-white/25 bg-transparent px-5 py-2.5 text-[15px] font-semibold uppercase tracking-wide text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to home
          </Link>
        </div>
      </PageShell>
    </div>
  );
}
