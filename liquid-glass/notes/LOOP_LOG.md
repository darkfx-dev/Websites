# Loop log

Every iteration: component · iteration · ranked defects (blocker / major / minor) · measurements · action · result.
Measurements come from `tools/*.mjs` (frozen clock, real rendered pixels). Captures live in `captures/<component>/<iteration>/`.

## 0 · Glass system and bench (`glass.html`)

### Iteration 1
- Defects: **blocker** captures showed only the CSS fallback world (canvas painted under `.world`, both z-index 0) · **blocker** canvas fade-in transition made frozen-clock screenshots catch the canvas at opacity 0.
- Action: world moved to z-index −1; CSS transitions disabled in test mode.
- Measurements after fix (desktop, DPR 2, clear glass 320×220 r72, depth 18, rim 16): rim shift max 22.86 px, at t = 2 px 14.7 px; middle warp 0.04 px (raw 8.4 px = the 1.06× zoom); geometric R/B 1.13 px rim, 0 middle; image R/B 0.32 px; halo brighten 0; highlight lit 60.9 vs opposite 24.3, flips with light.
- Result: FAIL (rainbow too weak; rim light dim).

### Iteration 2
- Defects (ranked): **major** rainbow too weak — an iPhone user sees a thin colour line on the rim; ours was nearly invisible (0.08 px median on bar edges) · **minor** rim light reads dim over dark content; Apple's bevel shows a lit arc on the light side.
- Action: dispersion coefficient 0.05 → 0.11 per unit strength; rim band 0.26 → 0.32, hairline 0.42 → 0.55; fringe metric rebuilt twice (nearest-crossing pairing and cross-correlation both aliased on periodic bars; final metric = coloured band width, plus an isolated-edge probe). Sweep of strength 0.5 / 0.7 / 1.0 / 2.0 judged in zoomed crops (`captures/glass/disp1.0`, `disp2.0`); 1.0 chosen.
- Measurements (strength 1.0): bending rim 22.97 px, middle warp 0.04 px · rainbow geometric 3.51 px rim / 0 middle, coloured band width p90 2.5 px rim (bars) and 2.0 px (text) / 0 middle, straight-edge probe 0.37 px rim / 0.015 px middle · halo brighten 0 (shadow darkens up to 62/255, expected) · highlight lit 79 vs 58 → after 180° light flip 93 vs 38 (moves with light) · response: 5,510 pixels change on the next frame after pointerdown (visible) · smoothness: JS work per frame p95 0.3 ms; frame interval median 217 ms at DPR 2 is SwiftShader rasterising ~2.1 MP of shader per frame in software — not measurable here.
- Result: PASS on bending, rainbow (as redefined in DECISIONS), tight edge, highlight, response. Smoothness UNVERIFIED on this machine (software GL); CPU side passes.

## 1 · Hero prism (`index.html` top, `src/components/hero.ts`)

Script: `node tools/hero.mjs <iter> desktop|phone`. Prism is clear glass, 200 px (phone) to 340 px, rim 8.5 % of its size, depth 26, 1.1× magnification.

### Iteration 1
- Measurements (desktop): bending rim 41.72 px, middle warp 0.04 px · rainbow geometric 5.77 px rim, band 6.5 px · halo brighten 248 · highlight lit 88 vs opposite 16 · press reaches 13 % on the first frame (16 ms), 86 % at 100 ms · release bottoms out at −1.9 % of the press.
- Defects (ranked): **major** rainbow 5.8–6.5 px, over the 4 px ceiling, with a saturated blue smear on the bottom rim where a whole letter stroke split off in one channel · **major** release overshoot exists on paper but moves the prism by 0.9 px, nobody can see it · **major** `snappy` and `bouncy` had drifted from the spec (0.38/0.86 and 0.42/0.72 instead of 0.4/0.85 and 0.45/0.7) · **minor** halo reading of 248 is the metric, not the glass: it samples a plain rounded box while the prism was stretched 2 % by its drift velocity.
- Action: dispersion strength 1.0 → 0.5; spring feels restored to spec values; landing squash added; halo/fringe metrics measure the shape with stretch zeroed.

### Iteration 2
- Measurements: rainbow geometric 2.89 px, but the band metric jumped to 27 px. A raw GL readback showed three orange dashes along the top rim. Cause: within ~6 px of the boundary the bevel is near vertical, so red, green and blue rays diverge without limit and each lands on a different letter. Not visible in the screenshot frame by luck of geometry, but it would flicker in motion.
- Defects: **blocker** unbounded channel split at the outer rim (shared shader) · **major** the band metric scanned rows along the top and bottom rims, so it measured fringe *length* instead of width.
- Action: shader caps each channel's offset from green at 1.9 px × strength (`capSplit`), so the fringe can never exceed ~4 px; fringe metric now scans rows only where the rim normal is horizontal and adds columns for the top and bottom rims. Release now lands with a squash (bouncy spring kicked to +4.9 %, wider and shorter) that combines with the travel stretch as a quadrupole vector sum.
- Measurements after: rainbow geometric 1.95 px rim / 0 middle, band 3 px rim / 0 middle; halo 0; highlight 74 vs 28; squash peaks at 4.9 % 80 ms after release; press undershoots to −4.5 % at 300 ms.

### Iteration 3
- Defects (ranked): **major** touch drag trailed the finger by 31 px at 676 px/s (the drag used a 0.12 s spring) · **major** phone top bar wrapped every item onto two lines · **minor** travel stretch saturated at modest speeds and turned the rounded square into a rhombus.
- Action: touch drag is 1:1 with rubber-banding past the hero edges; release carries the finger's velocity and coasts to the projected landing point; nav items no-wrap, the transparency switch shows "Solid" under 560 px with an unchanged accessible name; stretch = speed / 14000 capped at 7 %.
- Measurements: after 20 touch moves the glass sits one input event (6 × 9 px) behind the finger, which is Chrome delivering touch events on the next animation frame; page scroll stays 0 during the drag; palette audit 0 off-palette pixels outside rims (1.25 M sampled); reduced motion: 0 px drift over 3 s, satellites removed.

### Iteration 4
- Defect: **major** the satellite merge read as a small bump. It swung from orbit to 15 px inside the prism in ~200 ms, so the liquid neck existed for a few frames and then the satellite sank out of sight.
- Action: a visit now has three beats on the gentle spring: drift in until the surfaces touch (neck forms), sink half way in, pull away.

### Iteration 5
- Defects: **major** the neck snapped at a 15 px gap on the way out (polynomial smooth-min bridges a gap g only while g < k/2, and k was 52 px and falling) · found after the fix: **major** a crease ran from the neck into the prism.
- Action: k = 0.22 × size, ramped over 0.3 × size of gap. The neck now reaches out at a 38 px gap and holds to ~15–30 px on the way out.

### Iteration 6
- Defect: **major** seam in merged glass, two causes. (1) Material parameters came from whichever shape was nearer, so the magnification centre jumped between prism and satellite along their bisector (~13 px content jump). (2) In the neck the two outward normals face each other and their blend nearly cancels; normalising that vector swung the bevel normal wildly inside the steep rim.
- Action (shared shader): merges blend every material vector with the same weight as the distance field (`mergeGlass`); the bevel slope is scaled by the blended gradient length so the saddle of the neck is flat, as a real liquid neck would be.
- Final measurements, desktop 1440×900 @2 (`captures/hero/iter6/measure-desktop.json`): bending rim 39.4 px (at 2 px in: 29.65), middle warp 0.04 px · rainbow geometric 1.95 px rim / 0 middle, band 3 px rim / 0 middle; pressed 2.13 / 2.5 px · halo brighten 0 (shadow darkens 58/255) · highlight lit 73.6 vs opposite 28.2, leans toward the pointer (lean 0.044 rad after a pointer move) · press visible on the next frame (13 % at 16 ms) · pointer follow moves on the first frame and reaches 92 % of a 308 px jump in 400 ms (gentle spring, "lagging slightly") · release squash 4.9 % at 80 ms · merge: neck at 38 px gap, stretches to 15 px, snaps before 41 px · palette 0 bad · reduced motion 0 px drift.
- Phone 390×844 @3: bending rim 30.4 px / middle 0.04 px · rainbow 1.95 px / 0 · band 2 px · highlight 102 vs 34 · touch press 13 % at 16 ms · drag 1:1.
- Smoothness: JS work per frame p95 0.1 ms (live, desktop @1). Frame interval p95 16.7 ms at DPR 1 in headless SwiftShader; GPU cost on real hardware is UNVERIFIED from this machine.
- Bench re-run after the shared shader changes: unchanged (rim 22.86 px, middle 0.04 px, rainbow 3.51 px, halo 0).
- Result: **PASS** on bending, rainbow, tight edge, highlight, response, palette, reduced motion. p95 frame time UNVERIFIED (software GL). Iterations used: 6 of 6.
