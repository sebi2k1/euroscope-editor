import type { LineId } from '../../core/files/linedoc.ts';
import { byId } from '../../core/lists.ts';
import { parseScenario } from '../../core/scenario/read.ts';
import { airportsIn, isOnGround, type Plane, type Scenario } from '../../core/scenario/scenario.ts';
import type { Airport } from '../../core/sector/airports.ts';
import type { Procedure } from '../../core/sector/procedures.ts';
import type { Airports } from './airports.ts';
import { Cache, onceForEachRevision, revisionOf } from './cache.ts';
import type { Files, OpenFile } from './files.ts';

/** The runways of a scenario are this near to its airport. */
const NEAR_METRES = 10_000;

/** The scenario whose traffic is edited, and what the sector file has for it. */
export class Scenarios {
  /** Without one, the ground is edited. */
  current: OpenFile | null = null;
  readonly #files: Files;
  readonly #airports: Airports;
  readonly #cache = new Cache();

  constructor(files: Files, airports: Airports) {
    this.#files = files;
    this.#airports = airports;
  }

  readonly contentOf: (file: OpenFile) => Scenario = onceForEachRevision(parseScenario);

  /** What the current one holds. */
  get traffic(): Scenario | null {
    return this.current && this.contentOf(this.current);
  }

  plane(id: LineId): Plane | undefined {
    return byId(this.traffic?.planes ?? []).get(id);
  }

  /** The airport it is about: the one that most flight plans name, or the one that its runways belong to. */
  get home(): string | undefined {
    const { traffic } = this;
    if (!traffic) return undefined;
    const [code] = this.#cache.get('codes', [traffic], () => airportsIn(traffic));
    if (code) return code;
    const place = traffic.ils[0] ?? traffic.planes[0];
    return place ? this.#airports.nearest(place, NEAR_METRES)?.code : (this.#airports.code ?? undefined);
  }

  get homeAirport(): Airport | undefined {
    return this.#airports.find(this.home);
  }

  /** The airport whose ground layout has to be opened before the scenario can be edited, or null if it is there. */
  get missingLayout(): string | null {
    const { traffic, homeAirport } = this;
    if (!traffic) return null;
    // Traffic that is only in the air needs no taxiways.
    const needsTaxiways = traffic.planes.some((p) => isOnGround(p, traffic));
    if (homeAirport && (homeAirport.pieces.length > 0 || !needsTaxiways)) return null;
    return this.home ?? 'its airport';
  }

  /** SIDs and STARs of its airport. */
  get procedures(): { sids: Procedure[]; stars: Procedure[] } {
    const { home } = this;
    const { ese } = this.#files;
    return this.#cache.get('procedures', [revisionOf(ese, 'SIDSSTARS'), home], () => {
      const own = ese?.model.procedures.filter((p) => p.airport === home) ?? [];
      return { sids: own.filter((p) => p.kind === 'SID'), stars: own.filter((p) => p.kind === 'STAR') };
    });
  }
}
