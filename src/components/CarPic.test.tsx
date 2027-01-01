import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { CarPic, carImageUrl, recolourPattern } from './CarPic';

const STYLE = 'AAQAAAAAAI4AU44AUwAAAA';

// Pattern indices no other test uses, so the module-level atlas cache is cold for
// their paths when these tests run. OUTLINE_ALT is the same pattern (and so the
// same atlas file) in a different palette.
const OUTLINE_STYLE = 'AA8AADMiEWZVRJmId8y7qg'; // pattern 15
const OUTLINE_ALT = 'AA8AAAAA_wD_AP8AAP___w';   // pattern 15, different colours
const CIRCLES_STYLE = 'AA0AAEQzIndmVQCZiN3Muw'; // pattern 13

describe('carImageUrl', () => {
  it('points at the worker render route for any style', () => {
    // Deliberately not gated on a known-styles list: the browser asks for any
    // style and falls back on a 404, so coverage grows without a site deploy.
    expect(carImageUrl(STYLE)).toContain(`/car/${STYLE}.png`);
  });

  it('percent-encodes the style', () => {
    expect(carImageUrl('a/b')).toContain('/car/a%2Fb.png');
  });

  it('returns null when there is no style', () => {
    expect(carImageUrl(null)).toBeNull();
    expect(carImageUrl(undefined)).toBeNull();
    expect(carImageUrl('')).toBeNull();
  });
});

describe('CarPic', () => {
  it('requests the native render for a known style', () => {
    const { container } = render(<CarPic carStyle={STYLE} size={40} />);
    const img = container.querySelector('img');
    expect(img).toBeTruthy();
    expect(img?.getAttribute('src')).toContain(`/car/${STYLE}.png`);
    expect(img?.getAttribute('width')).toBe('40');
    expect(img?.getAttribute('loading')).toBe('lazy');
  });

  it('falls back to the rasteriser when the render fails to load', () => {
    // A style with no render yet returns 404; that must not leave a broken image.
    const { container } = render(<CarPic carStyle={STYLE} />);
    const img = container.querySelector('img');
    expect(img).toBeTruthy();
    fireEvent.error(img!);
    expect(container.querySelector('img')).toBeNull();
    // The fallback is a canvas: the mesh is rasterised rather than painted as
    // SVG polygons, because the model's parts interpenetrate and painter's
    // algorithm cannot order them. See carRaster.ts.
    expect(container.querySelector('canvas')).toBeTruthy();
  });

  it('renders the rasterised fallback directly when there is no style', () => {
    const { container } = render(<CarPic carStyle={null} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('canvas')).toBeTruthy();
  });

  it('retries the image after the style changes', () => {
    const { container, rerender } = render(<CarPic carStyle={STYLE} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('canvas')).toBeTruthy();

    // A different style is a different render, so the image should be attempted
    // again rather than staying on the previous fallback.
    rerender(<CarPic carStyle="AAAAAP___wAAAAAAAP___w" />);
    expect(container.querySelector('img')).toBeTruthy();
  });
});

describe('CarCanvas atlas cache', () => {
  // CarPic shows the native <img> first and only falls back to the canvas once it
  // errors, which is where the atlas is fetched.
  const renderFallback = (style: string) => {
    const utils = render(<CarPic carStyle={style} size={40} />);
    fireEvent.error(utils.container.querySelector('img')!);
    return utils;
  };

  it('fetches a pattern atlas once, however many cars mount', async () => {
    // The search dropdown mounts a CarPic per result and re-mounts them on every
    // keystroke. Without a module-level cache each mount re-fetched the atlas;
    // this pins that a second mount of the same car fetches nothing.
    const fetchSpy = vi.fn(async (url: string) => ({
      ok: true,
      text: async () => `<!-- ${url} --><svg><rect fill="#f00"/></svg>`,
    }));
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const first = renderFallback(OUTLINE_STYLE);
      await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
      expect(String(fetchSpy.mock.calls[0][0])).toContain('pattern_outline.svg');
      expect(first.container.querySelector('canvas')).toBeTruthy();

      // Same car again: the decoded atlas is cached, so no new request.
      first.unmount();
      const second = renderFallback(OUTLINE_STYLE);
      await Promise.resolve();
      expect(second.container.querySelector('canvas')).toBeTruthy();

      // Same pattern file in a different palette: the recoloured pixels differ,
      // but the SVG text is cached, so the network is still untouched.
      second.unmount();
      const third = renderFallback(OUTLINE_ALT);
      await Promise.resolve();
      expect(third.container.querySelector('canvas')).toBeTruthy();

      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('still draws a flat car when the atlas cannot be fetched', async () => {
    // A missing pattern file must leave a coloured car, not a blank card or a
    // crash: the fetch failure resolves to "no atlas" and the flat render stands.
    const fetchSpy = vi.fn(async () => {
      throw new Error('offline');
    });
    vi.stubGlobal('fetch', fetchSpy);
    try {
      const { container } = renderFallback(CIRCLES_STYLE);
      await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
      expect(container.querySelector('canvas')).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('recolourPattern', () => {
  it('substitutes the three placeholder colours', () => {
    const out = decodeURIComponent(
      recolourPattern('<svg><rect fill="#f00"/><rect fill="#0f0"/><rect fill="#00f"/></svg>', '#123456', '#abcdef', '#000000')
    );
    expect(out).toContain('#123456');
    expect(out).toContain('#abcdef');
    expect(out).not.toMatch(/#f00(?![0-9a-fA-F])/);
    expect(out).not.toMatch(/#0f0(?![0-9a-fA-F])/);
    expect(out).not.toMatch(/#00f(?![0-9a-fA-F])/);
  });

  it('leaves no raw green in the gradient atlas, whatever the palette', () => {
    // The gradient atlas ships opaque green and olive patches (#14ec00, #5a0,
    // #986700) that are not placeholders. Untouched they painted raw green
    // wedges onto the car no matter which colours the player had chosen, which
    // is what showed up on the profile card.
    const atlas = readFileSync('public/patterns/pattern_gradient.svg', 'utf8');
    const out = decodeURIComponent(recolourPattern(atlas, '#ff0000', '#ffffff', '#000000'));
    expect(out).not.toMatch(/#14ec00/i);
    expect(out).not.toMatch(/#5a0(?![0-9a-fA-F])/i);
    expect(out).not.toMatch(/#986700/i);
    // The player's own colours survive the pass.
    expect(out).toMatch(/#ff0000/i);
    expect(out).toMatch(/#ffffff/i);
  });

  it('strips the XML declaration, which is invalid inside a data URI', () => {
    // recolourPattern returns a full data URI, so the SVG is the part after the
    // comma.
    const uri = recolourPattern('<?xml version="1.0"?><svg/>', '#111111', '#222222', '#333333');
    expect(uri.startsWith('data:image/svg+xml;utf8,')).toBe(true);
    const out = decodeURIComponent(uri.slice('data:image/svg+xml;utf8,'.length));
    expect(out).not.toContain('<?xml');
    expect(out.trim().startsWith('<svg')).toBe(true);
  });
});
