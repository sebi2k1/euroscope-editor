/**
 * The symbols, drawn on a grid of 20 by 20 with thin square lines, like the ones in EuroScope's own bar.
 * Each is a stroked path, or a pair of a stroked and a filled one.
 */
const ICONS = {
  // Files
  open: 'M2.5 16.5v-12h5l2 2h8v10z',
  file: 'M4.5 2.5h7l4 4v11h-11z M11.5 2.5v4h4',
  save: ['M3 3h11l3 3v11H3z M6.5 3v4h6V3', 'M6 11h8v6H6z'],
  download: 'M10 3v9 M6 8.5l4 4 4-4 M3 13.5V17h14v-3.5',
  export: 'M10 12.5v-9 M6 7.5l4-4 4 4 M3 13.5V17h14v-3.5',
  busy: 'M10 3a7 7 0 1 1-7 7',
  apply: 'M4.5 2.5h11v15h-11z M10 5.5v7 M7 10l3 3 3-3',
  compare: 'M2.5 3.5h6v13h-6z M11.5 3.5h6v13h-6z M4.5 7h2 M4.5 10h2 M13.5 7h2 M13.5 13h2',
  // Tools
  select: ['', 'M5 2v14l3.6-3.3 2.4 5.3 2.3-1-2.4-5.2H16z'],
  taxi: ['M4 16l5-8h7', 'M2 14h4v4H2z M14 6h4v4h-4z'],
  exit: ['M5 6.5c6 0 8 4 8 9', 'M1 2.5h18V6H1z M9.5 13h7L13 18z'],
  region: ['', 'M3 7l8-4 6 5-2 9H6z'],
  line: 'M3 16l5-10 4 6 5-9',
  text: 'M4 6.5v-3h12v3 M10 3.5v13 M7.5 16.5h5',
  measure: 'M2.5 13.5h4v4h-4z M8.5 11.5l1.8-1.8 M12.2 7.8L14 6 M15.9 4.1L17.5 2.5',
  fit: ['M3 7V3h4 M13 3h4v4 M17 13v4h-4 M7 17H3v-4', 'M8 8h4v4H8z'],
  undo: 'M7 3L3 7l4 4 M3.5 7H12c3 0 5 2 5 4.8s-2 4.7-5 4.7H7',
  redo: 'M13 3l4 4-4 4 M16.5 7H8c-3 0-5 2-5 4.8s2 4.7 5 4.7h5',
  keys: 'M1.5 5.5h17v9h-17z M4.5 8.5h.5 M7.7 8.5h.5 M10.9 8.5h.5 M14.1 8.5h.5 M6 11.5h8',
  // What can be done with an object
  split: ['M2 10h4 M14 10h4 M10 2.5v15', 'M5 8h4v4H5z M11 8h4v4h-4z'],
  join: ['M1.5 10h6 M18.5 10h-6 M4 6.5L7.5 10 4 13.5 M16 6.5L12.5 10l3.5 3.5', 'M8.5 8h3v4h-3z'],
  reverse: 'M4 7h12 M13 4l3 3-3 3 M16 13H4 M7 10l-3 3 3 3',
  delete: 'M3.5 5.5h13 M7.5 5V2.5h5V5 M5.5 5.5l1 12h7l1-12 M8.5 8.5v6 M11.5 8.5v6',
  up: ['', 'M10 5l6 9H4z'],
  down: ['', 'M10 15L4 6h12z'],
  more: ['', 'M15 10L6 16V4z'],
  chain: ['M3 15l5-9 5 6 4-8', 'M1.5 13h3v3h-3z M6.5 4.5h3v3h-3z M11.5 10.5h3v3h-3z M15.5 2.5h3v3h-3z'],
  fix: 'M12.5 3a4.3 4.3 0 0 0-3.8 6L3 14.7 5.3 17 11 11.3a4.3 4.3 0 0 0 6-3.8l-2.6 1.6-2.5-.9-.9-2.5z',
  add: 'M10 3.5v13 M3.5 10h13',
  minus: 'M3.5 10h13',
  move: 'M3 10h13 M11 5l5 5-5 5',
  unequal: 'M4 7.5h12 M4 12.5h12 M13 3.5l-6 13',
  close: 'M4.5 4.5l11 11 M15.5 4.5l-11 11',
  swap: 'M6.5 4v12 M3.5 13l3 3 3-3 M13.5 16V4 M10.5 7l3-3 3 3',
  target: ['M10 1.5v6 M10 12.5v6 M1.5 10h6 M12.5 10h6', 'M9 9h2v2H9z'],
  search: 'M8.5 3a5.5 5.5 0 1 0 0 11 5.5 5.5 0 1 0 0-11z M12.6 12.6l4.6 4.6',
  // Who may use it
  aircraft: ['', 'M10 1.5c.9 0 1.4 1.1 1.4 2.6v3.6l6.6 4.1v1.9l-6.6-2v3.6l2 1.5v1.4L10 17.3l-3.4.9v-1.4l2-1.5v-3.6l-6.6 2v-1.9l6.6-4.1V4.1c0-1.5.5-2.6 1.4-2.6z'],
  vehicle: ['', 'M1.5 13.5V6h10v7.5z M12.5 13.5V8H16l2.5 3v2.5z M3.2 15a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 1 0-3.8 0z M13 15a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 1 0-3.8 0z'],
  same: 'M7.5 7.5h10v10h-10z M4.5 12.5h-2v-10h10v2',
  dice: ['M3 3h14v14H3z', 'M6 6h2.4v2.4H6z M11.6 6H14v2.4h-2.4z M8.8 8.8h2.4v2.4H8.8z M6 11.6h2.4V14H6z M11.6 11.6H14V14h-2.4z'],
  osm: 'M2.5 5.5l5-2.5 5 2.5 5-2.5v11.5l-5 2.5-5-2.5-5 2.5z M7.5 3v11.5 M12.5 5.5V17',
  play: ['', 'M5 3l12 7-12 7z'],
  pause: ['', 'M4.5 3.5h4v13h-4z M11.5 3.5h4v13h-4z'],
  // Tabs and windows
  edit: 'M3 17l1-4.5L13.5 3 17 6.5 7.5 16z M11.5 5l3.5 3.5',
  checks: 'M3 10.5l4.5 4.5L17 4.5',
  route: ['M5 16h7.5a3 3 0 0 0 0-6h-5a3 3 0 0 1 0-6H15', 'M2 14h4v4H2z M14 2h4v4h-4z'],
  changes: 'M10 2.5v9 M5.5 7h9 M5.5 16h9',
  sequence: ['M10 2v16', 'M12 3h5.5v2.5H12z M12 8.7h5.5v2.5H12z M12 14.5h5.5V17H12z M2.5 5.8H8v2.5H2.5z M2.5 11.6H8v2.5H2.5z'],
  network: ['M4 4.5l6 5.5 6-5.5 M10 10v6', 'M2 2.5h4v4H2z M14 2.5h4v4h-4z M8 14h4v4H8z M8.5 8.5h3v3h-3z'],
  names: 'M2 15l4-11 4 11 M3.4 11.5h5.2 M17 8.5V15 M17 11.7a2.6 3.2 0 1 0 0 .1',
  near: ['M10 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13z M10 1v3 M10 16v3 M1 10h3 M16 10h3', 'M8.5 8.5h3v3h-3z'],
  screen: 'M2.5 3.5h15v10h-15z M10 13.5v3 M6 16.5h8',
  store: 'M7 3.5H2.5v10h15v-10H13 M10 1.5V9 M7 6.5l3 3 3-3 M6 16.5h8 M10 13.5v3',
  view: ['M2.5 6h4l1.5-2.5h4L13.5 6h4v10h-15z', 'M10 8a2.9 2.9 0 1 0 0 5.8A2.9 2.9 0 1 0 10 8z'],
  speed: 'M2.5 15.5a7.5 7.5 0 0 1 15 0 M2.5 15.5H5 M15 15.5h2.5 M10 8v2 M10 15.5l3.5-5',
  rotate: 'M15.6 6.5A6.6 6.6 0 1 0 16.6 10.5 M16.5 2.5v4.5H12',
  reset: 'M4.4 6.5A6.6 6.6 0 1 1 3.4 10.5 M3.5 2.5v4.5H8',
  radar: ['M3 16.5A9.5 9.5 0 0 1 16.5 3 M6.5 16.5A6 6 0 0 1 16.5 6.5 M10 10l6 6.5', 'M8.5 8.5h3v3h-3z'],
  lock: ['M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9', 'M4.5 9h11v8.5h-11z'],
  // What a sector file holds
  runway: ['M6 2v16 M14 2v16', 'M9.2 3h1.6v3H9.2z M9.2 8.5h1.6v3H9.2z M9.2 14h1.6v3H9.2z'],
  centreline: ['M10 2v2 M10 6v2 M10 10v2 M7 3h6 M5.5 9h9', 'M8.7 13.5h2.6v5H8.7z'],
  departure: 'M2.5 16.5h15 M3.5 12.5l11-8 M9.5 4h5.5v5.5',
  arrival: 'M2.5 16.5h15 M4 4.5l11 8 M15.5 7v5.5H10',
  airway: ['M2 14.5L18 5.5', 'M4.5 7.5h7L8 13z'],
  boundary: 'M3 7V3h4 M9 3h3 M14 3h3v4 M17 9v3 M17 14v3h-3 M12 17H9 M7 17H3v-3 M3 12V9',
  holding: 'M2.5 8h15 M3 12h2.5 M8.7 12h2.6 M14.5 12H17',
  building: 'M3.5 17v-13h7v13z M10.5 9h6v8h-6 M6 7.5h2 M6 10.5h2 M6 13.5h2',
  fixpoint: 'M10 3.5L17 16H3z',
  vor: ['M6 3.5h8l4 6.5-4 6.5H6L2 10z', 'M9 9h2v2H9z'],
  ndb: ['M10 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7z M10 1.5v2 M10 16.5v2 M1.5 10h2 M16.5 10h2 M4 4l1.4 1.4 M14.6 14.6L16 16 M16 4l-1.4 1.4 M5.4 14.6L4 16', 'M9 9h2v2H9z'],
  // How bad it is
  error: 'M10 2.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 1 0 0-15z M7 7l6 6 M13 7l-6 6',
  warning: ['M10 2.5l8.5 15h-17z M10 8v4.5', 'M9.2 14h1.6v1.7H9.2z'],
  info: ['M10 2.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 1 0 0-15z M10 9.5v4.5', 'M9.2 6h1.6v1.7H9.2z'],
} satisfies Record<string, string | [stroke: string, fill: string]>;

export type IconName = keyof typeof ICONS;

/** The filled part of a symbol, for drawing it on the map. */
export const filled = (name: 'aircraft'): string => ICONS[name][1];

/** The lines of a symbol that has nothing else. */
export const strokes = (name: 'add' | 'minus' | 'move' | 'unequal'): string => ICONS[name];

export function Icon({ name }: { name: IconName }) {
  const icon: string | string[] = ICONS[name];
  const [stroke, fill] = typeof icon === 'string' ? [icon, ''] : icon;
  return (
    <svg class="icon" viewBox="0 0 20 20" aria-hidden="true">
      {stroke !== '' && <path d={stroke} />}
      {fill !== '' && <path class="fill" d={fill} />}
    </svg>
  );
}
