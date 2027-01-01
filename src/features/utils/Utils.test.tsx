import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import Utils from './Utils';
import { CopyButton } from '@/components/ui/copy-button';

const CAR_COLORS = ['112233', '445566', '778899', 'aabbcc'];

/**
 * Serialise four RRGGBB colours the way the API does: a 4-byte header
 * (version/pattern/rims/exhaust) then four little-endian BGR triples, base64'd.
 * `decodeCarStyle` reverses exactly this.
 */
function carStyleFor(colors: string[]): string {
  const bytes = [0, 0, 0, 0];
  for (const hex of colors) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    bytes.push(b, g, r);
  }
  return btoa(String.fromCharCode(...bytes));
}

/** jsdom has no navigator.clipboard; install (or clear) one per test. */
function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true, writable: true });
}

function renderUtils() {
  return render(
    <MemoryRouter>
      <Utils />
    </MemoryRouter>
  );
}

/**
 * Stub the API and drive the page until a user's colour swatches render.
 *
 * `userEvent.setup()` installs its own `navigator.clipboard`, so a test that
 * wants a specific clipboard must call `setClipboard()` *after* this resolves,
 * not before — otherwise setup() clobbers the stub.
 */
async function driveToSwatches() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = decodeURIComponent(String(input));
      if (url.includes('/user?')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ nickname: 'Alice', carStyle: carStyleFor(CAR_COLORS), isVerifier: true }),
        } as unknown as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
    })
  );

  const user = userEvent.setup();
  renderUtils();
  await user.type(screen.getByPlaceholderText('User Token'), 'my-token');
  await user.click(screen.getByRole('button', { name: /get user id/i }));
  await screen.findByRole('button', { name: 'Copy colour #112233' });
  return user;
}

afterEach(() => {
  vi.unstubAllGlobals();
  setClipboard(undefined);
  delete (document as unknown as Record<string, unknown>).execCommand;
});

describe('Utils page — canonical shell (fix #1)', () => {
  it('renders through PageShell/PageTitle on the flat panel surface', () => {
    const { container } = renderUtils();
    expect(screen.getByRole('heading', { level: 1, name: 'Utils' })).toBeInTheDocument();
    expect(container.querySelector('.pt-page')).not.toBeNull();
    expect(container.querySelector('.pt-panel')).not.toBeNull();
  });

  it('uses no rounded corners or drop shadows', () => {
    const { container } = renderUtils();
    expect(container.innerHTML).not.toMatch(/rounded-(?!none)/);
    expect(container.innerHTML).not.toMatch(/drop-shadow/);
    expect(container.innerHTML).not.toMatch(/\bshadow-(?!none)/);
  });
});

describe('Utils page — focus indicators (fix #2)', () => {
  it('never uses a bare focus:outline-none / focus:ring-0', () => {
    const { container } = renderUtils();
    expect(container.innerHTML).not.toContain('focus:outline-none');
    expect(container.innerHTML).not.toContain('focus:ring-0');
  });
});

describe('Utils page — colour swatches (fix #3)', () => {
  it('renders each swatch as a labelled button', async () => {
    await driveToSwatches();
    const swatch = screen.getByRole('button', { name: 'Copy colour #112233' });
    expect(swatch.tagName).toBe('BUTTON');
    expect(screen.getByRole('button', { name: 'Copy colour #aabbcc' })).toBeInTheDocument();
  });

  it('copies a swatch colour and confirms it', async () => {
    const user = await driveToSwatches();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    await user.click(screen.getByRole('button', { name: 'Copy colour #112233' }));

    expect(writeText).toHaveBeenCalledWith('#112233');
    expect(await screen.findByText(/Copied: #112233/)).toBeInTheDocument();
  });

  it('activates a swatch from the keyboard', async () => {
    const user = await driveToSwatches();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    const swatch = screen.getByRole('button', { name: 'Copy colour #445566' });
    swatch.focus();
    await user.keyboard('{Enter}');

    expect(writeText).toHaveBeenCalledWith('#445566');
  });

  it('falls back to execCommand when the Clipboard API is unavailable', async () => {
    const user = await driveToSwatches();
    setClipboard(undefined);
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true, writable: true });

    await user.click(screen.getByRole('button', { name: 'Copy colour #778899' }));

    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(await screen.findByText(/Copied: #778899/)).toBeInTheDocument();
  });

  it('stays silent (no crash, no popup) when no copy route works', async () => {
    const user = await driveToSwatches();
    setClipboard(undefined);
    Object.defineProperty(document, 'execCommand', {
      value: vi.fn().mockReturnValue(false),
      configurable: true,
      writable: true,
    });

    await user.click(screen.getByRole('button', { name: 'Copy colour #112233' }));

    expect(screen.queryByText(/^Copied:/)).not.toBeInTheDocument();
  });
});

describe('Utils page — User ID copy', () => {
  it('copies the resolved User ID', async () => {
    const user = await driveToSwatches();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    await user.click(screen.getByRole('button', { name: 'Copy User ID' }));

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0][0]).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('CopyButton — shared primitive (fix #4)', () => {
  it('renders a button carrying the caller-provided accessible name', () => {
    render(
      <CopyButton text="#abcdef" aria-label="Copy colour #abcdef">
        sw
      </CopyButton>
    );
    const btn = screen.getByRole('button', { name: 'Copy colour #abcdef' });
    expect(btn).toHaveAttribute('data-slot', 'copy-button');
    expect(btn).toHaveAttribute('type', 'button');
  });

  it('shows a custom confirmation label', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });

    render(<CopyButton text="raw" label="Nice">copy</CopyButton>);
    await user.click(screen.getByRole('button', { name: 'copy' }));

    expect(writeText).toHaveBeenCalledWith('raw');
    expect(await screen.findByText(/Copied: Nice/)).toBeInTheDocument();
  });
});
