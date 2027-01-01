/**
 * Compare the fallback rasteriser against the game's native render.
 *
 * The fallback is what a style without a native PNG falls back to, so the only
 * meaningful question is how close it is to the game's own image. This measures
 * that directly: it bundles the real `src/lib/carRaster.ts` (the same code the
 * app ships), renders the car, fetches the native PNG for the same style, and
 * reports how many pixels differ.
 *
 * It deliberately drives the real rasteriser rather than re-implementing a
 * projection. An earlier version of this script reproduced the old painter's
 * algorithm, so it kept "passing" while the shipped renderer was inside-out: it
 * could not see the bugs because it did not run the code under test.
 *
 * Two numbers, because they fail differently:
 *   - silhouette-diff: pixels where one image is car and the other is background.
 *     Catches framing and shape errors.
 *   - colour-diff: pixels that are car in both but disagree on colour. Catches the
 *     depth buffer (which surface is shown) and the shading.
 *
 * A correct render sits at a colour-diff of roughly 7,500 / 90,000 at 300px,
 * dominated by the pattern (not applied here) and the approximate lighting. The
 * inverted depth buffer measured ~11,300; treat a number near that as a
 * regression.
 *
 * Usage:
 *   node scripts/compare-car-render.mjs             # print the report
 *   node scripts/compare-car-render.mjs --write     # also write /tmp PNGs
 *   SIZE=200 node scripts/compare-car-render.mjs    # compare at another size
 */
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const STYLE = process.env.STYLE ?? 'AA4GBbqmF14wGG__AHJvYw';
const SIZE = Number(process.env.SIZE ?? 300);
const WRITE = process.argv.includes('--write');
const NATIVE_URL = `https://polystats-proxy.roowus.workers.dev/car/${STYLE}.png`;

/** Decode a carStyle into its spec. Mirrors `decodeCarSpec` in src/lib/polytrack.ts. */
function decodeStyle(carStyle) {
  const b64 = carStyle.replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Buffer.from(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='), 'base64');
  // Each colour is little-endian [low, mid, high] = B, G, R.
  const colorAt = (o) =>
    '#' + [bytes[o + 2], bytes[o + 1], bytes[o]].map((v) => v.toString(16).padStart(2, '0')).join('');
  return {
    pattern: bytes[1],
    rims: bytes[2],
    exhaust: bytes[3],
    primary: colorAt(4),
    secondary: colorAt(7),
    frame: colorAt(10),
    rimsColor: colorAt(13),
  };
}

/** Bundle the shipped rasteriser so this script runs exactly the app's code. */
async function loadRasteriser() {
  const out = path.join(mkdtempSync(path.join(tmpdir(), 'car-render-')), 'carRaster.mjs');
  await build({
    entryPoints: ['src/lib/carRaster.ts'],
    bundle: true,
    format: 'esm',
    outfile: out,
    logLevel: 'warning',
  });
  return import(`file://${out}`);
}

// ---- minimal PNG decode / encode (8-bit RGBA, non-interlaced) ---------------
function decodePNG(buf) {
  let off = 8, width, height;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = 4, stride = width * bpp, out = Buffer.alloc(height * stride);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const row = raw.subarray(pos, pos + stride);
    pos += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = row[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 255;
    }
  }
  return { width, height, data: out };
}
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function encodePNG(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function scale(src, sw, sh, dw, dh) {
  const out = Buffer.alloc(dw * dh * 4);
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
    const fx = (x + 0.5) * sw / dw - 0.5, fy = (y + 0.5) * sh / dh - 0.5;
    const x0 = Math.max(0, Math.floor(fx)), y0 = Math.max(0, Math.floor(fy));
    const x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
    const dx = Math.min(1, Math.max(0, fx - x0)), dy = Math.min(1, Math.max(0, fy - y0));
    for (let ch = 0; ch < 4; ch++) {
      const p00 = src[(y0 * sw + x0) * 4 + ch], p10 = src[(y0 * sw + x1) * 4 + ch];
      const p01 = src[(y1 * sw + x0) * 4 + ch], p11 = src[(y1 * sw + x1) * 4 + ch];
      out[(y * dw + x) * 4 + ch] =
        p00 * (1 - dx) * (1 - dy) + p10 * dx * (1 - dy) + p01 * (1 - dx) * dy + p11 * dx * dy;
    }
  }
  return out;
}

const spec = decodeStyle(STYLE);
const COLOURS = {
  Main: spec.primary, Metal: spec.frame, Rim: spec.rimsColor,
  Tire: '#16161c', AirIntake: '#26262e', BrakeLight: '#590000',
};

const { rasteriseCar } = await loadRasteriser();
const ours = rasteriseCar({
  size: SIZE, colours: COLOURS, rimsVariant: spec.rims, exhaustVariant: spec.exhaust,
});

let nativeScaled = null;
try {
  const res = await fetch(NATIVE_URL);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const native = decodePNG(Buffer.from(await res.arrayBuffer()));
  nativeScaled = scale(native.data, native.width, native.height, SIZE, SIZE);
} catch (err) {
  console.log(`could not fetch the native render (${String(err).slice(0, 80)})`);
  console.log('wrote /tmp/cmp-ours.png only');
}

console.log(`style ${STYLE}  pattern ${spec.pattern}  rims ${spec.rims}  exhaust ${spec.exhaust}`);
console.log(`colours main ${spec.primary} frame ${spec.frame} rim ${spec.rimsColor}`);
console.log(`rendered ${SIZE}x${SIZE}\n`);

if (nativeScaled) {
  let silhouette = 0, both = 0, colour = 0, nativeCar = 0, oursCar = 0;
  for (let i = 0; i < ours.data.length; i += 4) {
    const oA = ours.data[i + 3] >= 8, nA = nativeScaled[i + 3] >= 8;
    if (nA) nativeCar++;
    if (oA) oursCar++;
    if (oA !== nA) silhouette++;
    if (oA && nA) {
      both++;
      const d = Math.abs(ours.data[i] - nativeScaled[i]) +
                Math.abs(ours.data[i + 1] - nativeScaled[i + 1]) +
                Math.abs(ours.data[i + 2] - nativeScaled[i + 2]);
      if (d > 90) colour++;
    }
  }
  const frame = SIZE * SIZE;
  console.log(`native car pixels ${nativeCar}   ours ${oursCar}   shared ${both}`);
  console.log(`silhouette-diff ${silhouette} / ${frame} (${(silhouette / frame * 100).toFixed(1)}%)`);
  console.log(`colour-diff     ${colour} / ${frame} (${(colour / frame * 100).toFixed(1)}%)  of ${both} shared pixels`);
  console.log('\nreference: correct ~7500 colour-diff at 300px; the inverted depth buffer was ~11300.');
}

if (WRITE) {
  writeFileSync('/tmp/cmp-ours.png', encodePNG(ours.width, ours.height, ours.data));
  if (nativeScaled) writeFileSync('/tmp/cmp-native.png', encodePNG(SIZE, SIZE, nativeScaled));
  console.log('\nwrote /tmp/cmp-ours.png' + (nativeScaled ? ' and /tmp/cmp-native.png' : ''));
}
