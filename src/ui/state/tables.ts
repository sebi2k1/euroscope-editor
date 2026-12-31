import { parsePerformance, type Table } from '../../core/scenario/performance.ts';
import { findByPath } from '../../core/screens/profile.ts';
import type { Airways, Places } from '../../core/sector/places.ts';
import { NavData } from '../../core/traffic/navdata.ts';
import { baseName, textNow, type Found } from '../disk/found.ts';
import type { Files } from './files.ts';
import type { Look } from './look.ts';

interface SpeedTable {
  path: string;
  table: Table;
}

/** EuroScope's own tables: points and airways of the world, and how fast aircraft types fly. They are only read for a scenario. */
export class Tables {
  nav: NavData | null = null;
  isReading = false;
  #speeds: SpeedTable[] = [];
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
      const [isec, airway, speeds] = await Promise.all([this.#newest('isec.txt'), this.#newest('airway.txt'), this.#readSpeeds()]);
      this.#speeds = speeds;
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

  async #newest(name: string): Promise<string> {
    const [file] = this.#all(name);
    return file ? textNow(file) : '';
  }

  /** One that can't be read doesn't matter as long as there are others. */
  async #readSpeeds(): Promise<SpeedTable[]> {
    const read = await Promise.allSettled(this.#all('aircraftperformance.txt').map(async (f) => ({ path: f.path, table: parsePerformance(await textNow(f)) })));
    return read.flatMap((r) => (r.status === 'fulfilled' && r.value.table.size > 0 ? [r.value] : []));
  }

  /** The table of speeds that the profile names, or else the newest one. */
  get speeds(): SpeedTable | undefined {
    return findByPath(this.#speeds, (s) => s.path, this.#look.named?.performance ?? '') ?? this.#speeds[0];
  }

  /** Where a point of a route is. */
  readonly place: Places = (name, near) => this.#files.sct?.model.place(name, near) ?? this.nav?.place(name, near);

  readonly airways: Airways = (airway, point) => {
    const links = this.nav?.airways(airway, point) ?? [];
    return links.length > 0 ? links : (this.#files.sct?.model.airways(airway, point) ?? []);
  };
}

const nameOf = (file: Found): string => baseName(file.path).toLowerCase();
