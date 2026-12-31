import { LineDoc } from '../../core/files/linedoc.ts';
import { parsePluginMaps, type Given } from '../../core/plugins/read-maps.ts';
import { parsePluginColors } from '../../core/plugins/settings.ts';
import { findByPath } from '../../core/screens/profile.ts';
import { baseName, contentNow, folderOf, type Found } from '../disk/found.ts';
import type { Look } from './look.ts';

/** What a folder holds. */
interface Content {
  folder: string;
  maps: LineDoc;
  given: Given;
}

/** The folders of the plugin TopSky. One of them is in use, and only that one is read. */
export class TopSkyFolders {
  #found: readonly Found[] = [];
  /** The folder that is in use or being read. */
  #folder: string | null = null;
  #content: Content | null = null;
  readonly #look: Look;
  readonly #changed: () => void;

  constructor(look: Look, changed: () => void) {
    this.#look = look;
    this.#changed = changed;
  }

  get content(): Content | null {
    return this.#content;
  }

  /** The folder whose maps are shown. */
  get inUse(): string | undefined {
    return this.#content?.folder;
  }

  /** All that have maps of this plugin. Packages come with one for each position. */
  get all(): string[] {
    return this.#found.filter((f) => /maps\.txt$/i.test(f.path)).map(folderOf).sort();
  }

  /** The folder that the profile names, or null if its profile has no such plugin. Undefined if there is a choice to make. */
  get own(): string | null | undefined {
    const { named } = this.#look;
    if (!named) return undefined;
    return named.topsky === '' ? null : findByPath(this.all, (path) => path, named.topsky);
  }

  /** Reads the one that belongs to the profile, or stays with the one that was chosen. */
  useOwn(): void {
    const { all, own } = this;
    void this.use(own !== undefined ? own : (all.find((path) => path === this.#folder) ?? all[0] ?? null));
  }

  /** Forgets all files of before. */
  replaceBy(found: readonly Found[]): void {
    this.#found = found;
    this.#folder = null;
    this.#content = null;
  }

  /** Files that are chosen by themselves take the place of their namesakes in the folder in use. */
  add(found: readonly Found[]): void {
    const folder = this.#folder ?? this.all[0] ?? '';
    const placed = found.map((f) => ({ ...f, path: `${folder}/${baseName(f.path)}` }));
    const replaced = new Set(placed.map((f) => f.path.toLowerCase()));
    this.#found = [...placed, ...this.#found.filter((f) => !replaced.has(f.path.toLowerCase()))];
    this.#folder = null;
    void this.use(folder);
  }

  /** Until the folder is read, the maps of before stay. */
  async use(folder: string | null): Promise<void> {
    if (folder === this.#folder) return;
    this.#folder = folder;
    if (folder === null) {
      this.#content = null;
      return;
    }
    const found = this.#found;
    const isCurrent = () => this.#folder === folder && this.#found === found;
    try {
      const content = await readFolder(folder, found);
      if (content && isCurrent()) this.#content = content;
    } catch (e) {
      console.warn(e);
      if (isCurrent()) this.#content = null;
    }
    this.#changed();
  }
}

async function readFolder(folder: string, found: readonly Found[]): Promise<Content | undefined> {
  const read = async (name: string): Promise<LineDoc | undefined> => {
    const file = found.find((f) => folderOf(f) === folder && baseName(f.path).toLowerCase() === `topsky${name}.txt`);
    return file && new LineDoc(file.path, await contentNow(file));
  };
  const [maps, settings, symbols] = await Promise.all(['maps', 'settings', 'symbols'].map(read));
  return maps && { folder, maps, given: { colors: settings && parsePluginColors(settings), symbols: symbols && parsePluginMaps(symbols).symbols } };
}
