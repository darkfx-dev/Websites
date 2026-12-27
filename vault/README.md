# Vault

A scroll-driven 3D portfolio. You open a vault door, slide sideways past six deposit boxes, follow a marble down a spiral, drop into a physics pit and end up at a phone.

## Run it

    npm install
    npm run dev
    npm run build    # writes dist/, which is plain static files

## Change the content

Everything you would normally edit is in `src/content.js`.

- `projects`: name, text and tags. Fill in `url` and the box gets an "Open" button.
- `contact`: GitHub link, plus `email`, which stays hidden while it is empty.

## Where things are

- `src/timing.js`: where every box and stop sits on the timeline, and how scroll maps to it
- `src/layout.js`: positions and the camera path for the whole scroll
- `src/framing.js`: how upright screens zoom so the object fits between the top bar and the sheet
- `src/world/`: one file per room (door, corridor, shaft, pit, finale). Only the door is built before the page opens. The rest are generators that build a piece per frame in the background
- `src/dom.js` and `src/ui.js`: the text panels, the phone sheet and dock, the arrows and swipes
- `src/glass.js`: the liquid glass shader, plus the round opening used between rooms. Any element with `data-glass` gets it
- `src/drag.js`: grabbing, throwing and spinning. On touch, sideways turns an object and up or down scrolls
- `tools/models.mjs`: packs raw Meshy GLBs into `public/models`. Each model comes out twice, full size and `.s` for phones

The phone layout is one block in `src/style.css`, under `@media (max-aspect-ratio: 1/1)`. It is not the desktop layout squeezed down, so change both when you add a panel.

## Handy URLs

`?low` and `?high` force a quality level, `?flat` shows the still version, `?t=2.4` starts part way through.

Hand, sneaker, artichoke, mountain and phone were made with Meshy. Everything else is built in code.
