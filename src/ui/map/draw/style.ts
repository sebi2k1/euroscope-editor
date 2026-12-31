import type { Ctx } from './canvas.ts';

export const COLORS = {
  taxi: '#3ddc84',
  end: '#ff7a6b',
  exit: '#63a9ff',
  vehicle: '#e8b339',
  casing: 'rgba(8,10,13,.72)',
  select: '#ffffff',
  /** What is marked, as on EuroScope's buttons. */
  mark: '#ff8040',
  /** A line that has found something to join, as when EuroScope draws a taxi route by hand. */
  snap: '#ffd24d',
  osm: '#b48cff',
  ink: '#0b0c0e',
  muted: '#a3b8b2',
  /** Two arrivals that come too close. */
  bad: '#ff7a70',
};

export const FONT = '"Cascadia Mono", Consolas, "DejaVu Sans Mono", Menlo, monospace';

export function setText(ctx: Ctx, align: CanvasTextAlign = 'center', size = 11): void {
  ctx.font = `${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
}
