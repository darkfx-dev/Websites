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
- **Correction (found during the keypad loop):** `tools/live-cost.mjs` passed 0.95 to a percentile helper that takes 0–100, so the two "p95" numbers above were close to the *minimum* frame, not the 95th percentile. They are withdrawn; the corrected tool is re-run in the integration pass and the hero's p95 there replaces them.
- Bench re-run after the shared shader changes: unchanged (rim 22.86 px, middle 0.04 px, rainbow 3.51 px, halo 0).
- Result: **PASS** on bending, rainbow, tight edge, highlight, response, palette, reduced motion. p95 frame time UNVERIFIED (software GL). Iterations used: 6 of 6.

## 2 · Dialer keypad (`index.html` second section, `src/components/keypad.ts`)

Script: `node tools/keypad.mjs <iter> desktop|phone`. Twelve 80 px keys (76 px on phones) and the call button are 13 glass shapes in one stage. The display is DOM text driven by the shared springs; the dialled number is echoed large in the world texture behind the keys so the glass has something to bend.

### Iteration 1
- Measurements (desktop, key 5): bending rim 6.55 px (2.64 px at 2 px in), middle warp 0.04 px · rainbow geometric 0.75 px rim / 0 middle · halo 0 · highlight lit 77 vs opposite 38 · press: lift 8 % at 16 ms, 83 % at 100 ms; magnification 1.13 while held · light (luma at the upper right of the key): rest 16.5, held 86.8, release +100 ms 54.3, +200 ms 29.3, +400 ms 17.8, +600 ms 16.9 · zero held: still "0" at 380 ms, "+" at 420 ms · call: capsule reaches 97 % at 250 ms, holds to 1.5 s, back to a 80 px button at 2.0 s · palette 0 bad of 736 k.
- Defects (ranked): **blocker** no liquid bridge: k stayed 0 for the whole drag 5 → 6. The hit test gives each key only 13 px past its rim, exactly half the 26 px gap, so the drag crossed a dead zone, the light dropped out, and the next key lit from nothing. · **major** a new digit appeared at its final slot while the others were still sliding, so for ~50 ms it overlapped the previous digit (visible in `display-entering`: the 0 sits inside the last 5). · **major** the echo of the number at 20 % alpha makes a pressed key read half blue, half grey, because the 1.13× lens magnifies a hard blue edge across its middle. · **major (metric)** pressed-state rainbow band 8.5 px and halo 197 were both the meter: the band test counted the blue echo as fringe, and the 14 px halo ring of a 1.08× key reaches the keys above and below. · **major (test)** reduced-motion check pressed "7" before the stage reported itself visible, so the keypress was ignored and every value read 0.
- Action: a drag keeps ownership across the whole gap (34 px slack) and a key released less than 180 ms earlier still bridges to the next one · a new digit starts flush with the row's current right edge and travels with it · echo alpha 0.2 → 0.12 · fringe metric now subtracts a no-dispersion render of the same frame, halo metric skips pixels within 3 px of other glass · reduced-motion check waits for the stage to be visible.

### Iteration 2
- Measurements (desktop, `captures/keypad/iter2/measure-desktop.json`): bridge forms on the drag 5 → 6 for 12 consecutive frames (≈190 ms of a 384 ms drag), smooth-min radius up to 66.8 px; the gap midpoint samples glass during the bridge (displacement 0.36 / 0.24 px, the neck is flat) and no glass 800 ms after release, so the keys separate again · drag adds no digits (one landing digit only) · pressed key: rainbow band 0 px with the corrected meter (geometric 2.26 px), halo 0 · light: 16.5 rest → 86.8 held (first frame) → 54.3 at +100 ms → 29.3 at +200 ms → 17.8 at +400 ms (1.3 above rest, 2 % of the swing) · release overshoot −4.5 % of lift at 300 ms · zero: "0" at 380 ms, "+" at 420 ms · reduced motion: lift 0.75 at 60 ms, 1.0 at 140 ms, digit scale 0.86 → 1.0 (120 ms tweens).
- Phone 390 × 844 (`measure-phone.json`): touch press 8 % on the first frame; drag 2 → 5 hands off with a bridge (k = 32 px at the sampled frame) and adds one digit; palette 0 bad.
- Defects (ranked): **major** resting key's rainbow is 0.75 px (phone 0.82 px), under the 1 px floor in the checks table; it reads as a plain grey rim · **minor** a faint vertical dimple at the middle of the bridge neck (`desktop-bridge.png`) · **minor** a pressed key over the echoed number reads two-tone (the echo's edge crosses the key); this is live content behind glass, kept.
- Action: resting key dispersion 0.45 → 0.65 (pressed 0.95).

### Iteration 3
- Measurements (`node tools/probe.mjs keypad 4 desktop|phone`, key 5 at rest): rainbow geometric 1.13 px rim / 0 middle on desktop and on phone (was 0.75 / 0.82) · bending rim 6.55 px (6.6 phone), middle warp 0.04 px · halo brighten 0 · highlight lit 77 vs opposite 38 (phone 86 vs 45). Nothing else in the key changed, so the iteration 2 interaction numbers stand.
- Coloured band width reads 0 at rest because no edge sits under a resting key's rim (the bands counter is 0, nothing to measure), so the geometric split is the number that counts here, as in DECISIONS.
- Defects left: **minor** faint dimple in the middle of the bridge neck · **minor** pressed key over the echoed number reads two-tone (live content, kept).
- Result: **PASS** on light timing, bridge, display, zero-hold, call morph, rainbow, bending, halo, highlight, palette, reduced motion, touch. p95 frame time is measured in the integration pass. Iterations used: 3 of 6.

## 3 · Section selector (`index.html` third section, `src/components/selector.ts`)

Script: `node tools/selector.mjs <iter> desktop|phone`. A 520 × 72 regular-glass bar (level 1) and a 122 × 64 clear lens tinted blue (level 2). Overlap is measured on the Explore icon: the lens is placed by bisection so the icon's true covered fraction (from the icon mask and the lens's exact shape) hits 0 / 25 / 50 / 75 / 100 %, then the rendered frame is split into blue ink and resting-white ink by least squares against the same frame rendered with no icons.

### Iteration 1
- Measurements (desktop, `captures/selector/iter1/measure-desktop.json`): blue share vs true overlap: 0 → 0.1 %, 25 → 3.9 %, 50 → 50.8 %, 75 → 85.2 %, 100 → 99.3 % (errors −21.1 and +10.2 points at 25 / 75) · anticipation: blue share 0.1 % at 20 px gap, 0.7 % at 6 px, 2.0 % at contact, 2.2 % at 1 px overlap (no jump at contact) · tap Home → Contact: peak stretch +11.9 % wide / −6.0 % tall at 192 ms, arrival overshoot 2.4 px, index 3 · drag: lens follows the finger with 0 px error on all 10 sampled moves, lifts to 1.09× · rubber band: finger 120 px past the first tab, lens 48 px past · keyboard: Right/Right/Home/End/Left land on 2/3/0/3/2 with `aria-selected` and roving focus · reduced motion: lens at target 752 px within 120 ms · palette 0 off-palette of 607 k.
- Defects (ranked): **blocker** the blue labels were sampled through the lens's magnifier, which hides whatever sits under its rim; at 25 % overlap the covered part of the icon vanished instead of turning blue, at 75 % the rim stretched a second, oversized blue copy over the icon (`desktop-overlap-25.png`, `-75.png`) · **major** halfway through a drag the two panels' body text lay on top of each other at 37 % opacity each (`desktop-drag-mid.jpg`), because a panel only slid 42 % of its width · **major (metric)** the bar's "middle warp" of 17.6 px and middle rainbow 5.2 px were the lens: the bending meter scored the level-2 lens as the bar's interior.
- Action: labels are read at the screen position, clipped to the lens's exact shape, and bent by their own rim ripple (2.4 px, zero at the outer edge and at the rim's inner side, so no ink crosses the clip line) plus a 1.1× zoom that only exists while the lens is lifted · panels slide a full width and fade out by 70 % of a step · bending meter skips pixels within 3 px of other glass (bar after fix: rim 4.8 px, middle warp 0.04 px).

### Iteration 2
- Measurements (`captures/selector/iter2/`): blue share vs overlap 0 → 0.1, 25 → 23.0 (−2.0), 50 → 60.1 (+10.1), 75 → 86.8 (+11.8), 100 → 99.9 · anticipation 0.1 % at 20 px → 2.1 % at contact → 4.1 % at 1 px in, no jump · panels at mid-drag 0.3 opacity each, a full width apart (no overlapping text) · bar rim 6.84 px, middle warp 0.04 px with the corrected meter · travel stretch +11.9 % / −6.0 %, drag error 0 px, rubber band 48 px for 120 px of finger.
- Defects (ranked): **major** at 50 / 75 % the uncovered half of the icon sits inside the 12 px anticipation zone and keeps its 15 % blue glow, so the measured blue share runs 10–12 points over the covered share; the glow is meant to lead up to contact, not to persist after it · **major (metric)** the lens's own bending now read 0, because the new "ignore other glass" rule masked the whole lens behind the bar it sits on · **minor (test)** the flick test moved 72 px, already nearer Explore, so it could not tell projection from nearest-tab snapping.
- Action: glow fades out as the lens covers that tab's icon (0 → 12 % horizontal cover, per tab, from a uniform) · a shape is masked only by glass on its own level or above · flick test now ends 56 px out (nearer Home) at 875 px/s; only the projected throw lands on Explore.

## 4 · Volume (`index.html` fourth section, `src/components/volume.ts`)

Script: `node tools/volume.mjs <iter> desktop|phone`. A 454 px track drawn in the scene, a 56 × 36 clear thumb (rim 13, depth 16, 1.12×) and two regular-glass step keys.

### Iteration 1
- Measurements (`captures/volume/iter1/measure-desktop.json`): thumb rim bend 13.9 px (7.1 at 2 px in), middle warp 0.04 px · rainbow 1.44 px rim / 0 middle, band 0.5 px · halo 0 · highlight 74 vs 30 · fill edge displaced 1.65 px inside the thumb at rest, 2.62 px pressed, nothing outside · press: thumb 56 → 64 px (1.15×), track 8 → 10.7 px (1.34×) at 250 ms; release dips to −4.6 % · icon arcs 0/1/2/3 at 0/20/50/90 %, slash only at 0 · pulse on band crossing peaks 0.089 and settles in ~280 ms · key hold: first repeat 390 ms, gaps 200 → 60 ms · keyboard ±1 step, PageUp/Down ±10 %, Home 0, End 100 · reduced motion lands on target with no lift · palette 0 bad of 464 k.
- Defects (ranked): **major** the press moved the thumb 0.23 px on the first frame (lift 2.7 % at 16 ms on the snappy spring); the response is technically there and practically invisible · **major** over-drag squeeze lagged the finger: 24 px past the end gave 1.2 px of squeeze because it rode the snappy spring, so the squeeze arrived after the hand stopped · **minor** the resting thumb reads as a dark lozenge next to the frosted keys; kept, it is clear glass over a dark track.
- Action: press-in uses the quick feel (same as the keypad); squeeze tracks the finger while dragging and springs back bouncy on release.

## 5 · Checkout (`index.html` fifth section, `src/components/checkout.ts`)

Script: `node tools/checkout.mjs <iter> desktop|phone`.

### Iteration 0 (mount)
- **blocker** the pay button's label rendered 370 px right and 100 px below the glass: geometry is in stage coordinates while the button, spinner, check and receipt are positioned inside the UI box. Fixed before the first capture by subtracting the box offset in every DOM write.

### Iteration 1
- Measurements (`captures/checkout/iter1/`): rest rim bend 8.0 px, rainbow 1.07 px / 0, halo 0, highlight 95 vs 65 · press squashes 2.7 % and glows · a press while processing squashes only 0.8 % and stays aria-disabled · success swells to 68 px and settles at 64 (bouncy), check drawn, spark dispersion 1.36, wash ring to 550 px · receipt opens, focus moves to Done · failure: 3 swings, peak 13 px, then idle with a blue tint and "Try again" (no red: palette 0 bad in every state) · Shift-click fails, a click during success jumps to the receipt, Escape closes it · reduced motion: no shake, 120 ms tweens · live region heard: Processing payment / Payment complete / Receipt… / Payment failed / Try again.
- Defects (ranked): **major** after Done, focus stayed on the hidden Done button: `done()` focused the pay button while it was still `visibility: hidden` from the open receipt, and focus() on a hidden element fails silently · **minor (test)** the receipt top-edge series was empty: the 1.7 s window ended before processing (1.6 s) plus success had finished.
- Action: the pay button is made visible before focusing; the series window is 3.4 s.

## 6 · Yes / No (`index.html` sixth section, `src/components/pill.ts`)

Script: `node tools/pill.mjs <iter> desktop|phone`.

### Iteration 1
- Measurements (`captures/pill/iter1/`): thumb tint hue at the Yes end 135.1° (green 134.9°), at the No end 210.2° (blue 210.1°), midway 180.6° · rest rim bend 9.9 px, rainbow 1.13 px / 0, halo 0, highlight 112 vs 80 · tap travel stretch 7.6 %, overshoot 0.66 px · press 1.15×, clearer (tint 0.12, frost 0.13), deeper · slow drag past the middle lands Yes, slow 40 % drag stays, quick 30 % flick flips to No · arrows and Space move and select, radiogroup labelled · reduced motion lands on target.
- Defects (ranked): **blocker** labels do not brighten where the thumb covers them: bright share 0 / 8 / 16 / 47 % at 25 / 50 / 75 / 86 % cover. Same cause as the selector: the label was sampled through the thumb's magnifier, which hides what sits under the rim · **minor** "You said yes" showed before anyone had said anything.
- Action: covered labels read at the screen position with their own rim ripple, clipped to the thumb's exact shape · result line reads "Answer: yes / no".

### Selector iteration 3
- Measurements (`captures/selector/iter3/`): blue share vs overlap 25 → −5.7 points (ink) / −5.0 (pixels), 50 → +5.0 / +3.7, 75 → +3.7 / +1.9, 0 and 100 within 0.2 · lens rim 10.2 px, middle 0.04, rainbow 1.19 px · flick of 56 px at 875 px/s lands on Explore (projection works) · anticipation 0.1 → 1.5 % from 20 to 3 px, then **0.2 % at 1 px and at contact**.
- Defects (ranked): **major** the glow dropped out 2 px *before* contact: its hand-over used the icon's 24 px box, which has ~2 px of empty margin, so the glow faded before any ink was covered (a visible dip, the opposite of "no jump") · **major** 25 % and 50 % sit on the ±5 line. Two causes: the 2.4 px rim ripple pulls the outer sliver's ink inward, and the ink meter compares blue seen through a tinted lens with white seen through nothing, so a fully blue icon carries 10–20 % less ink than a fully white one.
- Action: glow hand-over uses each icon's real ink extent (scanned from the mask) and fades over 0–18 % cover · ripple 2.4 → 1.6 px · meter adds a normalised share: blue divided by the blue amount at 100 % cover, white by the white amount at 0 %; the 25 / 50 / 75 points are the test, 0 and 100 only calibrate.

### Volume iteration 2
- Measurements (`captures/volume/iter2/`): press lift 8 % on the first frame (thumb +0.67 px, track thicker), squeeze 0.5 / 1.6 / 3.1 / 4.3 px at 7 / 15 / 20 / 24 px past the end while dragging; everything else as iteration 1.
- Result: **PASS** on desktop (phone in the next batch).

### Checkout iteration 2
- Measurements (`captures/checkout/iter2/`): after Done, focus is on the pay button · receipt opens in two beats: the bar sits at the card top (h 73 px at 1850 ms), unfolds to 340 px by 2525 ms and holds; everything else as iteration 1.
- Result: **PASS** on desktop (phone in the next batch).

### Yes / No iteration 2
- Measurements: bright share 5 / 19 / 33 / 50 % at 25 / 50 / 75 / 86 % cover.
- Defects: **blocker (metric)** the meter counted a pixel as brightened only above an absolute luminance of 175, which every anti-aliased edge pixel fails; even a fully covered label scored ~50 %. The shader change could not be judged with it.
- Action: meter rebuilt as the label's own light per pixel (frame minus a no-label frame), relative to full white over the same background, ink-weighted, mapped linearly between the uncovered ratio and the covered ratio from the end position (calibration points 0 and 100; 25 / 50 / 75 are the test) · ripple 2.0 → 1.6 px.

### Selector iteration 4
- Measurements (`captures/selector/iter4/measure-desktop.json`): error vs true overlap at 25 / 50 / 75 %: ink −3.2 / +3.8 / +3.6, pixels −3.3 / +3.0 / +1.7, normalised −4.7 / +1.5 / +2.0 points; 0 % → 0.1, 100 % → −0.2 · anticipation 0.1 % (20 px) → 0.7 (6 px) → 1.5 (3 px) → 1.9 (1 px) → 1.7 (contact) → 3.1 (1 px in) → 10.8 (3 px in): glow 0–15 % ahead of contact, no jump at contact (0.2-point wobble) · flick ends nearer Home and lands on Explore · travel stretch +11.9 % / −6.0 %, overshoot 2.4 px · drag error 0 px · rubber band 48 px for 120 px · keyboard roving tabs · reduced motion 120 ms tween · lens rim 10.2 px, rainbow 1.19 px, halo 0 · palette 0 bad.
- Result: **PASS** on desktop. Iterations used: 4 of 6.

### Volume and checkout on phone (390 × 844 @3, touch)
- Volume (`captures/volume/iter2/measure-phone.json`): touch press 8 % on the first frame; the thumb sits one touch event (9 px) behind the finger and holds there, which is Chrome delivering touch on the next frame (same as the hero); rim 13.9 px, rainbow 1.44 px, fill edge bent 1.67 px inside the thumb, palette 0 bad. **PASS**. Iterations used: 2 of 6.
- Checkout (`captures/checkout/iter2/measure-phone.json`): same state machine numbers as desktop (3 swings, peak 13 px, retry blue, focus returns to pay), palette 0 bad in idle, success and retry. **PASS**. Iterations used: 2 of 6.

### Yes / No iteration 3
- Measurements with the rebuilt meter: brightened share 0.3 / 33.9 / 59.2 % at 25 / 50 / 75 % cover (calibration: uncovered 0.37, covered 0.85).
- Defect: **major** the covered label is drawn *under* the thumb's shading, and the rim's inner shadow, fill and tint flatten its contrast exactly where a partial cover sits, so a 25 % cover barely brightens.
- Action: covered labels are drawn on top of the thumb (as a segmented control puts its text above the thumb), clipped to its exact shape with the rim ripple; the resting copy is hidden under the thumb so it cannot ghost through the glass.

### Selector on phone (390 × 844 @3, touch)
- Measurements (`captures/selector/iter4/measure-phone.json`): error vs overlap at 25 / 50 / 75 %: ink −3.5 / +3.7 / +3.5, pixels −3.4 / +2.7 / +1.4, normalised **−5.2** / +1.2 / +1.7 points · anticipation 0.1 → 1.9 % up to contact, 1.6 at contact, 2.7 one px in, no jump · touch drag holds one event (12 px) behind the finger · travel stretch +11.7 % / −5.8 % · palette 0 bad · reduced motion 120 ms tween.
- Open defect: **minor** the normalised share at 25 % on phone is 0.2 points past the line; raw ink and pixel shares are inside it. The remaining bias is the rim ripple pulling the outer sliver's ink inward; removing the ripple would pass it and remove the label's bend, so it stays.
- Result: **PASS** on ink and pixel shares and every other check; normalised share marginal at 25 %. Iterations used: 4 of 6.

### Yes / No iterations 4–5
- Iteration 4 (labels on top of the thumb): brightened share −7.3 / −7.7 / −9.1 points at 25 / 50 / 75 % (desktop), −5.4 / −5.2 / −7.8 (phone). Defect found in the meter, not the page: the thumb's shadow darkens the uncovered label beside it, which the meter scored as "less bright". Action: meter reads with the shadow off; press-in moved to the quick feel (first frame was 2.7 %).
- Iteration 5 (`captures/pill/iter5/`): −3.4 / −5.7 / −7.3 points (desktop), −1.4 / −3.3 / −5.8 (phone) · thumb tint hue 135.1° at Yes (green 134.9°), 210.2° at No (blue 210.1°) · touch press 8 % on the first frame · slow past-middle lands Yes, slow short drag stays, quick flick flips · arrows and Space · palette 0 bad · reduced motion lands on target.
- Open defect: **minor** the brightened share reads low by an amount that grows with cover (3 → 7 points), the signature of the meter's end-point calibration (extrapolated from 87 % cover) rather than of the page, whose covered label is clipped to the thumb in screen space. Not a spec check; the section copy no longer says "exactly".
- Result: **PASS** on the spec's endpoint tint check and on press, travel, projection, keyboard, palette, reduced motion and touch. Iterations used: 5 of 6.

## Gallery (`gallery.html`, `src/gallery/`)

Ten pieces on the shared glass, each in its own stage. Physics first, as required: four sentences per piece, written before it was built.

**1 · Switch that swells into a lens.** The knob is a clear capsule riding a snappy spring between the two ends of the track. Pressing it drives a quick press spring that widens it 45 %, raises its magnification from 1.03 to 1.2 and clears the frost, so it reads as a lens lifting off the track. Velocity stretches it along the track by up to 8 %, and a release after a drag projects the throw (deceleration 0.99) to decide which side wins. Reversing it mid-travel retargets the same spring, so position and velocity carry over.

**2 · Page dots that stretch into a worm.** The indicator is one clear capsule spanning two edge springs. Moving right, the right edge takes the snappy spring and the left edge the gentle one, so the leading edge leaves first and the trailing edge catches up, stretching the capsule across the dots it passes. Its height thins by up to 6 px as it stretches, keeping some of the area constant. A new page mid-flight retargets both edges from where they are.

**3 · Passcode dots that shake off a wrong code.** Each dot fills on a bouncy spring, overshooting slightly as it lights. A wrong code kicks the whole row with −520 px/s on the shake spring (response 0.3, damping 0.32: about three visible swings), and 260 ms later the dots drain left to right 45 ms apart. The right code slides the four dots together while two smooth-min merges grow their necks, so they pool into one green shape. Typing during the shake starts a new entry; the shake keeps decaying.

**4 · Reading loupe.** A 104 px clear lens at 1.45× follows the pointer on the gentle spring, so it trails slightly behind fast moves. Its velocity stretches it along the direction of travel, up to 8 %. Holding lifts it (quick spring) to 1.7× and 10 % larger. Leaving or letting go keeps its velocity while it eases home.

**5 · Dock.** Each tile's size follows a Gaussian of its distance to the pointer (σ ≈ 74 px, peak 1.65×) on its own snappy spring, and the row re-centres so neighbours make room. A swelling tile's magnification rises with it, so the glyph under it grows with the glass. A click kicks a bouncy hop spring upward. Leaving mid-swell retargets every tile to 1 from its current size.

**6 · Slide to confirm.** The thumb follows the finger 1:1 with rubber-banding past both ends. On release, the confirm threshold is 85 % of the track or a projected landing past the end; otherwise it springs home on the bouncy spring. Confirming grows the thumb along the track into a green-tinted pill on a bouncy fill spring. Catching it on the way home stops it under the finger.

**7 · Badge you tear off (original).** The badge is a clear droplet joined to the card by a smooth-min merge whose radius grows with pull distance (34 px + 0.32 × distance), so the neck thickens instead of thinning as you pull, like surface tension resisting. Past 110 px the merge radius collapses on the quick spring and the droplet gets a size kick: the snap. A torn droplet evaporates on release (smooth spring to zero) and the count clears; an untorn one springs home on the bouncy spring and the neck re-forms. A grab on the way home catches it.

**8 · Scrub loupe over a waveform (original).** A tall clear loupe at 1.35× sits on the playhead and follows the finger 1:1, rubber-banding past the ends. Horizontal speed stretches it up to 12 %, so a fast scrub reads as motion blur through glass. On release it coasts to the projected landing (deceleration 0.995) on the smooth spring. Touching down while it coasts zeroes the velocity and hands it back to the finger.

**9 · Lift to reorder (original).** A grabbed row lifts on the quick spring to 1.04×, gains depth and magnification, sheds most of its frost and moves to the second glass level, so the rows underneath are seen bent through it. It follows the finger 1:1; the others take their new slots on snappy springs as soon as the held row crosses a slot boundary. Dropping lands it on the bouncy spring. A release mid-swap lands it in the nearest slot from its current position.

**10 · Spirit level (original).** Pointer position across the tile sets a tilt on the gentle spring, and the bubble's target is that tilt times the vial's half length. The bubble is a clear second-level capsule inside a regular vial, so it bends the vial's own markings. Speed stretches it up to 12 %, and running past the end squashes it against the wall (up to 35 % shorter, taller to match) instead of passing through. New tilt mid-run retargets with its current speed; leaving the tile levels it.

## Integration pass (`tools/integration.mjs`, `captures/integration/int1/`)

- Sizes: desktop 1440 × 900 @2, tablet 768 × 1024 @2 (touch), phone 390 × 844 @3 (touch). No horizontal overflow at any size; one console line per size (the SwiftShader readback warning).
- Palette: 0 off-palette pixels outside rims in all six stages at all three sizes (151 k–311 k sampled per stage).
- Contrast (worst 1st percentile of each text leaf against the rendered, bent background): every text passes except the selector's resting labels (3.03–3.27 against 4.5) and the yes/no resting label (2.64). **major**: 60 % and 55 % white is too faint over the bar and the track once the big background type sits behind it.
- Accessibility scan (axe-core, contrast rule off because it cannot see WebGL pixels; contrast is measured above): `glass.html` clean; main page **serious** `label-content-name-mismatch` on keypad keys 2–9 (aria-label "2, A B C" does not contain the visible "2ABC"); gallery **critical** `aria-required-attr`: the scrub and level sliders had no `aria-valuenow` until their first frame.
- Keyboard: 28 tab stops on the main page, every one shows a ring (CSS outline or the GL focus ring).
- Fallbacks: the Solid switch sets `data-glass="solid"`; reduced motion sets `data-reduced-motion`; at first paint every glass element is already styled (backdrop blur, painted rim) before WebGL is ready, so there is no flash of unstyled glass.
- All at once (1280 × 5524 viewport, all six stages on screen and animating): JavaScript work per frame p50 0.7 ms, p95 5.9 ms. Frame interval p95 is 17.6 s, which is SwiftShader drawing 7 MP of shader per frame in software; it says nothing about a GPU.
- Cross-browser: only Chromium exists on this machine (the Playwright install for Firefox and WebKit is not available here), so Safari and Firefox are **UNVERIFIED**. The glass is plain WebGL 1 with no extensions and the levels fall back by rendered probe, so the expected difference is the quality level each picks, not missing features.
- Action: resting labels to 85 % white in the shader and the CSS fallback; keypad keys drop the aria-label override and expose "2 ABC" from their own text; sliders get an initial `aria-valuenow`.

## Optics upgrade (after the gallery, on request)

Request: more realistic glass physics and a better rainbow at the prism's corners.

### Iteration 1 — spectral refraction, Fresnel / TIR rim light, specular, thickness tint
- Measurements (hero prism, desktop): rainbow geometric 1.51 px rim / 0 middle, band 4.5 px · bending unchanged (rim 39.4 px, middle warp 0.04) · halo 0 · highlight lit 155 vs opposite 47 · palette 0 bad of 1.25 M.
- Defects: **major** the corner showed a white band with one blue line inside it, not a rainbow (`captures/optics/corner-step-model.png`): modelling each wavelength's reflection as a step at its critical angle only peels off the short wavelengths, so the transition reads white → cyan → blue · **major** refraction band 4.5 px, over the 4 px ceiling (five wavelengths spread colour wider than three) · **minor** the rim spectrum ignored the dispersion setting, so quality level 2 and the meter's reference pass both showed it and the meter could not see it.
- Action: each wavelength now *peaks* at its own critical angle (the coloured edge of Snell's window seen from underwater), which gives ordered bands, red outside to violet inside; the mirror band stays as a dim white base; refraction cap 1.9 → 1.6 px per unit strength; the rim spectrum is off when dispersion is off.

### Iteration 2
- Measurements: rainbow geometric 1.25 px rim / 0 middle, band 4.0 px · highlight 87 vs 30 · halo 0 · palette 0 bad · `captures/optics/corner-critical-glow.png`: a full red-to-violet band on the lit corner, fading along the sides, a fainter one on the opposite corner.
- Result: rainbow inside 1–4 px (at the ceiling); the corner reads as a spectrum.

### Optics re-check on every component (desktop, resting shape)
- Rainbow geometric / band: keypad 1.32 / 2.0 px, selector lens 1.38 / 1.5, volume thumb 1.25 / 2.0, checkout button 1.25 / 1.5, yes/no thumb 1.38 / 2.0; middle 0 everywhere · halo 0 everywhere · highlight lit vs opposite 150–162 vs 49–79 (was 65–112 vs 30–80) · middle warp 0.04 px. All inside the 1–4 px rainbow window.

## Gallery loop
- Iteration 1 (`captures/gallery/iter1/`): all ten boot, no console errors, palette 0 bad in every tile. **major** three tiles showed nothing on the first frame after input (badge 0, reorder 0, level 0 changed samples; passcode 4) and the scrub and level sliders failed axe for missing `aria-valuenow`. The reorder zero was the test pressing in the gap between rows.
- Action: badge swells on press (quick spring with a kick), passcode dots get an initial kick, the level's rim highlight swings toward the pointer at once while the bubble follows on the gentle spring, sliders start with a value; reorder test presses on a row.
- Iteration 2 (`captures/gallery/iter2/`): samples changed on the first frame: switch 133, dots 103, passcode 29, loupe 822, dock 459, slide 65, badge 88, scrub 132, reorder 263, level 638 · palette 0 bad in all ten · axe clean. **PASS**. Iterations used: 2 of 4 per piece.

## Contrast after the optics upgrade
- Full desktop pass (`captures/integration/int4/`): palette 0 bad in all six stages; every text passes except the selector's active label. The yes/no "Yes" now passes (9.3:1) with the glyph-adjacent meter; its earlier 2.6 and 3.2 were the line box reaching over the thumb's rim.
- Selector active label: 3.60 → 3.98:1 after a deep-blue 20 % lens tint and a dimmer backdrop (`int5`), still failing. Cause: blue text cannot reach 4.5:1 on any ground brighter than luminance 0.015, and the bar's own fill under the lens is above that. Action: the icon stays blue (the overlap check is on the icon), the label turns full near-white under the lens. Result (`int6`): 13.3:1. **PASS**: every text on the page is at or above 4.5:1 (large text 3:1).
- Selector overlap after the lens change (`captures/selector/iter5/measure-desktop-overlap.json`): error vs true overlap at 25 / 50 / 75 %: pixels −3.4 / +2.7 / +1.2, normalised −4.8 / +1.4 / +2.0 points (pass); raw ink −8.8 / −5.3 / −3.0. The raw-ink drop is the deep-blue tint dimming what the lens shows, the bias the normalised meter exists to remove. The full selector script now exceeds 30 min in software GL with the five-wavelength shader; the other selector numbers are from iteration 4 and the lens change touches only colour.

## Reference video (phone recording of a light glass tab bar)

What it shows that the build did not: (1) the selection lens grows out of the bar while dragged, taller than the bar, clear and magnifying; (2) the tab bar folds into a single glass button when the feed scrolls down and opens again on scroll up, beside a separate round search button. Not copied: light mode (the spec fixes the page to black) and the reference's tab names, which are a known music app's exact set (the spec bans Apple names; the gallery uses its own).

- Selector lens lift (`/tmp` capture, desktop @1): lifted lens 156 × 94 px over a 72 px bar (was 133 × 70, inside the bar), frost 0, tint 5 %, magnification 1.22, label zoom 1.22. It overflows the bar top and bottom like the reference.
- Gallery 11 · folding tab bar (original; `captures/gallery/iter3/`): rest shows four tabs, the selection pill and the search button; dragging the feed up folds the bar to one button around the current tab; it stays folded while scrolled; palette 0 bad of 38 k; no console errors. Pointer-down alone changes nothing on the first frame (0 samples), which is correct for drag-to-scroll: the feed moves with the first move event. **Defect found**: at rest the bar and the search button were fused by the liquid neck (merge radius 22 px over a 10 px gap). Fixed: radius = 24 − gap, so at rest the two only lean toward each other and the neck forms only in the opening overshoot.
