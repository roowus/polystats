/**
 * CopyButton — the app's single copy primitive (DESIGN §1/§2).
 *
 * A button that writes `text` to the clipboard and shows a transient
 * "Copied: …" confirmation. It replaces the `CopyPopup` that was duplicated
 * verbatim in Utils.tsx and Leaderboard.tsx, so the copy behaviour and its
 * confirmation live in one place.
 *
 * Callers own the content and the look — a colour swatch, a link-style control,
 * … — while the button keeps the shared focus-visible outline and the copy +
 * confirmation. The confirmation is a flat navy, square, shadow-less toast that
 * uses the shared `pt-enter` entrance (CSS, so it honours reduced motion).
 *
 * Copying prefers the async Clipboard API and falls back to a hidden textarea +
 * `document.execCommand('copy')` where that is unavailable (insecure contexts,
 * older browsers, jsdom). If neither route works it stays silent rather than
 * throwing, so a failed copy never breaks the page.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type MouseEvent,
} from 'react';

import { cn } from '@/lib/utils';

/** Best-effort clipboard write. Resolves `true` only when the text was copied. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard API present but refused (permissions, insecure context) —
    // fall through to the legacy path below.
  }

  try {
    if (typeof document === 'undefined' || typeof document.execCommand !== 'function') {
      return false;
    }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export interface CopyButtonProps extends ComponentPropsWithoutRef<'button'> {
  /** Text placed on the clipboard when the button is pressed. */
  text: string;
  /** Message shown in the confirmation popup; defaults to `text`. */
  label?: string;
  /** How long the confirmation stays up, in ms. */
  timeoutMs?: number;
}

export function CopyButton({
  text,
  label,
  timeoutMs = 2000,
  className,
  onClick,
  children,
  ...props
}: CopyButtonProps) {
  const [copied, setCopied] = useState<string | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    },
    []
  );

  const handleClick = useCallback(
    async (event: MouseEvent<HTMLButtonElement>) => {
      onClick?.(event);
      const ok = await copyText(text);
      if (!ok) return;
      setCopied(label ?? text);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => setCopied(null), timeoutMs);
    },
    [text, label, timeoutMs, onClick]
  );

  return (
    <>
      <button
        type="button"
        data-slot="copy-button"
        onClick={handleClick}
        className={cn(
          'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70',
          className
        )}
        {...props}
      >
        {children}
      </button>
      {copied !== null && (
        <div
          role="status"
          data-slot="copy-popup"
          className="pt-enter fixed bottom-4 left-1/2 z-50 -translate-x-1/2 border-2 border-white/25 bg-[#102052] px-4 py-2 text-[15px] text-white"
        >
          Copied: {copied}
        </div>
      )}
    </>
  );
}
