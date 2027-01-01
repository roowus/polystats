import { describe, it, expect } from 'vitest';
import { recolourPattern, patternPath } from './CarPic';

describe('recolourPattern', () => {
  it('substitutes the atlas placeholder colours', () => {
    // The game's pattern files paint in placeholders and substitute them in the
    // engine: red is the body, green the accent, blue the frame.
    const atlas = '<svg><rect fill="#f00"/><path fill="#0f0"/><rect fill="#00f"/></svg>';
    const out = recolourPattern(atlas, '#112233', '#445566', '#778899');
    expect(out).toContain('%23112233');
    expect(out).toContain('%23445566');
    expect(out).toContain('%23778899');
    expect(out).not.toContain('%23f00');
    expect(out).not.toContain('%230f0');
  });

  it('does not corrupt similar colours', () => {
    // `#f00` must not match inside `#f00f00`, and a 6-digit red must survive.
    const atlas = '<svg><rect fill="#f00f00"/><rect fill="#00ff00"/></svg>';
    const out = recolourPattern(atlas, '#111111', '#222222', '#333333');
    expect(out).toContain('%23f00f00');
    expect(out).toContain('%2300ff00');
  });

  it('strips the XML declaration so the data URI parses', () => {
    const atlas = '<?xml version="1.0" encoding="UTF-8"?><svg><rect fill="#f00"/></svg>';
    expect(recolourPattern(atlas, '#123456', '#123456', '#123456')).not.toContain('<?xml');
  });

  it('returns a usable data URI', () => {
    expect(recolourPattern('<svg/>', '#000', '#000', '#000')).toMatch(/^data:image\/svg\+xml/);
  });
});

describe('patternPath', () => {
  it('maps every one of the 16 pattern indices to a file', () => {
    for (let i = 0; i < 16; i++) {
      expect(patternPath(i)).toMatch(/^\/patterns\/pattern_.+\.svg$/);
    }
  });

  it('returns null for an out-of-range index', () => {
    // A style byte could exceed the table; that must not throw.
    expect(patternPath(99)).toBeNull();
  });
});

// `uvTransform` and `patternDataUri` lived here: the first mapped an atlas onto
// projected SVG triangles, the second built a gradient stand-in before the atlas
// loaded. Both belonged to the painter's-algorithm renderer that `carRaster.ts`
// replaced, and neither has a caller any more, so they and their tests are gone.
