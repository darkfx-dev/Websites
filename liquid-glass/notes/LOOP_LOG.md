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
