/**
 * PolyTrack car image.
 *
 * Prefers the game's own native render, served from R2 by the worker at
 * `/car/<carStyle>.png`. Those images are produced offline by
 * `scripts/render-cars.mjs`, which drives the real PolyTrack client.
 *
 * A style with no render yet falls back to `CarCanvas`, which draws from the
 * same data the game uses (see below).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { decodeCarSpec, getProxyUrl } from '@/lib/polytrack';
import { rasteriseCar, type RasterOptions } from '@/lib/carRaster';

/** Edge length of the pattern atlases, which are authored at this size. */
const ATLAS_SIZE = 1024;

/** Worker origin, derived from the configured proxy URL. */
function workerOrigin(): string {
  return getProxyUrl().split('?')[0].replace(/\/$/, '');
}

/** URL of a style's native render. Always returns a URL; a miss falls back. */
export function carImageUrl(carStyle?: string | null): string | null {
  if (!carStyle) return null;
  return `${workerOrigin()}/car/${encodeURIComponent(carStyle)}.png`;
}


/**
 * Pattern artwork shipped with the game, indexed by the style's `pattern` byte.
 * These are the game's own SVG texture maps.
 */
const PATTERN_FILES = [
  'stripe', 'stripe2', 'stripe3', 'double_stripe', 'edge', 'half', 'arrow',
  'circle', 'horseshoe', 'needle', 'triangle', 'diamonds', 'zigzag',
  'circles', 'gradient', 'outline',
] as const;

/**
 * Recolour a pattern atlas into the player's palette.
 *
 * The game's pattern SVGs are flat artwork painted in placeholder colours, which
 * the engine substitutes in its shader: `#f00` is the primary (body) colour,
 * `#0f0` the secondary, `#00f` the frame and `#141414` a neutral shade. Drawing
 * the file unchanged therefore shows red and green stripes rather than the
 * player's paint, which is what an earlier version did.
 *
 * The `gradient` atlas also carries a few opaque green and olive patches that are
 * not placeholders (`#14ec00`, `#5a0`, `#986700`). Left alone they painted raw
 * green wedges onto the car whatever the player's colours were. They are wheel
 * well and vent detail, so they belong to the secondary.
 *
 * Substitution happens on the source text rather than through an SVG filter so
 * the result is exact, and the recoloured atlas is returned as a data URI that
 * the per-triangle clipping can sample.
 */
export function recolourPattern(atlasText: string, primary: string, secondary: string, frame: string): string {
  const recoloured = atlasText
    .replace(/<\?xml[^>]*\?>/, '')
    // Placeholders first: `#f00` before `#f0` style prefixes could match.
    .replace(/#f00(?![0-9a-fA-F])/g, primary)
    .replace(/#0f0(?![0-9a-fA-F])/g, secondary)
    .replace(/#00f(?![0-9a-fA-F])/g, frame)
    // Stray detail colours that ship in the gradient atlas.
    .replace(/#14ec00(?![0-9a-fA-F])/gi, secondary)
    .replace(/#986700(?![0-9a-fA-F])/gi, secondary)
    .replace(/#5a0(?![0-9a-fA-F])/gi, secondary);
  return `data:image/svg+xml;utf8,${encodeURIComponent(recoloured)}`;
}

/** Path of a pattern's atlas, by its index in the style byte. */
export function patternPath(pattern: number): string | null {
  const name = PATTERN_FILES[pattern];
  return name ? `/patterns/pattern_${name}.svg` : null;
}

/**
 * Caches for the fallback renderer.
 *
 * Without these, every `CarCanvas` mount did the whole job again: fetch the
 * atlas (a network request), recolour it, draw it to a 1024x1024 canvas, read
 * back 4 MB of pixels, then rasterise. The search dropdown mounts one per result
 * and re-mounts them on every keystroke, so the same car was re-fetched, decoded
 * and rasterised several times a second, and each live instance held its own
 * 4 MB atlas copy.
 *
 * Three caches, keyed by what each stage actually depends on:
 *   - the raw SVG text, by path (16 files, a few KB each);
 *   - the decoded + recoloured pixels, by path and palette (4 MB each, bounded);
 *   - the rasterised image, by car style and size (small, bounded).
 *
 * All are module-level, so they survive a component unmount — which is the whole
 * point, since the remount is what was expensive.
 */
const atlasTextCache = new Map<string, Promise<string | null>>();

interface AtlasEntry {
  promise: Promise<Uint8ClampedArray | null>;
  /** Pixels once decoded; null while pending or on failure. */
  value: Uint8ClampedArray | null;
  done: boolean;
}
const atlasCache = new Map<string, AtlasEntry>();
/** Decoded atlases are 4 MB each, so keep only a handful resident. */
const ATLAS_CACHE_LIMIT = 6;

/** Cache key: a pattern file in a particular palette. Pure. */
function atlasKeyOf(path: string, primary: string, secondary: string, frame: string): string {
  return `${path}|${primary}|${secondary}|${frame}`;
}

/**
 * The decoded pixels if they are already cached, else null.
 *
 * Pure, so it is safe to call during render — which is how a re-mount paints the
 * patterned car immediately instead of flashing the flat one while an
 * already-resolved promise settles.
 */
function peekAtlas(key: string | null): Uint8ClampedArray | null {
  return key ? atlasCache.get(key)?.value ?? null : null;
}

function loadAtlasText(path: string): Promise<string | null> {
  let p = atlasTextCache.get(path);
  if (!p) {
    p = fetch(path)
      .then((r) => (r.ok ? r.text() : null))
      .catch(() => null);
    atlasTextCache.set(path, p);
  }
  return p;
}

/**
 * Fetch, recolour and decode one pattern atlas, sharing the work across mounts.
 *
 * Starts work, so it belongs in an effect, not in render.
 */
function ensureAtlas(
  key: string,
  path: string,
  primary: string,
  secondary: string,
  frame: string
): Promise<Uint8ClampedArray | null> {
  const existing = atlasCache.get(key);
  if (existing) {
    // Refresh recency, so the LRU evicts the least recently used atlas.
    atlasCache.delete(key);
    atlasCache.set(key, existing);
    return existing.promise;
  }
  const entry: AtlasEntry = { value: null, done: false, promise: Promise.resolve(null) };
  entry.promise = (async () => {
    const text = await loadAtlasText(path);
    if (!text) return null;
    const img = new Image();
    const loaded = await new Promise<boolean>((resolve) => {
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = recolourPattern(text, primary, secondary, frame);
    });
    if (!loaded) return null;
    const off = document.createElement('canvas');
    off.width = ATLAS_SIZE;
    off.height = ATLAS_SIZE;
    const octx = off.getContext('2d');
    if (!octx) return null;
    octx.drawImage(img, 0, 0, ATLAS_SIZE, ATLAS_SIZE);
    return octx.getImageData(0, 0, ATLAS_SIZE, ATLAS_SIZE).data;
  })().then((v) => {
    entry.value = v;
    entry.done = true;
    return v;
  });
  atlasCache.set(key, entry);
  while (atlasCache.size > ATLAS_CACHE_LIMIT) {
    const oldest = atlasCache.keys().next().value;
    if (oldest === undefined || oldest === key) break;
    atlasCache.delete(oldest);
  }
  return entry.promise;
}

interface Raster {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}
const rasterCache = new Map<string, Raster>();
/** Byte budget rather than an entry count: a 300px raster is 360 KB, a 28px one 3 KB. */
const RASTER_CACHE_BYTES = 24 * 1024 * 1024;
let rasterCacheBytes = 0;

/**
 * Rasterise a car, reusing the result across mounts and re-renders.
 *
 * The style determines the colours, the wheel and exhaust variants and the
 * pattern, so (style, size) plus whether the atlas is ready identifies the image.
 */
function rasterFor(
  carStyle: string | null | undefined,
  size: number,
  colours: Record<string, string>,
  rims: number,
  exhaust: number,
  tex: Uint8ClampedArray | null
): Raster {
  const key = `${carStyle ?? ''}|${size}|${rims}|${exhaust}|${tex ? 1 : 0}`;
  const cached = rasterCache.get(key);
  if (cached) {
    rasterCache.delete(key);
    rasterCache.set(key, cached);
    return cached;
  }
  const raster = rasteriseCar({
    size,
    rimsVariant: rims,
    exhaustVariant: exhaust,
    colours,
    sample: tex ? makeSampler(tex) : undefined,
  });
  rasterCache.set(key, raster);
  rasterCacheBytes += raster.data.length;
  while (rasterCacheBytes > RASTER_CACHE_BYTES && rasterCache.size > 1) {
    const oldest = rasterCache.keys().next().value;
    if (oldest === undefined) break;
    const evicted = rasterCache.get(oldest);
    rasterCache.delete(oldest);
    rasterCacheBytes -= evicted?.data.length ?? 0;
  }
  return raster;
}

/**
 * Bilinear sampler over a decoded atlas.
 *
 * Nearest-neighbour reads a 1024px atlas at one texel per pixel. Across a single
 * output pixel the UVs can move several texels, so neighbouring pixels landed on
 * unrelated texels and the paint came out speckled. The gradient atlas is smooth,
 * so interpolating between the four surrounding texels is both more accurate and
 * cheaper than supersampling the lookup.
 */
function makeSampler(tex: Uint8ClampedArray): RasterOptions['sample'] {
  return (material, u, v) => {
    if (material !== 'Main') return null;
    // UVs are stored with V measured from the bottom, matching how the atlases
    // are authored.
    const fx = Math.min(1, Math.max(0, u)) * (ATLAS_SIZE - 1);
    const fy = Math.min(1, Math.max(0, 1 - v)) * (ATLAS_SIZE - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(ATLAS_SIZE - 1, x0 + 1);
    const y1 = Math.min(ATLAS_SIZE - 1, y0 + 1);
    const dx = fx - x0, dy = fy - y0;
    let r = 0, g = 0, b = 0, a = 0;
    const corners: [number, number, number][] = [
      [x0, y0, (1 - dx) * (1 - dy)],
      [x1, y0, dx * (1 - dy)],
      [x0, y1, (1 - dx) * dy],
      [x1, y1, dx * dy],
    ];
    for (const [cx, cy, w] of corners) {
      if (w <= 0) continue;
      const o = (cy * ATLAS_SIZE + cx) * 4;
      const ca = tex[o + 3] / 255;
      r += tex[o] * w * ca;
      g += tex[o + 1] * w * ca;
      b += tex[o + 2] * w * ca;
      a += w * ca;
    }
    if (a < 0.05) return null;
    // Un-premultiply, so transparent texels do not darken the result.
    return [r / a, g / a, b / a];
  };
}

/** Paint colours per material, matching the game's named materials. */
const MATERIAL_FALLBACK: Record<string, string> = {
  Main: '#8b7cf0',
  Metal: '#8a8a96',
  Rim: '#d8d8e0',
  Tire: '#16161c',
  AirIntake: '#26262e',
  BrakeLight: '#c02020',
};

/**
 * Car drawn from the game's real mesh, rasterised with a depth buffer.
 *
 * The geometry comes from `scripts/extract-car-mesh.mjs`, which decodes the
 * game's Draco-compressed model once, offline. Drawing is then arithmetic: the
 * mesh is transformed, clipped and shaded into an `ImageData` at the target size.
 *
 * An earlier version projected the mesh to SVG polygons and painted them
 * back-to-front. That is painter's algorithm, and this model's parts interpenetrate
 * rather than sitting one behind another, so no draw order could be right: the
 * intake box inside the shell, each rim nested inside its tyre, and the four
 * overlapping wheels each needed their own special case, and each fix left the
 * next. A depth buffer settles all of them from first principles. See
 * `carRaster.ts`.
 */
function CarCanvas({ carStyle, size, className }: { carStyle?: string | null; size: number; className?: string }) {
  const spec = decodeCarSpec(carStyle ?? '');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const body = spec?.primary ?? MATERIAL_FALLBACK.Main;
  const frame = spec?.frame ?? MATERIAL_FALLBACK.Metal;
  const rimColour = spec?.rimsColor ?? MATERIAL_FALLBACK.Rim;

  const colours = useMemo(
    () => ({
      ...MATERIAL_FALLBACK,
      Main: body,
      Rim: rimColour,
      Metal: frame,
    }),
    [body, rimColour, frame]
  );

  // The recoloured atlas is fetched and decoded at runtime, because the
  // placeholder colours live inside the SVG file and cannot be replaced from
  // outside when it is referenced by <image href>. Shared across every instance
  // and every re-mount through the module-level cache.
  const specPrimary = spec?.primary;
  const specSecondary = spec?.secondary;
  const specFrame = spec?.frame;
  const atlasPath = spec ? patternPath(spec.pattern) : null;
  const atlasKey = atlasPath && specPrimary && specSecondary && specFrame
    ? atlasKeyOf(atlasPath, specPrimary, specSecondary, specFrame)
    : null;
  // Seed from the cache synchronously so a re-mount paints the patterned car at
  // once instead of flashing the flat one while the (already-resolved) promise
  // settles.
  const [tex, setTex] = useState<Uint8ClampedArray | null>(() => peekAtlas(atlasKey));
  useEffect(() => {
    if (!atlasKey || !atlasPath || !specPrimary || !specSecondary || !specFrame) {
      setTex(null);
      return;
    }
    let cancelled = false;
    ensureAtlas(atlasKey, atlasPath, specPrimary, specSecondary, specFrame).then((v) => {
      if (!cancelled) setTex(v);
    });
    return () => {
      cancelled = true;
    };
  }, [atlasKey, atlasPath, specPrimary, specSecondary, specFrame]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Until the atlas is decoded the car is drawn in flat colour rather than left
    // blank; the pattern appears as soon as it loads.
    const { data, width, height } = rasterFor(
      carStyle,
      size,
      colours,
      spec?.rims ?? 0,
      spec?.exhaust ?? 0,
      tex
    );
    canvas.width = width;
    canvas.height = height;
    ctx.putImageData(new ImageData(data, width, height), 0, 0);
  }, [carStyle, size, colours, spec?.rims, spec?.exhaust, tex]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className={className}
      style={{ width: size, height: size }}
      aria-label="Player car"
      role="img"
    />
  );
}

export function CarPic({
  carStyle,
  size = 28,
  className,
}: {
  carStyle?: string | null;
  size?: number;
  className?: string;
}) {
  const url = carImageUrl(carStyle);
  const [failed, setFailed] = useState(false);

  // A style change should retry the native image rather than stay on the fallback.
  useEffect(() => setFailed(false), [url]);

  if (!url || failed) return <CarCanvas carStyle={carStyle} size={size} className={className} />;

  return (
    <img
      src={url}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      className={className}
      alt="Player car"
      onError={() => setFailed(true)}
    />
  );
}
