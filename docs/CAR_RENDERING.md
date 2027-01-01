# Car rendering

How PolyStats draws a player's car, and why.

## The problem

PolyTrack draws cars with its own WebGL scene and exposes no image endpoint. The
first attempts here hand-drew an SVG silhouette from screenshots. It looked
wrong: the proportions were off, the wheels were hidden behind the body, and the
shape did not resemble the game's open-wheel car. Patterns could not be drawn at
all.

## What the game actually has

Extracted from the 0.6.3 bundle and its published assets:

| Asset | What it is |
| --- | --- |
| `models/car.glb` | The real car mesh: 58 meshes, ~6,900 vertices, Draco-compressed |
| `images/pattern_*.svg` | 16 paint patterns, as 1024x1024 UV texture atlases |
| `lib/draco/*` | The Draco decoder needed to read the mesh |

The mesh carries six named materials, which are what a style's colours apply to:
`Main` (body), `Metal` (frame), `Rim`, `Tire`, `AirIntake`, `BrakeLight`.

### Style byte layout

Taken from the game's own `serializeBinary`:

| Bytes | Meaning |
| --- | --- |
| 0 | version (0) |
| 1 | pattern index, 0-15 |
| 2 | wheel/rim variant, 0-11 |
| 3 | exhaust variant, 0-7 |
| 4-6 | primary (body) |
| 7-9 | secondary (pattern accent) |
| 10-12 | frame metal |
| 13-15 | rim |

Two details matter, and both were wrong in the first implementation:

- Styles are **base64url**, so `-` and `_` appear in real values. `atob` rejects
  those and throws, which silently produced default colours for most players.
- Each colour is stored **little-endian** as `[low, mid, high]`, i.e. B, G, R.
  Reading the bytes in order swaps red and blue, turning a cyan car olive.

The pattern SVGs paint in placeholder colours the game substitutes:
`#f00` -> primary, `#0f0` -> secondary, `#00f` -> frame.

## How rendering works

`CarPic` tries the game's own render first, and only falls back to drawing the
car itself when there is none:

```
native path
  https://<worker>/car/<carStyle>.png      (produced offline by render-cars.mjs)
      on load error  ->  fallback

fallback path  (CarPic.tsx -> CarCanvas)
  src/lib/carRaster.ts    rasteriseCar({ size, colours, rims, exhaust, sample })
      transform -> depth-test -> shade -> ImageData -> <canvas>
```

The fallback geometry is decoded once, offline:

```
scripts/extract-car-mesh.mjs      (offline, once)
  car.glb --[Draco decode]--> src/lib/carGeometry.json   (193 KB)
```

The decode runs offline because it needs three.js and the Draco WASM runtime,
about 600 KB, which would otherwise load in every visitor's browser to draw a
28px icon. Only the JSON ships, so drawing is pure arithmetic.

### Orientation

Earlier versions picked the camera and the up vector separately and adjusted one
to cancel the other. That worked on the silhouette, which looks car-shaped either
way, and hid a mirrored, upside-down car: the nose pointed the wrong way and the
paint was reflected.

Both are now derived from the game's own camera instead of chosen. The engine
places the eye at `(1000.1, 1000.3, 1000)` looking at `(0.1, 0.3, 0)`, so:

- the look direction is an even `(-1, -1, -1)`
- the eye offset — car back to viewer — is `(+1, +1, +1)`
- `right = cross(lookDirection, worldUp)` and `up = cross(right, lookDirection)`,
  the ordinary right-handed basis, with no screen-Y flip

The nose is at `+Z` (it is the narrow, low end; the tail carries the wide rear
wing), so an eye on the `+Z` side looks at the front of the car, which is what the
game's thumbnails show.

Tests pin the end that faces the viewer by measuring the mesh's cross-section at
each end rather than asserting the sign of a component, which is what let two
wrong values through.

### Camera and perspective

The game's thumbnail camera uses a frustum so wide (`-1,1,1,-1` at `near .1`) that
it is effectively **orthographic**, and it sits about `1000*sqrt(3)` model units
from the car. `rasteriseCar` reproduces that: `CAMERA_DISTANCE` is
`1000 * sqrt(3) ~= 1732`, and the divide is `CAMERA_DISTANCE / (CAMERA_DISTANCE -
sz)` where `sz` is the point's depth along the eye offset. Because the car is only
~4 units deep, the near-to-far size ratio is about `1 + 4/1732 = 0.23%`, so the
render is very nearly orthographic — the same as the game's.

An earlier version used a `CAMERA_DISTANCE` of 14 (a ~13% swing) **and** the sign
inverted, so near geometry was drawn smaller than far geometry. Both were wrong;
`projectView` is exported so tests can pin the direction and the small magnitude.

### Depth buffer, not painter's algorithm

An earlier version projected every triangle to a polygon, sorted them back-to-front
and painted them in that order. That is painter's algorithm, and it cannot render
this model correctly, because the parts interpenetrate rather than sitting one
behind another:

- `AirIntake` is a closed box inside the body shell, so its outer triangles are the
  nearest geometry where they cross the bodywork.
- Each wheel's rim is nested inside the tyre, whose side faces are rings with a hole
  exactly the rim's radius, so the two sets of triangles interleave.
- The four wheels overlap each other and the body on screen.

Each case was patched by special-casing a material's draw order, and each patch
fixed one case and left the next. A depth buffer settles all of them from first
principles: every pixel keeps the depth of the **nearest** surface drawn so far, and
a later triangle only wins where it is genuinely nearer.

The buffer stores `sz` (depth along the eye offset), where **larger is nearer** —
the camera is on the `+EYE` side. A pixel is written when the incoming depth is
larger than what is already there, and the buffer starts at `-Infinity`. (Getting
this backwards — keeping the farthest surface — renders the car inside-out, with
the shell see-through and each wheel showing its far face; the tests pin a rim
pixel and the frame-visibility share so that regression cannot return.)

Partial-coverage edge samples store their depth too, which leaves a faint halo
where a silhouette pixel is later rejected by a surface a hair behind it. The
alternative — depth-testing only fully covered samples — leaves a hole the next
triangle bleeds through, so the halo is the smaller artefact.

### Wheel mirroring

The wheel mesh is authored for one side of the car only: its rim reaches the
outboard face at local `x = +0.172`, and its hub cap sits inboard at `x = -0.143`.
Placing that same mesh at a hub on the other side puts the cap outboard and buries
the rim. The `+X` side is therefore used as authored and the `-X` side is mirrored
across X, which is what the game does. (Mirroring the wrong side — the `+X` one —
shows each near wheel's blank hub cap instead of its rim; a test pins the rim.)

### Pattern sampling

The pattern atlas is recoloured to the player's palette, decoded to pixels, and
sampled per pixel with bilinear interpolation as each body triangle is filled.
Nearest-neighbour sampling read unrelated texels across a pixel and came out
speckled; a single centroid sample per triangle read the wrong part of a pattern
that spans up to 18% by 31% of the atlas. See `makeSampler` in `CarPic.tsx`.

### Caches

The search dropdown mounts a `CarPic` per result and re-mounts them on every
keystroke, so the fallback's work is shared at module level rather than repeated:

- the raw pattern SVG text, by path (16 files, a few KB each);
- the decoded, recoloured atlas pixels, by path and palette (4 MB each, bounded
  to a handful resident);
- the rasterised image, by car style and size (bounded by a 24 MB byte budget).

All three survive an unmount, which is the point: the remount is what was
expensive. There is no offscreen canvas or worker — the raster is a few
milliseconds and the caches remove the repetition that made it matter.

### Wheel and exhaust variants

The style's `rims` byte selects one of twelve wheel designs and `exhaust` one of
eight tail pipes; `rasteriseCar(size, rimsVariant, exhaustVariant)` takes both. The
tyre is byte-identical across all twelve wheel variants, so it is stored once in
`sharedTyre` and the variants carry only rim and hub art, which keeps the geometry
file at 193 KB instead of 263 KB.

### Undrawn geometry

The model ships a zero-thickness plane (`Body_3`) lying exactly on the body's
floor and spanning the whole car. The game composites it as a shadow catcher;
projected it becomes a slab covering the entire car, so it is excluded. It has to
be measured by hand: Draco decodes to an interleaved attribute, for which
`Box3.setFromBufferAttribute` returns an empty box.

`Collision` is likewise never drawn.

## Measured cost

| Step | Cost | Frequency |
| --- | --- | --- |
| Draco decode | ~80 ms | once, offline |
| Mesh extraction | seconds | once, after a game update |
| Rasterise one car, 28px | **~2.4 ms** | once per (style, size), then cached |
| Rasterise one car, 300px | **~8.6 ms** | once per (style, size), then cached |

For comparison, driving the real game headlessly to screenshot a car takes about
**8.6 seconds** per car. Local rasterisation is roughly 1000x faster and needs no
browser, no network and no GPU. `scripts/compare-car-render.mjs` measures how
close the result is to the game's own render.

## Accuracy, and its limits

Correct:
- the real body, wheel and wing geometry, with a depth buffer that shows the
  nearest surface
- per-player colours applied to the right materials
- the selected wheel and exhaust variants

Approximate:
- **pattern placement.** The atlas artwork is known and used, but the panel
  coordinates inside those files are degenerate placeholders the game fills in
  from the mesh's UV attribute at runtime. Stripes therefore appear on the car,
  not necessarily in the game's exact positions.
- **lighting.** Face shading approximates the game's scene lighting with a single
  key light and an ambient floor.

Because of the first point, a native PNG render remains the exact answer. The
rasterised render is the fallback for styles that have no PNG. Against the native
render at 300px the fallback differs on roughly 7,500 of 90,000 pixels, almost all
of it pattern and lighting; the shape and the visible surfaces match.

## Regenerating after a game update

```bash
# 1. fetch the new assets into public/
curl -o public/models/car.glb https://app-polytrack.kodub.com/<ver>/models/car.glb
# (and lib/draco/draco_decoder.wasm, draco_wasm_wrapper.js, images/pattern_*.svg)

# 2. re-extract
node scripts/extract-car-mesh.mjs

# 3. verify
npx vitest run src/lib/carRaster.test.ts

# 4. (optional) compare against the game's own render for a known style
node scripts/compare-car-render.mjs
```

The extraction script refuses to write output if fewer than 100 triangles decode,
so a broken Draco decode cannot silently replace good geometry.

## Appendix: how this was worked out

Findings that led here, recorded so they do not need rediscovering.

**The car is not drawn from an image endpoint.** An early investigation assumed a
per-player image URL, because DevTools showed a `data:image/png` on the car
element. That is the `img.src` the game assigns after rendering, not a fetch.

**Nor is `carStyle` fetched per player.** It arrives as a field on every
leaderboard entry, which is how the catalog stores it.

**Bundle module 3787** is the thumbnail generator: it builds a 200x200 canvas, a
`Scene`, a `PerspectiveCamera(-1,1,1,-1,.1,1e4)`, a `CarModel`, sets the camera
to `(1000.1,1000.3,1000)` looking at `(.1,.3,0)` with `zoom = .5`, calls
`setCarStyle`, and returns `canvas.toDataURL()`.

**Hooks on `webpackChunk` never fire.** The bundle assigns
`n.push = t.bind(null, n.push.bind(n))`, so a `push` override is replaced before
any chunk is pushed. The module map is consumed by an inline IIFE instead. Driving
the real page and reading the rendered `<img>` elements out of the DOM is the
approach that works, and it is what `scripts/render-cars.mjs` does.

**Porting three.js was estimated at ~320 KB** (car model 34 KB, camera 27 KB,
engine 255 KB). Rasterising the extracted mesh avoids that entirely.
