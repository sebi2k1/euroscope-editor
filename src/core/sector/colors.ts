import type { LineDoc, LineId, Section } from '../files/linedoc.ts';

/** Colours of a sector file: one number, which is red + green * 256 + blue * 65536. */

export const MAX_COLOR = 0xffffff;

/** A line such as `#define COLOR_TAXI 8421504`. */
export interface Define {
  id: LineId;
  name: string;
  value: number;
}

export const isDefine = (line: string): boolean => /^\s*#define\b/i.test(line);

export function parseDefines(doc: LineDoc, section: Section): Define[] {
  return section.ids.flatMap((id) => {
    const [, name, value] = /^\ufeff?\s*#define\s+(\S+)\s+(\d+)/i.exec(doc.text(id)) ?? [];
    return name === undefined ? [] : [{ id, name, value: Number(value) }];
  });
}

const partsOf = (color: number): number[] => [color & 255, (color >> 8) & 255, (color >> 16) & 255];

export const colorToCss = (color: number): string => `rgb(${partsOf(color).join()})`;

export const colorToHex = (color: number): string => `#${partsOf(color).map((part) => part.toString(16).padStart(2, '0')).join('')}`;

export function hexToColor(hex: string): number {
  const [blue, green, red] = partsOf(parseInt(hex.slice(1), 16));
  return red + green * 256 + blue * 65536;
}
