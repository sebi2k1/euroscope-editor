import type { Plane } from '../../core/scenario/scenario.ts';
import { app } from '../app.ts';
import { toggled } from '../state/selection.ts';

export function select(planes: readonly Plane[]): void {
  app.tool = 'select';
  app.select(planes.length > 0 ? { kind: 'planes', ids: planes.map((p) => p.id) } : null);
}

export const isSelected = ({ id }: Plane): boolean => app.selected.planes.some((p) => p.id === id);

/** Adds an aircraft to the selection or takes it out. */
export function toggle({ id }: Plane): void {
  app.tool = 'select';
  app.select(toggled(app.selection, [{ kind: 'planes', ids: [id] }]));
}
