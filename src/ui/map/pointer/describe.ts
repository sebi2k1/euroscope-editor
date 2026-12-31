import type { Plane } from '../../../core/scenario/scenario.ts';
import { pieceTitle } from '../../../core/sector/names.ts';
import { osmTitle } from '../../osm-kinds.ts';
import { wayName } from '../../traffic/planes.ts';
import type { Hit } from './hits.ts';

/** What is under the pointer, in one line. */
export function describe(hit: Hit): string {
  switch (hit.kind) {
    case 'piece':
      return `${hit.piece.kind === 'exit' ? 'Runway exit' : 'Taxiway'} ${pieceTitle(hit.piece)} · ${hit.piece.speed || '–'} kt`;
    case 'label':
      return `Free text ${hit.label.text} · ${hit.label.group}`;
    case 'line':
      return `Geo line ${hit.segment.group} · ${hit.segment.color || 'default colour'}`;
    case 'region':
      return `Region ${hit.region.name} · ${hit.region.color}`;
    case 'runway':
      return `Runway ${hit.runway.label}`;
    case 'plane':
      return describePlane(hit.plane);
    case 'osm':
      return `OpenStreetMap · ${osmTitle(hit.item)}`;
  }
}

function describePlane(plane: Plane): string {
  const { callsign, plan, start } = plane;
  const parts = [callsign, plan?.type, plan && `${plan.from || '–'} → ${plan.to || '–'}`, wayName(plane), start > 0 && `minute ${start}`];
  return parts.filter(Boolean).join(' · ');
}
