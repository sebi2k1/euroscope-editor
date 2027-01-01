import type { LatLon } from '../../core/geo/coords.ts';
import { inOrder } from '../../core/lists.ts';
import type { Stand } from '../../core/plugins/stands.ts';
import type { Plane } from '../../core/scenario/scenario.ts';
import type { Taxi } from '../../core/sector/ese.ts';
import * as parking from '../../core/traffic/parking.ts';
import { app } from '../app.ts';
import { taxis } from './airport.ts';
import { kept } from './kept.ts';
import { onGround } from './planes.ts';

/** The stands and holding points of the airport, and who stands there. */

export const standNames = (): string[] => kept('stands', () => inOrder(taxis().map((t) => t.end)).filter((name) => name !== ''));
/** The lines that lead to a stand or holding point. */
export const standLines = (name: string): (readonly LatLon[])[] => taxis().filter((t) => t.end === name).map((t) => t.pts);

/** The named end that an aircraft stands at. */
export const parkedAt = (p: Plane) => kept(`parked ${p.id}`, () => (onGround(p) ? parking.parkedAt(p, taxis()) : undefined));
/** Who stands at each of them. */
export const standing = (): Map<string, Plane[]> => kept('standing', () => Map.groupBy(app.scenarios.traffic!.planes.filter(parkedAt), (p) => parkedAt(p)!.piece.end));
/** How far before the ends the aircraft here stand. */
export const usualGap = (): number => kept('gap', () => parking.usualGap(app.scenarios.traffic!.planes.filter(onGround), taxis()));

/** What Ground Radar knows about the stand that a line leads to. */
export const listedStand = (leadIn: Taxi): Stand | undefined => kept(`stand ${leadIn.id}`, () => parking.listedStand(leadIn, app.tables.stands?.stands ?? []));
