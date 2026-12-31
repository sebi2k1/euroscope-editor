import { angleBetween, bearing, distance, towards, turnBetween, type LatLon } from '../geo/coords.ts';
import { FOOT, KNOT, MILE } from '../geo/units.ts';
import type { Performance, Phase } from '../scenario/performance.ts';
import type { Direction } from '../sector/runways.ts';
import { landingSpeed, rateAt, speedAt, trueSpeed } from './airspeed.ts';
import { towardsFinal, type Final } from './final.ts';
import { STEP, type Sample, type Track } from './track.ts';

/**
 * Flies one aircraft from where it starts to its landing or to its last point, as long as nobody gives it an
 * instruction. The speeds are those that EuroScope's simulator has. How it turns, descends and slows down isn't
 * documented, so that is as aircraft usually do it. There is no wind.
 */

export interface Flight {
  /** Seconds from the beginning. A departure begins to roll then. */
  start: number;
  at: LatLon;
  altitude: number;
  /** The points ahead, some with an altitude in feet to be there. */
  way: readonly { at: LatLon; altitude?: number }[];
  /** Feet that it goes to at once, before it looks at those of the points. */
  request?: number;
  /** Feet that it goes to after the last point with an altitude. */
  level?: number;
  lands?: Direction;
  leaves?: Direction;
  rows: Performance;
}

const RADIANS = Math.PI / 180;

/** Turns with three degrees a second, but with no more than 25° of bank. Sharper ones than this lead back. */
const TURN = 3;
const SHARP = 120;
const BANK = 9.81 * Math.tan(25 * RADIANS);
/** Knots a second, on the runway and in the air. */
const ROLL = 4;
const FASTER = 1.5;
const SLOWER = 1;
/** An arrival has its landing speed four miles out. That is what people see in EuroScope. */
const SLOW_METRES = 4 * MILE;
/** The glide path in feet a metre, and where it crosses the threshold. */
const GLIDE = Math.tan(3 * RADIANS) / FOOT;
const OVER_THRESHOLD = 50;
/** Pilots differ in their speed only from this many feet above the airport on. */
const VARIES_ABOVE = 2000;
/** Departures don't turn before the end of the runway, nor below this many feet above the airport. */
const FIRST_TURN = 500;
/** How long an aircraft is there after its landing, in seconds. */
export const ROLL_OUT = 50;

const isSet = <T>(value: T | undefined): value is T => value !== undefined;
const clamp = (value: number, least: number, most: number): number => Math.max(least, Math.min(most, value));

/**
 * `elevation` is that of the airport. `faster` are the knots by which this pilot is faster than others. One that
 * has nowhere to go flies straight on.
 */
export function fly(flight: Flight, elevation: number, until: number, faster = 0): Track {
  const aircraft = new Aircraft(flight, elevation, faster);
  const samples: Sample[] = [];
  for (let second = flight.start; second < until + STEP; second += STEP) {
    samples.push(aircraft.sample());
    if (aircraft.isGone(second)) break;
    const course = aircraft.navigate(second);
    if (!course) break;
    aircraft.turn(course.heading);
    aircraft.climb(course.toGo);
    aircraft.accelerate(course.toGo);
    aircraft.move();
  }
  return { start: flight.start, samples, ...aircraft.end };
}

/** Where to: the direction, and the metres to the end that way. */
interface Course {
  heading: number;
  toGo: number;
}

class Aircraft {
  /** When and after how many metres it reached its end. */
  readonly end: { arrival?: number; total: number } = { total: 0 };

  readonly #flight: Flight;
  readonly #elevation: number;
  readonly #faster: number;
  /** The direction of its runway. */
  readonly #course: number;
  /** Knots over the threshold, and those at which it takes off. */
  readonly #landing: number;
  readonly #lifting: number;
  /** The direction after each point, and the metres from there to the end. */
  readonly #after: (number | undefined)[];
  readonly #rest: number[];

  #at: LatLon;
  #altitude: number;
  #heading: number;
  #speed: number;
  #flown = 0;
  #phase: Phase;
  #next = 0;
  #request: number | undefined;
  /** On the runway before its take-off, or straight ahead after it. */
  #isStraight: boolean;
  #isClimbing: boolean;
  #isDown = false;

  constructor(flight: Flight, elevation: number, faster: number) {
    const { way, rows, lands, leaves } = flight;
    this.#flight = flight;
    this.#elevation = elevation;
    this.#faster = faster;
    const runway = lands ?? leaves;
    this.#course = runway ? bearing(runway.from, runway.to) : 0;
    this.#landing = trueSpeed(landingSpeed(rows), elevation);
    // Small types climb slower than that.
    this.#lifting = Math.min(this.#landing, speedAt(rows, 'climb', elevation));
    this.#after = way.map(({ at }, i) => (i + 1 < way.length ? bearing(at, way[i + 1].at) : this.#finalFrom(at)?.heading));
    this.#rest = restOf(lands ? [...way.map((p) => p.at), lands.from] : way.map((p) => p.at));

    this.#at = flight.at;
    this.#altitude = flight.altitude;
    this.#heading = this.#firstHeading();
    this.#phase = leaves ? 'climb' : lands ? 'descent' : 'cruise';
    this.#speed = leaves ? 0 : speedAt(rows, this.#phase, this.#altitude, faster);
    this.#request = flight.request;
    this.#isStraight = this.#isClimbing = leaves !== undefined;
  }

  #firstHeading(): number {
    const { way, leaves, at } = this.#flight;
    if (leaves) return this.#course;
    return way.length > 0 ? bearing(at, way[0].at) : (this.#finalFrom(at)?.heading ?? 0);
  }

  #finalFrom(at: LatLon): Final | undefined {
    const { lands } = this.#flight;
    return lands && towardsFinal(at, lands.from, this.#course);
  }

  sample(): Sample {
    return { lat: this.#at.lat, lon: this.#at.lon, altitude: this.#altitude, heading: this.#heading, speed: this.#speed, flown: this.#flown };
  }

  get #isRolling(): boolean {
    return this.#isStraight && this.#speed < this.#lifting;
  }

  /** Metres that it flies until the next sample. */
  get #metres(): number {
    return this.#speed * KNOT * STEP;
  }

  isGone(second: number): boolean {
    return this.#flight.lands !== undefined && second > (this.end.arrival ?? Infinity) + ROLL_OUT;
  }

  /** Where it goes now, or nothing if it is at its last point. */
  navigate(second: number): Course | undefined {
    const { way, lands, leaves } = this.#flight;
    if (this.#isDown) return { heading: this.#course, toGo: 0 };
    if (leaves && this.#isStraight) this.#isStraight = this.#isBeforeFirstTurn(leaves);
    if (leaves && this.#isStraight) return { heading: this.#course, toGo: 0 };
    const course = this.#toNextPoint();
    if (this.#next < way.length) return course;
    if (lands) return this.#toRunway(lands, second);
    if (way.length === 0) return course;
    this.end.arrival = second;
    this.end.total = this.#flown;
    return undefined;
  }

  #isBeforeFirstTurn({ from, to }: Direction): boolean {
    return (this.#isClimbing && this.#altitude < this.#elevation + FIRST_TURN) || distance(this.#at, from) < distance(from, to);
  }

  /** Passes all points that it has reached. */
  #toNextPoint(): Course {
    const { way } = this.#flight;
    let course: Course = { heading: this.#heading, toGo: 0 };
    for (; this.#next < way.length; this.#next++) {
      const to = way[this.#next].at;
      const away = distance(this.#at, to);
      course = { heading: bearing(this.#at, to), toGo: away + this.#rest[this.#next] };
      if (away > this.#turnsBefore(course.heading, away)) break;
    }
    return course;
  }

  /** The metres before the next point at which it turns to the one after. */
  #turnsBefore(heading: number, away: number): number {
    const radius = (this.#speed * KNOT) / (turnRate(this.#speed) * RADIANS);
    const beside = angleBetween(this.#heading, heading);
    const isInsideOfTurn = beside > 90 && away < 2 * radius * Math.sin(beside * RADIANS);
    if (isInsideOfTurn) return Infinity;
    const angle = angleBetween(heading, this.#after[this.#next] ?? heading);
    const early = radius * Math.tan((angle / 2) * RADIANS);
    const nextLeg = this.#rest[this.#next] - (this.#rest[this.#next + 1] ?? 0);
    // If the next leg is too short or leads back, it turns over the point.
    const lead = angle < SHARP && early < nextLeg ? early : 0;
    return Math.max(lead, 0.6 * this.#metres);
  }

  #toRunway({ from }: Direction, second: number): Course {
    const { heading, along, beside } = towardsFinal(this.#at, from, this.#course);
    if (along <= this.#metres && beside < 600 && angleBetween(this.#heading, this.#course) < 60) {
      const left = Math.max(0, along);
      this.end.arrival = second + left / (this.#speed * KNOT);
      this.end.total = this.#flown + left;
    }
    return { heading, toGo: distance(this.#at, from) };
  }

  turn(heading: number): void {
    const most = turnRate(this.#speed) * STEP;
    this.#heading = (this.#heading + clamp(turnBetween(this.#heading, heading), -most, most) + 360) % 360;
  }

  climb(toGo: number): void {
    if (this.#isDown || this.#isRolling) this.#altitude = this.#elevation;
    else {
      const by = this.#feetBy(toGo);
      this.#altitude = Math.max(this.#elevation, this.#altitude + by);
      this.#isClimbing = by > 1;
      if (!this.#flight.lands) this.#phase = this.#phaseAfter(by);
    }
  }

  #phaseAfter(feet: number): Phase {
    if (feet > 1) return 'climb';
    return feet < -1 || this.#phase === 'descent' ? 'descent' : 'cruise';
  }

  /** What it goes up or down until the next sample: as the next point asks for, and at the end as the glide path does. */
  #feetBy(toGo: number): number {
    const { way, level, lands } = this.#flight;
    const altitude = this.#altitude;
    if (this.#request !== undefined && Math.abs(this.#request - altitude) < 1) this.#request = undefined;
    const target = this.#request === undefined ? way.findIndex((p, i) => i >= this.#next && isSet(p.altitude)) : -1;
    const goal = this.#request ?? way[target]?.altitude ?? level ?? altitude;
    const most = this.#mostFeet(goal > altitude ? 'up' : 'down');
    // It goes down evenly to where it has to be there, but up as fast as it can.
    const steps = target < 0 || goal > altitude ? 1 : Math.max(1, (toGo - this.#rest[target]) / this.#metres);
    const by = clamp((goal - altitude) / steps, -most, most);
    const glide = this.#elevation + OVER_THRESHOLD + Math.max(0, toGo - this.#metres) * GLIDE;
    return lands && altitude + by > glide ? Math.max(glide - altitude, -this.#mostFeet('down')) : by;
  }

  #mostFeet(way: 'up' | 'down'): number {
    return (rateAt(this.#flight.rows, way, this.#altitude) * STEP) / 60;
  }

  accelerate(toGo: number): void {
    // It may brake harder than it plans to.
    const slower = (this.#isDown ? ROLL : 2 * SLOWER) * STEP;
    const faster = (this.#isRolling ? ROLL : FASTER) * STEP;
    this.#speed = Math.max(this.#speed - slower, Math.min(this.#speed + faster, this.#wantedSpeed(toGo)));
  }

  #wantedSpeed(toGo: number): number {
    if (this.#isDown) return 0;
    const varies = this.#altitude > this.#elevation + VARIES_ABOVE;
    const usual = speedAt(this.#flight.rows, this.#phase, this.#altitude, varies ? this.#faster : 0);
    if (!this.#flight.lands) return usual;
    return Math.min(usual, Math.sqrt(this.#landing ** 2 + (2 * SLOWER * Math.max(0, toGo - SLOW_METRES)) / KNOT));
  }

  move(): void {
    this.#at = towards(this.#at, this.#heading, this.#metres);
    this.#flown += this.#metres;
    this.#isDown = this.end.arrival !== undefined;
  }
}

/** Degrees a second. */
const turnRate = (knots: number): number => Math.min(TURN, BANK / Math.max(knots * KNOT, 1) / RADIANS);

/** The metres from each place to the last one. */
function restOf(places: readonly LatLon[]): number[] {
  const rest = places.map(() => 0);
  for (let i = places.length - 2; i >= 0; i--) rest[i] = rest[i + 1] + distance(places[i], places[i + 1]);
  return rest;
}
