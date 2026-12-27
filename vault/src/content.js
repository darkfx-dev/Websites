// Everything you would normally want to edit lives in this file.

export const contact = {
  github: 'https://github.com/darkfx-dev',
  githubLabel: 'github.com/darkfx-dev',
  // Add an address and an email button appears in the last section. Leave empty to hide it.
  email: '',
};

// One entry per deposit box, left to right. Set `url` and the card gets an Open button.
export const projects = [
  {
    id: 'oblik', object: 'sneaker', niche: 'white',
    name: 'OBLIK', kind: 'Footwear brand site',
    text: 'Sneakers cut at an angle. One long scroll in five chapters, each committed to a single style, that ends in a ring of shoes you can turn.',
    made: ['WebGL', 'Scroll', 'Brand'], url: '',
  },
  {
    id: 'kaelhorn', object: 'mountain', niche: 'cobalt',
    name: 'Kaelhorn', kind: 'Real-time landscape',
    text: 'A live alpine peak in the browser, with snowfields, a forest, wind in the grass and moving cloud. Play the film or fly the camera yourself.',
    made: ['Terrain', 'Physics', 'Camera'], url: '',
  },
  {
    id: 'glass', object: 'glass', niche: 'cobalt',
    name: 'Liquid Glass Lab', kind: 'Shader study',
    text: 'An interface where the buttons are lenses. The page holds the labels and a shader draws the glass in exactly the same place.',
    made: ['GLSL', 'Refraction', 'UI'], url: '',
  },
  {
    id: 'effects', object: 'cursor', niche: 'white',
    name: 'Web/effects', kind: 'Interaction library',
    text: 'Ten drop-in scroll and cursor effects. Every one has its own demo page, a React wrapper and a version for people who turn motion off.',
    made: ['GSAP', 'WebGL', 'React'], url: '',
  },
  {
    id: 'wraith', object: 'ghost', niche: 'cobalt',
    name: 'The Hollow Wraith', kind: 'Character piece',
    text: 'A Halloween ghost built procedurally in Blender, then brought live into the browser with the modelling panels still around it.',
    made: ['Blender', 'Procedural', 'three.js'], url: '',
  },
  {
    id: 'albe', object: 'artichoke', niche: 'white',
    name: 'ALBE', kind: 'Restaurant concept',
    text: 'A twelve-course vegetarian tasting room. An opening film, a spiral of plates that follows your scroll, and a table booking flow.',
    made: ['Film', 'Gallery', 'Booking'], url: '',
  },
];

// Stops on the way down the spiral.
export const stations = [
  { id: 'shape', light: 'First it gets', bold: 'a shape.', text: 'Every object starts as a lump of clay in Blender, Meshy or plain code. Then it gets trimmed until a phone can carry it.' },
  { id: 'light', light: 'Then it gets', bold: 'light.', text: 'One key, one bounce, soft shadows where things touch. If the object looks real without a texture, the lighting is right.' },
  { id: 'move', light: 'Then it gets', bold: 'weight.', text: 'Things roll, lag, overshoot and settle. Your scroll is the only engine, so nothing moves unless you do.' },
  { id: 'build', light: 'Then it gets', bold: 'built.', text: 'three.js, GLSL and hand-written front end. One canvas, no video, and a plain page underneath for browsers without WebGL.' },
];

// File sizes drive the loading percentage.
export const models = ['hand', 'sneaker', 'mountain', 'artichoke', 'phone'];
