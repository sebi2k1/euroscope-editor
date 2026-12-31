import type { LineDoc, LineId } from '../files/linedoc.ts';
import { towards, type LatLon } from '../geo/coords.ts';
import { parsePosition } from '../geo/notation.ts';
import { headingOf } from './heading-code.ts';
import { parsePerformance } from './performance.ts';
import { PLAN_FIELDS, PLANE_LINES, routePoints, type Ils, type Plan, type Plane, type PlaneLine, type Scenario } from './scenario.ts';

const FIRST_WORDS = /^(?:PSEUDOPILOT:[^:\s]|INITIALPSEUDOPILOT:[^:\s]|AIRPORT_ALT:-?\d|@[NSY]:[^:\s]+:\d*:\d*:|ILS\d\d[LCR]?:-?[NS\d])/m;

/** Whether a text file is a scenario, by what stands at its beginning. */
export const isScenario = (beginning: string): boolean => FIRST_WORDS.test(beginning.replaceAll('\r', ''));

/** A comment is a whole line that starts with `;`. */
export const isNote = (text: string): boolean => text.trim() === '' || text.startsWith(';');

export function parseScenario(doc: LineDoc): Scenario {
  const reader = new ScenarioReader();
  for (const line of doc.order()) reader.read(line, doc.text(line));
  return reader.result();
}

const FIRST_WORD = /^(@|\$FP|\$ROUTE(?=:)|ILS(?=[^:]*:)|[A-Z_]+(?=:))/;
const UNREADABLE = 'This line can’t be read.';

type Fields = readonly string[];
type Why = string | undefined;

/**
 * Reads one line after the other. A scenario has no sections: an aircraft begins with its `@` line, and the lines after
 * it belong to it until the next one. The methods that read a line return why they couldn't.
 */
class ScenarioReader {
  readonly #found: Scenario = { planes: [], altitude: null, ils: [], holdings: [], routes: [], controllers: [], metar: null, performance: new Map(), bad: [] };
  readonly #speeds: string[] = [];
  #owner = 'ALL';
  #plane: Plane | undefined;

  read(line: LineId, text: string): void {
    if (isNote(text)) return;
    const why = this.#readLine(line, text);
    if (why !== undefined) this.#found.bad.push({ line, why });
  }

  result(): Scenario {
    return { ...this.#found, performance: parsePerformance(this.#speeds.join('\n')) };
  }

  #readLine(line: LineId, text: string): Why {
    const word = FIRST_WORD.exec(text)?.[1];
    const f = text.split(':').map((v) => v.trim());
    switch (word) {
      case '@':
        return this.#aircraft(line, f);
      case 'PSEUDOPILOT':
        return this.#pseudoPilot(f);
      case 'AIRPORT_ALT':
        return this.#elevation(line, f);
      case 'ILS':
        return this.#runway(line, f);
      case 'HOLDING':
        return this.#holding(line, f);
      case 'ROUTE':
        return this.#route(line, f);
      case 'CONTROLLER':
        return this.#controller(line, f);
      case 'METAR':
        return this.#metar(line, text);
      case 'PERFAC':
      case 'PERFLINE':
        this.#speeds.push(text);
        return undefined;
    }
    return isPlaneLine(word) ? this.#lineOfAircraft(word, line, f) : 'EuroScope doesn’t define this kind of line for scenarios.';
  }

  #aircraft(id: LineId, f: Fields): Why {
    const [at, altitude] = [placeIn(f, 4), numberIn(f[6])];
    // Without this, the lines that follow would be taken for the aircraft before.
    this.#plane = undefined;
    if (!f[1] || !at || altitude === null) return 'This aircraft can’t be read.';
    this.#plane = {
      id,
      callsign: f[1],
      squawk: f[2],
      ...at,
      altitude,
      heading: headingOf(numberIn(f[8]) ?? 0),
      lines: { '@': id },
      plan: null,
      route: null,
      start: 0,
      delay: null,
      request: null,
      pilot: '',
      taxi: '',
      variation: null,
      owner: this.#owner,
    };
    this.#found.planes.push(this.#plane);
    return undefined;
  }

  #lineOfAircraft(kind: LaterLine, id: LineId, f: Fields): Why {
    const plane = this.#plane;
    if (!plane) return 'This line comes before any aircraft.';
    if (kind in plane.lines && kind !== 'INSTRUCTION') return `${plane.callsign} already has a line like this.`;
    if (!VALUES_OF[kind](plane, f)) return UNREADABLE;
    plane.lines[kind] ??= id;
    return undefined;
  }

  #pseudoPilot([, owner]: Fields): Why {
    if (!owner) return 'This line names nobody.';
    this.#owner = owner;
    return undefined;
  }

  #elevation(line: LineId, f: Fields): Why {
    const feet = numberIn(f[1]);
    if (feet === null) return UNREADABLE;
    this.#found.altitude ??= { line, feet };
    return undefined;
  }

  #runway(line: LineId, f: Fields): Why {
    const runway = f[0].slice('ILS'.length).toUpperCase();
    if (runway === '') return 'This runway has no name.';
    const at = placeIn(f, 1);
    const far = at && farEnd(at, f);
    if (!at || far === undefined) return 'This runway can’t be read.';
    this.#found.ils.push({ line, runway, ...at, far });
    return undefined;
  }

  #holding(line: LineId, [, point, course, turn]: Fields): Why {
    if (!point || numberIn(course) === null || !/^-?1$/.test(turn ?? '')) return 'This holding can’t be read.';
    this.#found.holdings.push({ line, point, course, turn });
    return undefined;
  }

  #route(line: LineId, [, name, points]: Fields): Why {
    if (!name || !points) return 'This route can’t be read.';
    this.#found.routes.push({ line, name, points: routePoints(points) });
    return undefined;
  }

  #controller(line: LineId, [, callsign, frequency = '']: Fields): Why {
    if (!callsign) return 'This line names nobody.';
    this.#found.controllers.push({ line, callsign, frequency, owner: this.#owner });
    return undefined;
  }

  #metar(line: LineId, text: string): Why {
    this.#found.metar ??= { line, text: text.slice(text.indexOf(':') + 1).trim() };
    return undefined;
  }
}

const numberIn = (text: string | undefined): number | null => (text !== undefined && /^\s*-?\d+(\.\d+)?\s*$/.test(text) ? Number(text) : null);

/** The position that two fields hold. */
const placeIn = (f: Fields, first: number): LatLon | null => parsePosition(f.slice(first, first + 2).join(':'));

/** An `ILS` line gives the other end of the runway or its course. Undefined means that it can't be read. */
function farEnd(from: LatLon, f: Fields): Ils['far'] | undefined {
  if (f[4]) return placeIn(f, 3) ?? undefined;
  const course = numberIn(f[3]);
  return course === null ? null : towards(from, course, 3000);
}

type LaterLine = Exclude<PlaneLine, '@'>;

const isPlaneLine = (word: string | undefined): word is LaterLine => word !== '@' && PLANE_LINES.some((known) => known === word);

/** Take over the values of a line, or return false if it can't be read. */
const VALUES_OF: Record<LaterLine, (plane: Plane, f: Fields) => boolean> = {
  $FP(plane, f) {
    if (f.length < 10) return false;
    plane.plan = Object.fromEntries(Object.entries(PLAN_FIELDS).map(([key, at]) => [key, f[at] ?? ''])) as unknown as Plan;
    return true;
  },
  SIMDATA(plane, f) {
    plane.taxi = f[4] ?? '';
    return f.length > 4;
  },
  $ROUTE(plane, f) {
    // The long form also names the aircraft, and holds what otherwise has lines of its own.
    const isLong = f.length > 2;
    const points = routePoints(f[isLong ? 2 : 1]);
    const isFlightPlan = points.length === 0 || /^FPA?$/i.test(points[0].name);
    if (!isFlightPlan) plane.route = points;
    plane.start = numberIn(f[3]) ?? plane.start;
    if (numberIn(f[4]) !== null && numberIn(f[5]) !== null) plane.delay = [f[4], f[5]];
    if (numberIn(f[7]) !== null) plane.request = { point: f[6], altitude: f[7] };
    return true;
  },
  START(plane, [, minute]) {
    plane.start = numberIn(minute) ?? 0;
    return numberIn(minute) !== null;
  },
  DELAY(plane, [, least, most]) {
    if (numberIn(least) === null || numberIn(most) === null) return false;
    plane.delay = [least, most];
    return true;
  },
  REQALT(plane, [, point, altitude]) {
    if (numberIn(altitude) === null) return false;
    plane.request = { point, altitude };
    return true;
  },
  INITIALPSEUDOPILOT(plane, [, pilot]) {
    plane.pilot = pilot;
    return pilot !== '';
  },
  IASVARIATION(plane, [, knots]) {
    plane.variation = numberIn(knots);
    return true;
  },
  INSTRUCTION: () => true,
};
