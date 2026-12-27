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

- `src/layout.js`: positions and the camera path for the whole scroll
- `src/world/`: one file per zone (door, corridor, shaft, pit, finale)
- `src/glass.js`: the liquid glass shader. Any element with `data-glass` gets it
- `src/drag.js`: grabbing, throwing and spinning
- `tools/models.mjs`: turns raw Meshy GLBs into the packed files in `public/models`

## Handy URLs

`?low` and `?high` force a quality level, `?flat` shows the still version, `?t=2.4` starts part way through.

Hand, sneaker, artichoke, mountain and phone were made with Meshy. Everything else is built in code.
