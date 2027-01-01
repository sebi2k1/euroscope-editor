import { parseFleet, type Fleet } from '../../core/plugins/aircraft.ts';
import { parseStands, type Stand } from '../../core/plugins/stands.ts';
import { parsePerformance, type Table } from '../../core/scenario/performance.ts';
import { findByPath } from '../../core/screens/profile.ts';
import type { Airways, Places } from '../../core/sector/places.ts';
import { NavData } from '../../core/traffic/navdata.ts';
import { baseName, folderOf, textNow, type Found } from '../disk/found.ts';
import type { Files } from './files.ts';
import type { Look } from './look.ts';

interface SpeedTable {
  path: string;
  table: Table;
}

/** The stands of Ground Radar, and what it knows about the aircraft that want one. */
interface StandList {
  folder: string;
  stands: Stand[];
  fleet: Fleet;
}

/** EuroScope's own tables, and those of its plugins: points and airways of the world, stands, and aircraft types. They are only read for a scenario. */
export class Tables {
  nav: NavData | null = null;
  isReading = false;
  #speeds: SpeedTable[] = [];
  #stands: StandList[] = [];
  #found: readonly Found[] = [];
  readonly #files: Files;
  readonly #look: Look;
  readonly #changed: () => void;

  constructor(files: Files, look: Look, changed: () => void) {
    this.#files = files;
    this.#look = look;
    this.#changed = changed;
  }

  /** Forgets all tables of before. */
  replaceBy(found: readonly Found[]): void {
    this.#found = found;
    this.nav = null;
    this.#speeds = [];
    this.#stands = [];
  }

  /** New ones take the place of their namesakes. */
  add(found: readonly Found[]): void {
    const names = new Set(found.map(nameOf));
    this.replaceBy([...found, ...this.#found.filter((f) => !names.has(nameOf(f)))]);
  }

  async read(): Promise<void> {
    if (this.nav || this.isReading || this.#found.length === 0) return;
    this.isReading = true;
    try {
      const [isec, airway, speeds, stands] = await Promise.all([this.#newest('isec.txt'), this.#newest('airway.txt'), this.#readSpeeds(), this.#readStands()]);
      this.#speeds = speeds;
      this.#stands = stands;
      this.nav = new NavData(isec, airway);
    } catch (e) {
      console.warn(e);
      this.#found = [];
    }
    this.isReading = false;
    this.#changed();
  }

  #all(name: string): Found[] {
    return this.#found.filter((f) => nameOf(f) === name).sort((a, b) => b.file.lastModified - a.file.lastModified);
  }

  /** The newest one, but one from that folder before all others. */
  async #newest(name: string, folder?: string): Promise<string> {
    const all = this.#all(name);
    const file = all.find((f) => folderOf(f) === folder) ?? all[0];
    return file ? textNow(file) : '';
  }

  /** One that can't be read doesn't matter as long as there are others. */
  async #readAll<T>(name: string, read: (file: Found) => Promise<T>): Promise<T[]> {
    const results = await Promise.allSettled(this.#all(name).map(read));
    return results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  }

  async #readSpeeds(): Promise<SpeedTable[]> {
    const tables = await this.#readAll('aircraftperformance.txt', async (f) => ({ path: f.path, table: parsePerformance(await textNow(f)) }));
    return tables.filter(({ table }) => table.size > 0);
  }

  #readStands(): Promise<StandList[]> {
    return this.#readAll('grpluginstands.txt', async (f) => {
      const folder = folderOf(f);
      const [stands, types, operators] = await Promise.all([textNow(f), this.#newest('icao_aircraft.json', folder), this.#newest('grpluginoperatorinfo.txt', folder)]);
      return { folder, stands: parseStands(stands), fleet: parseFleet(types, operators) };
    });
  }

  /** The table of speeds that the profile names, or else the newest one. */
  get speeds(): SpeedTable | undefined {
    return findByPath(this.#speeds, (s) => s.path, this.#look.named?.performance ?? '') ?? this.#speeds[0];
  }

  /** The stands of the plugin that the profile names, or else the newest ones. */
  get stands(): StandList | undefined {
    return findByPath(this.#stands, (s) => s.folder, this.#look.named?.groundRadar ?? '') ?? this.#stands[0];
  }

  /** Where a point of a route is. */
  readonly place: Places = (name, near) => this.#files.sct?.model.place(name, near) ?? this.nav?.place(name, near);

  readonly airways: Airways = (airway, point) => {
    const links = this.nav?.airways(airway, point) ?? [];
    return links.length > 0 ? links : (this.#files.sct?.model.airways(airway, point) ?? []);
  };
}

const nameOf = (file: Found): string => baseName(file.path).toLowerCase();
