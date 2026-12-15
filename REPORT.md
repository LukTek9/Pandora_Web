# Pandora — bioluminescent forest (WebGPU)

Single self-contained `index.html`. Raw WebGPU and WGSL, no engine, no libraries, no texture or model files. All geometry, noise and lighting are procedural.

## Status at a glance

| Gate | Result |
|---|---|
| Visual critic (image-only subagent) | **Pass.** After 3 rounds plus a motion burst, nothing is above *minor*. |
| Performance at target spec (RTX 5070 Ti, 2560x1440) | **Not verified.** That hardware is not available here. On this machine (Intel UHD iGPU) the scene runs at about 300 ms per frame at 1440p. |
| Bundle size | 65,730 B raw, 24,393 B gzip -9, 21,153 B brotli. |

## How to run

WebGPU needs a secure context. Serve the folder (for example `npx serve .`), then open `http://localhost:3000/` in Chrome or Edge with WebGPU enabled.

- Controls: click to capture the mouse (pointer lock). WASD to move, mouse to look, Q / E to go down / up, Shift to go faster.
- `?pose=0..5` renders one of 6 fixed camera poses and then stops (used for critic renders).
- `?bench` runs the scripted 60 s fly-through with GPU timestamp queries, then shows the report on screen and in `window.__bench`.
- `?hud` shows live CPU and GPU frame times and per-pass GPU times.
- `window.__goto(t)` renders the fly-through at time `t` in seconds (used for frame sequences).

## Scene

- Towering fluted trunks, buttress roots and intertwined limb arches across the river, with hanging glowing vines and leaf masses forming a canopy.
- Giant inverted-funnel mushrooms with warm peach/white glowing gills that sway; each giant mushroom is also a real light (up to 64 forward lights).
- Ground cover: 4,800 instanced cyan ferns, magenta/purple bushes, emerald moss with speckles, and honeycomb pods with glowing cells.
- Analytic exponential height fog in indigo/violet, with per-light airlight (in-scattering) and 3D noise. Light shafts come through the canopy. Drifting cyan spores (5,200 camera-wrapped motes plus 260 world sprites).
- Dark river with planar reflections (mirrored camera, MSAA 4x, Fresnel-weighted, ripple-streaked).
- A rusted, mossy mechanical wheel half-submerged on the right bank. Silhouettes of tall humanoid figures and six-legged mounts (one rider) on a glowing mossy ridge on the left, backlit.
- Bounded clearing: a ring of background trees and fog hides the world edge.

## Rendering pipeline

1. Reflection pass: mirrored view, half resolution, MSAA 4x with alpha-to-coverage, then a fog resolve for the reflection.
2. Main pass: MSAA 4x rgba16float with reversed-Z infinite depth (depth32float).
3. Fog resolve: reads MSAA color and depth per sample. Fog is evaluated once when all samples share a depth, so edges stay anti-aliased.
4. Particles: additive soft sprites with soft depth fade.
5. Bloom: 6-level downsample/upsample chain (Karis average on the first level).
6. Final: ACES tonemap, vignette and triangular dither (prevents banding).

## Performance

### Hardware actually used

- GPU: Intel UHD Graphics (Gen12LP) integrated, shared system memory. Adapter reported `intel gen-12lp`.
- CPU: Intel Pentium Gold 7505.
- Browser: Microsoft Edge 159 (Chromium), headless, WebGPU with `timestamp-query`. Chrome is not installed on this machine.
- Display: 1366x768 at 60 Hz. The bench renders the canvas at a forced 2560x1440 in headless mode.

### Results: scripted 60 s fly-through, 2560x1440 (final build)

| Metric | avg | p50 | p99 | max | frames > 16.7 ms |
|---|---|---|---|---|---|
| GPU frame time (timestamp queries) | 300.2 ms | 305.0 ms | 363.5 ms | 371.3 ms | 199 / 199 |
| CPU frame interval | 302.6 ms | 311.8 ms | 365.1 ms | 368.6 ms | 200 / 200 |

GPU time per pass (average): reflection 45.9 ms, reflection fog 20.7 ms, main scene 132.2 ms, fog resolve 93.1 ms, particles 0.6 ms, bloom 2.3 ms, final 2.0 ms. Scene size: 2,295,768 triangles per frame (main view).

An earlier build measured 123.4 ms average and 156.2 ms p99 at 1280x720 on the same machine.

### Honest assessment of the target

- The target gate (average 11 ms or less, no frame over 16.7 ms on an RTX 5070 Ti at 2560x1440) **could not be measured**. That GPU is not available here.
- The integrated GPU used here is roughly 20 to 60 times slower than an RTX 5070 Ti. That range is between memory bandwidth (about 50 vs 896 GB/s) and FP32 throughput.
- Scaling 300 ms by that range gives roughly 5 to 15 ms. This is a rough estimate, not a measurement. The gate stays unverified until someone runs `?bench` on the target machine.
- The main scene and fog resolve dominate. If the target misses the budget, these are the levers that keep the look:
  - Reduce reflection resolution further, or draw only lit/emissive objects into it.
  - Run fog at quarter resolution with depth-aware upsampling.
  - Cull instanced foliage per frame with a compute pass.

### Frame-pacing and allocation design

- Zero per-frame JS allocations in the frame loop. All buffers and typed arrays are preallocated: uniforms, lights, timestamp ring and bench logs.
- Inherent WebGPU API objects that the API forces each frame:
  - command encoder and pass encoders;
  - `getCurrentTexture().createView()`.
- In `?hud` / `?bench` only: the `mapAsync` promise for timestamp readback, through a 3-buffer ring.
- The bench keeps at most 3 frames in flight, so timestamps map one-to-one to frames.

## Visual critic (separate subagent, images only)

- The critic saw only the PNG renders:
  - 6 fixed poses at 2560x1440;
  - coarse fly-through frames every 2.5 s;
  - 30 fps bursts at t = 6, 23, 41, 35 and 55 s;
  - 1:1 crops.
- It never saw code or reasoning.
- All renders were made in Edge's GPU-accelerated headless WebGPU (Intel iGPU).

- Round 1: 1 critical issue (camera clipping into roots) and 6 majors:
  - pipe-like roots;
  - dead forest with no canopy;
  - overexposed moss;
  - unreadable creatures;
  - gill moiré;
  - reflections.
  All were fixed.
- Round 2: 3 majors remained:
  - reflections read as bright discs with hard edges;
  - gill moiré up close;
  - caps passing through trunks and plants.
  Fixes:
  - Fresnel-weighted, tinted, ripple-streaked reflections with edge fade;
  - polar UVs and an analytic angular filter for gills;
  - 3D clearance tests between caps and bark, and ground cover kept out from under low caps.
- Round 3 and a close-cap motion burst: **nothing above minor.** The critic's verdict:
  - M1 reflections: fixed.
  - M2 gill moiré: minor, stable in motion, with no flicker or crawl.
  - M3 cap clipping: minor, a few isolated cases.
  - No camera clipping, popping, flicker, banding or noise in any burst.

Remaining minors and nits, as reported by the critic:
- Faint wavy banding on very close gills.
- Ladder notches in the reflections of stems.
- A few isolated cap overlaps: a cap swallowed by a bush, and one cap with no visible stem.
- Fern veins are zigzag.
- A few root ends are squared off.
- Moss blotches look smeared up close.
- Magenta bushes lack a view-angle hue shift.
- The mounts read more giraffe-like than horse-like.
- Two fly-through moments are framed close to a trunk.
- The view toward the ridge is slightly bright lavender, and the canopy leaf rosettes repeat.
- The wheel teeth are blocky.
- In pose 2, one archer is cut by the frame edge.

## Size

- `index.html`: 65,730 bytes raw, 24,393 bytes gzip -9 and 21,153 bytes brotli.
- With full-line comments and indentation stripped: 62,984 bytes, 23,695 bytes gzip.
- No minifier was run: no package was installed. The code is already hand-compact, so a real minifier (identifier mangling) would likely save only a few more KB.
- Dependencies: none.

## Files

- `index.html`: the scene.
- `renders/`: sample renders at 2560x1440 (JPEG q92) from the final build: `pose0` to `pose5`, `fly_037_5` and `fly_045`.
