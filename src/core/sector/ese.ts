import type { LineDoc, LineId, Section } from '../files/linedoc.ts';
import { isOnEarth, type LatLon } from '../geo/coords.ts';
import { isOverflowing, parseCoord } from '../geo/notation.ts';
import { colonFields } from './fields.ts';
import { NO_SHIFT } from './offset.ts';
import { dataLines, type BadLine, type DataLine, type Parsed } from './section.ts';

/** One coordinate of a shape and the line it is written on. */
export interface Vertex extends LatLon {
  line: LineId;
}

/** A `TAXI` block: one piece of the ground network. */
export interface Taxi {
  kind: 'taxi';
  /** The header line. It also identifies the piece. */
  id: LineId;
  name: string;
  /** Maximum speed as written. */
  speed: string;
  /** Usage flag, or null if the line has none. */
  flag: number | null;
  /** End point name (stand, holding point, ...). It belongs to the last coordinate. */
  end: string;
  pts: Vertex[];
}

/** An `EXIT` block: one way off a runway. */
export interface Exit {
  kind: 'exit';
  id: LineId;
  runway: string;
  name: string;
  /** LEFT or RIGHT, as written. */
  side: string;
  speed: string;
  pts: Vertex[];
}

export type Piece = Taxi | Exit;

/** Only aircraft may use a piece with flag 1, only vehicles one with flag 2, and both one with flag 3 or none. */
export const isForVehicles = ({ flag }: Pick<Taxi, 'flag'>): boolean => flag === 2;

/** What a piece is there for. `end` leads to a stand, a holding point or another named place. */
export type Purpose = 'taxi' | 'end' | 'exit' | 'vehicle';

export function purposeOf(piece: Piece): Purpose {
  if (piece.kind === 'exit') return 'exit';
  if (isForVehicles(piece)) return 'vehicle';
  return piece.end !== '' ? 'end' : 'taxi';
}

const OVERFLOW = 'Minutes or seconds above 60. Check whether decimal minutes were meant.';

export function parseGround(doc: LineDoc, section: Section, start = NO_SHIFT): Parsed<Piece> {
  const items: Piece[] = [];
  const bad: BadLine[] = [];
  for (const line of dataLines(doc, section, start, bad)) {
    const word = /^\s*([A-Za-z]+)\s*:/.exec(line.data)?.[1].toUpperCase();
    if (word === 'TAXI') items.push(taxiOf(line));
    else if (word === 'EXIT') items.push(exitOf(line));
    else if (word === 'COORD') bad.push(...addVertex(items.at(-1), line));
    else bad.push({ line: line.id, why: 'EuroScope doesn’t define this kind of line in [GROUND].' });
  }
  return { items, bad };
}

function taxiOf({ id, data }: DataLine): Taxi {
  const [, name = '', speed = '', third = '', fourth = ''] = colonFields(data);
  // The usage flag may be left out. The end point name starts with a letter, so the two can't be mixed up.
  const hasFlag = /^\d+$/.test(third);
  return { kind: 'taxi', id, name, speed, flag: hasFlag ? Number(third) : null, end: hasFlag || third === '' ? fourth : third, pts: [] };
}

function exitOf({ id, data }: DataLine): Exit {
  const [, runway = '', name = '', side = '', speed = ''] = colonFields(data);
  return { kind: 'exit', id, runway, name, side, speed, pts: [] };
}

/** Returns what is wrong with the line. */
function addVertex(piece: Piece | undefined, { id: line, data, shift }: DataLine): BadLine[] {
  const [, latText = '', rest = ''] = colonFields(data);
  const [lonText, ...extra] = rest.split(/\s+/);
  const [lat, lon] = [parseCoord(latText, 'lat'), parseCoord(lonText, 'lon')];
  if (lat === null || lon === null || !isOnEarth({ lat, lon })) return [{ line, why: 'This coordinate can’t be read.' }];
  if (!piece) return [{ line, why: 'This coordinate comes before any TAXI or EXIT line.' }];
  piece.pts.push({ line, lat: lat + shift.lat, lon: lon + shift.lon });
  if (extra.length > 0) return [{ line, why: 'Text after the coordinate without a “;”.', used: true }];
  return isOverflowing(latText) || isOverflowing(lonText) ? [{ line, why: OVERFLOW, used: true }] : [];
}

/** A text at a position: a `[FREETEXT]` line of the .ese or a `[LABELS]` line of the .sct. */
export interface Label extends LatLon {
  id: LineId;
  group: string;
  text: string;
  /** Colour as written, only for .sct labels. */
  color: string;
}

export const DEFAULT_GROUP = 'Default group';

export function parseFreetext(doc: LineDoc, section: Section, start = NO_SHIFT): Parsed<Label> {
  const items: Label[] = [];
  const bad: BadLine[] = [];
  for (const { id, data, shift } of dataLines(doc, section, start, bad)) {
    const fields = colonFields(data);
    const [latText, lonText = ''] = fields;
    const [lat, lon] = [parseCoord(latText, 'lat'), parseCoord(lonText, 'lon')];
    if (lat === null || lon === null || fields.length < 3) {
      bad.push({ line: id, why: 'This text line can’t be read.' });
      continue;
    }
    if (isOverflowing(latText) || isOverflowing(lonText)) bad.push({ line: id, why: OVERFLOW, used: true });
    // Real screens show that EuroScope stops at the next colon: a fifth value is not part of the text.
    const [group, text] = fields.length > 3 ? fields.slice(2) : [DEFAULT_GROUP, fields[2]];
    items.push({ id, lat: lat + shift.lat, lon: lon + shift.lon, group, text, color: '' });
  }
  return { items, bad };
}

/** A line of `[POSITIONS]`: a controller and the frequency that belongs to the callsign. */
export interface Position {
  callsign: string;
  frequency: string;
}

export function parsePositions(doc: LineDoc, section: Section): Parsed<Position> {
  const fields = section.ids.slice(1).map((id) => colonFields(doc.text(id)));
  const items = fields.map(([callsign, , frequency = '']) => ({ callsign, frequency }));
  return { items: items.filter((p) => p.callsign !== '' && /^\d{3}\.\d{3}$/.test(p.frequency)), bad: [] };
}
