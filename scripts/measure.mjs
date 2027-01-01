/**
 * Definitive orientation check on the deployed car.
 *
 * The fallback draws the car to a <canvas aria-label="Player car"> (the native
 * render is an <img alt="Player car">). The wheels are the dark geometry; the
 * painted body is the coloured part. Correct orientation means the body's mass
 * sits ABOVE the wheels' on screen, and the wheels extend below the body's
 * lowest point.
 *
 * This used to read <svg><polygon> elements, from the painter's-algorithm
 * renderer that carRaster.ts replaced; it now reads the canvas pixels the
 * component actually paints.
 *
 * Usage: node scripts/measure.mjs [profileUrl]
 */
import { chromium } from 'playwright';

const URL = process.argv[2] ??
  'https://polystats.roow.us/user/aa9ac32d409c34590adc20c880cd28380134b840614ca3924bf79de5112f52f5';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 440, height: 440 } });
await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(35000);

const r = await page.evaluate(() => {
  const canvas = document.querySelector('canvas[aria-label="Player car"]');
  if (!canvas) {
    return { fallback: false, note: 'native <img> is showing, no canvas to measure' };
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return { fallback: true, note: 'canvas has no 2d context' };
  const w = canvas.width, h = canvas.height;
  const { data } = ctx.getImageData(0, 0, w, h);

  const tyre = [], body = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (data[o + 3] < 8) continue; // transparent background is not car
      const [rr, gg, bb] = [data[o], data[o + 1], data[o + 2]];
      // Tyres render near-black; everything else is paint.
      (rr < 40 && gg < 40 && bb < 40 ? tyre : body).push(y);
    }
  }
  const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
  return {
    fallback: true,
    size: `${w}x${h}`,
    bodyN: body.length,
    tyreN: tyre.length,
    bodyAvg: +avg(body).toFixed(1),
    tyreAvg: +avg(tyre).toFixed(1),
    bodyTop: +Math.min(...body).toFixed(1),
    tyreBottom: +Math.max(...tyre).toFixed(1),
  };
});

console.log(JSON.stringify(r, null, 2));
if (r.fallback && Number.isFinite(r.bodyAvg) && Number.isFinite(r.tyreAvg)) {
  console.log();
  console.log(`body avg y ${r.bodyAvg} vs tyres ${r.tyreAvg}`);
  console.log(r.bodyAvg < r.tyreAvg ? 'PASS: body sits above the wheels' : 'FAIL: body below wheels');
  console.log(`tyres reach y ${r.tyreBottom}, body starts at y ${r.bodyTop}`);
}
await browser.close();
