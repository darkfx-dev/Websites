# Refraction study

Six interface controls on black, all drawn by one WebGL glass shader that actually bends what is behind it: a prism over live type, a dialer keypad, a section selector, a volume control, a checkout and a yes/no choice. There is also a test bench for the glass and a gallery of small animations.

## Run it

```sh
cd liquid-glass
npm install
npm start
```

Then open the URL Vite prints (port 5173). Three pages:

- `/` the six controls
- `/glass.html` the test bench: one piece of glass, every parameter on a slider
- `/gallery.html` the animation gallery

`npm run build` type-checks and writes a static build to `dist/`.

## How the glass works

Each control owns a canvas. The page draws the content that should sit behind the glass (text, icons, tracks) into textures from the real DOM layout, and a fragment shader refracts it through rounded shapes with Snell's law, a squircle bevel and a small magnification. The rainbow on the rim comes from tracing red, green and blue at slightly different refractive indices, so it only shows where the surface is sloped. Shapes can merge with a smooth minimum, which is how keys bridge and droplets join.

The DOM stays the real UI. Every glass piece is a button, slider or tab underneath, so focus, keyboard and screen readers work as usual, and the same elements are the fallback when WebGL is missing. Four quality levels, picked by rendering a probe and reading it back:

1. Full refraction with the per-channel rainbow
2. Single-ray refraction at lower resolution
3. CSS backdrop blur with a painted rim
4. Solid fills

The "Solid" switch in the top bar forces level 4, and the page honours reduced motion and reduced transparency settings.

## Measuring it

`tools/` holds Playwright scripts that freeze the animation clock, step it to exact milliseconds and measure rendered pixels: how far the rim bends, how wide the rainbow is, whether a highlight follows the light, how much blue a label shows under the selector lens, contrast of text over bent backgrounds, and so on.

```sh
npm start            # in one terminal
npm run capture      # in another; writes to captures/
```

`notes/LOOP_LOG.md` records every build-measure-critique round per component. `notes/DECISIONS.md` lists design and engineering calls with the option that was rejected.

## Caveats

Frame-time numbers in the notes come from headless Chromium with software WebGL (SwiftShader) on a 4-core machine with no GPU. They say how much JavaScript each frame costs, not how fast a phone renders the shader. Safari and Firefox were not available on the build machine; the glass uses plain WebGL 1, which both support, but nothing here was measured in them.

No payment, network calls or audio. The checkout is a demo with fake items.
