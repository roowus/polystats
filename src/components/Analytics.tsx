import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Google Analytics for the SPA: pushes exactly one `page_view` per navigation.
 *
 * This is the single page_view source. The gtag snippet in index.html runs only
 * on the production hostname and sets `send_page_view: false`, so it never
 * reports a page_view of its own — this component does, for every route change
 * (including the initial one). In dev/CI `window.dataLayer` is absent, so the
 * push is skipped rather than throwing.
 *
 * The last-reported path is tracked in a ref so a re-render, an accidental
 * remount, or React StrictMode's double-invoked effect cannot report the same
 * navigation twice.
 */
export default function Analytics() {
  const location = useLocation();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    const path = location.pathname + location.search;
    if (lastPath.current === path) return;

    const w = window as unknown as { dataLayer?: unknown[] };
    if (!w.dataLayer) return;

    lastPath.current = path;
    w.dataLayer.push({
      event: 'page_view',
      page_path: path,
      page_title: document.title,
    });
  }, [location]);

  return null;
}
