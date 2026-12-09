// Original icons, drawn for this project on a 24-unit grid. Used both as inline SVG (DOM /
// fallback levels) and as Path2D in the textures the glass bends.

export const ICON = {
  home: ['M4.5 10.6 12 4.4l7.5 6.2V19a1 1 0 0 1-1 1h-4v-5.2h-5V20h-4a1 1 0 0 1-1-1z'],
  explore: ['M12 3.2a8.8 8.8 0 1 0 0 17.6 8.8 8.8 0 1 0 0-17.6z', 'M15.6 8.4 13.4 13.4 8.4 15.6 10.6 10.6z'],
  studio: [
    'M11 3.6c.55 3.9 2.15 5.5 6 6.05-3.85.55-5.45 2.15-6 6.05-.55-3.9-2.15-5.5-6-6.05 3.85-.55 5.45-2.15 6-6.05z',
    'M17.6 14.6c.25 1.75.95 2.45 2.7 2.7-1.75.25-2.45.95-2.7 2.7-.25-1.75-.95-2.45-2.7-2.7 1.75-.25 2.45-.95 2.7-2.7z',
  ],
  contact: ['M5.2 5.4h13.6a1.6 1.6 0 0 1 1.6 1.6v8a1.6 1.6 0 0 1-1.6 1.6H10.4L6 20v-3.4h-.8A1.6 1.6 0 0 1 3.6 15V7a1.6 1.6 0 0 1 1.6-1.6z'],
  handset: [
    'M7.3 3.4c.6 0 1.1.4 1.3 1l1 3.1c.2.6 0 1.2-.5 1.6L7.7 10.2c1 2.3 2.8 4.1 5.1 5.1l1.1-1.4c.4-.5 1-.7 1.6-.5l3.1 1c.6.2 1 .7 1 1.3v2.6c0 1-.8 1.8-1.8 1.7C10.5 19.4 4.6 13.5 4.1 5.3 4 4.3 4.8 3.4 5.8 3.4z',
  ],
  backspace: ['M9.2 5.2h10.3a1.6 1.6 0 0 1 1.6 1.6v10.4a1.6 1.6 0 0 1-1.6 1.6H9.2L3.4 12z', 'M12.4 9.4l5.2 5.2', 'M17.6 9.4l-5.2 5.2'],
  speaker: ['M3.6 9.4h3.6L12 5.4v13.2l-4.8-4H3.6z'],
  arc1: ['M15 9.4a3.7 3.7 0 0 1 0 5.2'],
  arc2: ['M17.4 6.9a7.3 7.3 0 0 1 0 10.2'],
  arc3: ['M19.8 4.4a10.8 10.8 0 0 1 0 15.2'],
  slash: ['M3.6 3.6 20.4 20.4'],
  plus: ['M12 6.2v11.6', 'M6.2 12h11.6'],
  minus: ['M6.2 12h11.6'],
  check: ['M6.6 12.6l3.5 3.5 7.4-7.6'],
  lock: ['M7 10.5V8a5 5 0 0 1 10 0v2.5', 'M5.6 10.5h12.8v9.2H5.6z'],
  bell: ['M6 16.5V11a6 6 0 0 1 12 0v5.5l1.4 1.5H4.6z', 'M10 20.2a2.2 2.2 0 0 0 4 0'],
  search: ['M10.6 4.2a6.4 6.4 0 1 0 0 12.8 6.4 6.4 0 1 0 0-12.8z', 'M15.4 15.4 20 20'],
  timer: ['M12 5.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 1 0 0-15z', 'M12 9v4.2l2.6 1.6', 'M9.6 2.8h4.8'],
  share: ['M12 3.8v10.4', 'M8.4 7.2 12 3.6l3.6 3.6', 'M7 10.2H5.8v9.8h12.4v-9.8H17'],
  star: ['M12 4.2l2.3 4.8 5.2.7-3.8 3.6.9 5.2L12 16l-4.6 2.5.9-5.2-3.8-3.6 5.2-.7z'],
  trash: ['M5 7h14', 'M9.5 7V5h5v2', 'M7 7l.8 12.2h8.4L17 7'],
  chevron: ['M9.5 6.5 15 12l-5.5 5.5'],
};

export function svg(name: keyof typeof ICON, opts: { fill?: boolean; size?: number; cls?: string } = {}): string {
  const size = opts.size ?? 24;
  const paths = ICON[name].map((d) => `<path d="${d}"/>`).join('');
  const paint = opts.fill
    ? 'fill="currentColor" stroke="none"'
    : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  return `<svg class="${opts.cls ?? 'icon'}" viewBox="0 0 24 24" width="${size}" height="${size}" ${paint} aria-hidden="true" focusable="false">${paths}</svg>`;
}
