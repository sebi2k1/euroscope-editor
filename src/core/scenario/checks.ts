import type { Tx } from '../files/history.ts';
import type { LineDoc } from '../files/linedoc.ts';
import type { Finding } from '../findings.ts';
import { distance, nearestOnSegment, type LatLon } from '../geo/coords.ts';
import { addTo } from '../lists.ts';
import type { Piece, Position } from '../sector/ese.ts';
import type { Places } from '../sector/places.ts';
import type { Procedure } from '../sector/procedures.ts';
import { directionsOf } from '../sector/runways.ts';
import type { Runway } from '../sector/sct.ts';
import { needsSid, sidProblems } from './departure-checks.ts';
import { addIls, setController, setNamedRoute } from './edit.ts';
import { airportsIn, isOnGround, landsOn, MAX_ILS, placeOf, type Plane, type Scenario } from './scenario.ts';
import { sidOf } from './sid-and-star.ts';

/** What the open sector file knows about the airports of a scenario. */
export interface Surroundings {
  places: Places;
  procedures: readonly Procedure[];
  positions: readonly Position[];
  /** The runways of the airport that the scenario is about. Others have some of the same name. */
  runways: readonly Runway[];
  /** The ground network there, or none if it isn't open. */
  pieces: readonly Piece[];
}

/** An aircraft further than this from every taxiway and runway can't roll anywhere. */
const OFF_NETWORK_METRES = 40;
/** Lines that begin further away than this are at another airport. */
const AIRPORT_METRES = 4000;
/** Beyond this, the way of a flight no longer matters to who works the airport. */
const NEARBY_METRES = 150_000;
/** Two aircraft closer than this are at one place, on the ground and in the air. */
const TOGETHER_METRES = { ground: 12, air: 200 };
const TOGETHER_FEET = 300;

type Found = Omit<Finding, 'doc'>;

/** Looks for what keeps a scenario from running as meant. Without a sector file, only the scenario itself is checked. */
export function checkScenario(doc: LineDoc, s: Scenario, env: Surroundings | null): Finding[] {
  const found = [checkElevation(s), checkCallsigns(s), checkOwners(doc, s), checkLandings(doc, s, env?.runways ?? []), checkTogether(s), checkRunwayCount(s)];
  if (env) found.push(checkPoints(s, env.places), checkDepartures(s, env), checkRolling(s, env), checkFrequencies(doc, s, env.positions), checkNamedRoutes(doc, s, env.procedures));
  return found.flat().map((f) => ({ ...f, doc }));
}

const about = (plane: Plane, line = plane.id) => ({ line, plane: plane.id, at: plane });

/** Scenarios use the same few routes again and again, so what is wrong with one counts once, with the first who fly it. */
function grouped(rule: Found['rule'], groups: ReadonlyMap<string, readonly Plane[]>, fixOf?: (what: string) => Found['fix']): Found[] {
  return [...groups].map(([what, planes]) => {
    const [first] = planes;
    const more = planes.length > 3 ? ` + ${planes.length - 3}` : '';
    const text = `${what}: ${planes.slice(0, 3).map((p) => p.callsign).join(', ')}${more}`;
    return { rule, text, ...about(first, first.lines.$ROUTE), fix: fixOf?.(what) };
  });
}

function checkElevation(s: Scenario): Found[] {
  const [first] = s.planes;
  return s.altitude || !first ? [] : [{ rule: 'elevation', text: 'AIRPORT_ALT', line: first.id, at: first }];
}

function checkCallsigns(s: Scenario): Found[] {
  const again = s.planes.filter((p, i) => s.planes.findIndex((q) => q.callsign === p.callsign) < i);
  return again.map((p) => ({ rule: 'callsign', text: p.callsign, ...about(p) }));
}

/** Where the lines of an aircraft name it: the number of the field, and what stands before the callsign there. */
const NAMED_IN = { $FP: [0, '$FP'], SIMDATA: [1, ''], $ROUTE: [1, ''] } as const;

/** Lines that name another aircraft than the one they belong to. */
function checkOwners(doc: LineDoc, s: Scenario): Found[] {
  const kinds = Object.keys(NAMED_IN) as (keyof typeof NAMED_IN)[];
  return s.planes.flatMap((plane) => kinds.map((kind) => otherOwner(doc, plane, kind)).filter((found) => found !== undefined));
}

function otherOwner(doc: LineDoc, plane: Plane, kind: keyof typeof NAMED_IN): Found | undefined {
  const line = plane.lines[kind];
  const f = line === undefined ? [] : doc.text(line).split(':');
  const namesNobody = kind === '$ROUTE' && f.length < 3;
  if (line === undefined || namesNobody) return undefined;
  const [at, before] = NAMED_IN[kind];
  const named = f[at].slice(before.length).trim();
  if (named === plane.callsign) return undefined;
  const fixed = f.with(at, before + plane.callsign).join(':');
  const fix = { label: `Change to ${plane.callsign}`, run: (tx: Tx) => tx.set(doc, line, fixed) };
  return { rule: 'owner', text: `${kind} line for ${named}, below ${plane.callsign}`, ...about(plane, line), fix };
}

/** Arrivals on runways that the setup doesn't have. Flights to somewhere else often have the runway there in their route. */
function checkLandings(doc: LineDoc, s: Scenario, runways: readonly Runway[]): Found[] {
  const [home] = airportsIn(s);
  const missing = new Map<string, Plane[]>();
  for (const p of s.planes) {
    const runway = landsOn(p.route);
    if (runway !== null && p.plan?.to === home && !s.ils.some((i) => i.runway === runway)) addTo(missing, runway, p);
  }
  return grouped('landing', missing, (runway) => {
    const known = s.ils.length < MAX_ILS ? directionsOf(runways).find((d) => d.runway === runway) : undefined;
    return known && { label: 'Add it', run: (tx) => addIls(tx, doc, s, known) };
  });
}

function checkTogether(s: Scenario): Found[] {
  const areTogether = (p: Plane, q: Plane) =>
    q.start === p.start && Math.abs(q.altitude - p.altitude) < TOGETHER_FEET && distance(p, q) < TOGETHER_METRES[isOnGround(p, s) ? 'ground' : 'air'];
  return s.planes.flatMap((p, i) => {
    const twin = s.planes.slice(0, i).find((q) => areTogether(p, q));
    return twin ? [{ rule: 'together', text: `${p.callsign} and ${twin.callsign}`, ...about(p) }] : [];
  });
}

const checkRunwayCount = ({ ils }: Scenario): Found[] => (ils.length > MAX_ILS ? [{ rule: 'many', text: `${ils.length} runways`, line: ils[MAX_ILS].line }] : []);

function checkPoints(s: Scenario, places: Places): Found[] {
  const unknown = new Map<string, Plane[]>();
  for (const p of s.planes) for (const name of unknownPoints(p, s, places)) addTo(unknown, name, p);
  return grouped('point', unknown);
}

/** Points of a route near its start that neither the sector file nor EuroScope's own tables have. */
function unknownPoints(p: Plane, s: Scenario, places: Places): Set<string> {
  const unknown = new Set<string>();
  let [near, waiting]: [LatLon, string[]] = [p, []];
  for (const { name } of p.route ?? []) {
    const at = placeOf(name, s, places, near);
    if (!at) waiting.push(name);
    else {
      // The same name far away stands for another point.
      if (distance(p, at) > NEARBY_METRES) break;
      for (const w of waiting) unknown.add(w);
      [near, waiting] = [at, []];
    }
  }
  return unknown;
}

function checkDepartures(s: Scenario, env: Surroundings): Found[] {
  const [without, against] = [new Map<string, Plane[]>(), new Map<string, Plane[]>()];
  const single: Found[] = [];
  const inUse = s.ils.map((i) => i.runway);
  for (const p of s.planes.filter((plane) => needsSid(plane, s, env.procedures))) {
    const sid = sidOf(p.route!, env.procedures, inUse);
    if (!sid) addTo(without, `${p.route!.slice(0, 3).map((r) => r.name).join(' ')} …`, p);
    for (const { rule, text } of sid ? sidProblems(p, sid, s, env) : []) {
      if (rule === 'direction') addTo(against, text, p);
      else single.push({ rule, text: `${p.callsign}: ${text}`, ...about(p, p.lines.$ROUTE) });
    }
  }
  return [...grouped('sid', without), ...grouped('direction', against), ...single];
}

/** Aircraft that stand at an airport with a ground network, but away from its lines and runways. */
function checkRolling(s: Scenario, { pieces, runways }: Surroundings): Found[] {
  const isHere = (p: Plane, pts: readonly LatLon[]) => pts.length > 1 && distance(pts[0], p) <= AIRPORT_METRES;
  const isOnLine = (p: Plane, pts: readonly LatLon[]) => pts.some((b, i) => i > 0 && nearestOnSegment(p, pts[i - 1], b).metres < OFF_NETWORK_METRES);
  const lines = [...pieces.map((piece) => piece.pts), ...runways.map((r) => r.ends)];
  const isBeside = (p: Plane) => pieces.some((piece) => isHere(p, piece.pts)) && !lines.some((pts) => isHere(p, pts) && isOnLine(p, pts));
  return s.planes.filter((p) => isOnGround(p, s) && isBeside(p)).map((p) => ({ rule: 'rolling', text: p.callsign, ...about(p) }));
}

function checkFrequencies(doc: LineDoc, s: Scenario, positions: readonly Position[]): Found[] {
  return s.controllers.flatMap(({ line, callsign, frequency }) => {
    const known = positions.filter((p) => p.callsign === callsign);
    if (known.length === 0 || known.some((p) => p.frequency === frequency)) return [];
    const now = known[0].frequency;
    const fix = { label: `Take ${now}`, run: (tx: Tx) => setController(tx, doc, s, line, { callsign, frequency: now }) };
    return [{ rule: 'frequency', text: `${callsign}: ${frequency}, now ${now}`, line, fix }];
  });
}

function checkNamedRoutes(doc: LineDoc, s: Scenario, procedures: readonly Procedure[]): Found[] {
  return s.routes.flatMap(({ line, name, points }) => {
    const now = procedures.filter((p) => p.name === name);
    const names = points.map((p) => p.name).join(' ');
    if (now.length === 0 || now.some((p) => p.points.join(' ') === names)) return [];
    const fix = { label: 'Update it', run: (tx: Tx) => setNamedRoute(tx, doc, s, name, now[0].points) };
    return [{ rule: 'named', text: `${name}: ${names}, now ${now[0].points.join(' ')}`, line, fix }];
  });
}
