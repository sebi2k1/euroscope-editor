import type { MapSymbol } from './maps.ts';

type Stroke = MapSymbol[number];

const STROKES: Record<string, (v: number[]) => Stroke> = {
  MOVETO: (v) => ({ d: 'M', v }),
  LINETO: (v) => ({ d: 'L', v }),
  POLYGON: (v) => ({ d: 'P', v }),
  SETPIXEL: ([x, y]) => ({ d: 'F', v: [x, y, x + 1, y + 1] }),
  FILLRECT: (v) => ({ d: 'F', v }),
  ARC: (v) => arc(v, false),
  FILLARC: (v) => arc(v, true),
  ELLIPSE: (v) => arc(v, true),
};

/** Reads a line that draws a part of a symbol, or returns null if it does something else. */
export const parseStroke = (key: string, fields: readonly string[]): Stroke | null =>
  Object.hasOwn(STROKES, key) ? STROKES[key](fields.map(Number)) : null;

/** It has one radius or two. An ellipse has no start and end. */
function arc(v: readonly number[], isFilled: boolean): Stroke {
  const [x, y, rx] = v;
  const [ry, start = 0, end = 360] = v.length % 2 === 0 ? v.slice(3) : [rx, ...v.slice(3)];
  return { d: 'A', v: [x, y, rx, ry, start, end === start ? start + 360 : end, isFilled ? 1 : 0] };
}
