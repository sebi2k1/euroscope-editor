import type { Label } from '../../core/sector/ese.ts';
import { app } from '../app.ts';
import { FONT } from './draw/style.ts';

const measuring = document.createElement('canvas').getContext('2d')!;
const widths = new Map<string, number>();

/** The size of a text on the screen, for drawing it and for clicking on it. */
export function sizeOf({ text }: Label): { w: number; h: number } {
  let w = widths.get(text);
  if (w === undefined) {
    measuring.font = `11px ${FONT}`;
    widths.set(text, (w = Math.max(8, measuring.measureText(text).width)));
  }
  return { w, h: 13 };
}

/** Whether a place on the screen is on a text, or less than `room` pixels beside it. */
export function isOnLabel(label: Label, x: number, y: number, room: number): boolean {
  const [lx, ly] = app.view.toScreen(label);
  const { w, h } = sizeOf(label);
  return Math.abs(lx - x) <= w / 2 + room && Math.abs(ly - y) <= h / 2 + room;
}
