import type { LatLon } from '../../core/geo/coords.ts';
import { GROUND_RADAR_DISPLAY, parseAsr, type AsrScreen, type ScreenArea } from '../../core/screens/asr.ts';
import type { Airports } from './airports.ts';
import { onceForEachRevision } from './cache.ts';
import type { Files, OpenFile } from './files.ts';

/** A screen that is taller than this many degrees isn't about a single airport. */
const CLOSE_UP_DEGREES = 0.2;

/** The screens of the package, and the one that is on the map. */
export class Screens {
  current: OpenFile | null = null;
  readonly #files: Files;
  readonly #airports: Airports;

  constructor(files: Files, airports: Airports) {
    this.#files = files;
    this.#airports = airports;
  }

  readonly contentOf: (file: OpenFile) => AsrScreen = onceForEachRevision(parseAsr);

  /** What the current one says. */
  get content(): AsrScreen | null {
    return this.current && this.contentOf(this.current);
  }

  isGroundRadar(file: OpenFile): boolean {
    return this.contentOf(file).displayType.toLowerCase() === GROUND_RADAR_DISPLAY.toLowerCase();
  }

  /** Those that show the airport up close, and all others. */
  get groups(): { near: OpenFile[]; rest: OpenFile[] } {
    const at = this.#airports.here;
    const near = this.#files.screens.filter((s) => at && isCloseUp(this.contentOf(s).area, at));
    return { near, rest: this.#files.screens.filter((s) => !near.includes(s)) };
  }

  /** The Ground Radar screens of an airport. */
  groundScreensOf(code: string): OpenFile[] {
    return this.#files.screens.filter((s) => this.isGroundRadar(s) && this.contentOf(s).groundRadar.get('GroundMode') === code);
  }
}

function isCloseUp(area: ScreenArea | null, at: LatLon): boolean {
  if (!area) return false;
  const tall = Math.abs(area.lat2 - area.lat1);
  return tall < CLOSE_UP_DEGREES && at.lat > area.lat1 - tall && at.lat < area.lat2 + tall && at.lon > area.lon1 - 2 * tall && at.lon < area.lon2 + 2 * tall;
}
