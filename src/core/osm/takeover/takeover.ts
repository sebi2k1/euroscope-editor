import type { Tx } from '../../files/history.ts';
import type { LineDoc, LineId } from '../../files/linedoc.ts';
import type { LatLon } from '../../geo/coords.ts';
import { Lines } from '../../geo/lines.ts';
import type { Piece, Taxi } from '../../sector/ese.ts';
import { countedNames } from '../../sector/names.ts';
import type { Network } from '../../sector/network.ts';
import type { Runway } from '../../sector/sct.ts';
import type { OsmItem } from '../items.ts';
import { taxiableLines } from '../nearness.ts';
import { StandNames } from '../stand-names.ts';
import { addHolding } from './holdings.ts';
import { standNumber } from './names.ts';
import { nameNew } from './naming.ts';
import { Plan } from './plan.ts';
import { addStand, moveStand } from './stands.ts';
import { addTaxiway, connectLoose } from './taxiways.ts';
import { writePlan } from './write.ts';

/**
 * Takes over objects of OpenStreetMap into the ground network of an airport, joined to what is there and named like it.
 * First the course of everything is worked out, then `write` names it and puts it into the file.
 */
export class Takeover {
  readonly #plan: Plan;
  readonly #stands: StandNames;
  readonly #names: readonly string[];
  readonly #runways: readonly Runway[];
  readonly #before: Lines<{ pts: readonly LatLon[] }>;
  readonly #items: readonly OsmItem[];
  readonly #taxiways: Lines<OsmItem>;

  constructor(net: Network, runways: readonly Runway[], items: readonly OsmItem[], at: LatLon) {
    this.#stands = new StandNames(net, items);
    this.#plan = new Plan(net, at, (piece) => (this.#stands.has(piece) ? standNumber(piece.end, this.#stands.same.get(piece)?.item.ref) : undefined));
    this.#names = countedNames(net.taxis);
    this.#runways = runways;
    this.#before = taxiableLines(net, runways, at);
    this.#items = items.filter((item) => item.kind === 'taxiway');
    this.#taxiways = new Lines(at, this.#items);
  }

  /** Takes over taxiways, stands and holding points. Returns those that there was nothing to add of. */
  add(items: readonly OsmItem[]): OsmItem[] {
    const leftOf = (kind: OsmItem['kind'], add: (item: OsmItem) => boolean) => items.filter((item) => item.kind === kind && !add(item));
    // Stands are joined to taxiways, and holding points split them.
    return [
      ...leftOf('taxiway', (item) => addTaxiway(this.#plan, this.#before, item)),
      ...leftOf('stand', (item) => addStand(this.#plan, this.#taxiways, item)),
      ...leftOf('holding', (item) => addHolding(this.#plan, this.#runways, item)),
    ];
  }

  /** Moves a stand to where OpenStreetMap has it, with the way in. Returns false if it has to stay. */
  move(piece: Taxi, item: OsmItem): boolean {
    return moveStand(this.#plan, this.#taxiways, piece, item);
  }

  /** Writes everything. `pieces` reads those of the file as it is by then. Returns the ones that are new or changed. */
  write(tx: Tx, doc: LineDoc, pieces: () => readonly Piece[]): LineId[] {
    connectLoose(this.#plan, this.#items);
    nameNew(this.#plan, this.#stands, this.#names);
    return writePlan(this.#plan, tx, doc, pieces);
  }
}
