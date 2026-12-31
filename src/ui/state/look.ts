import { findByPath, parseProfile, type Profile } from '../../core/screens/profile.ts';
import { parseSymbology } from '../../core/screens/symbology.ts';
import { colorToHex } from '../../core/sector/colors.ts';
import { Cache, onceForEachRevision } from './cache.ts';
import type { Files, OpenFile } from './files.ts';

const BACKGROUND = '#0b0c0e';

const profileIn = onceForEachRevision(parseProfile);
const colorsIn = onceForEachRevision(parseSymbology);

/** The profile in use, the default colours and the background. */
export class Look {
  profile: OpenFile | null = null;
  symbology: OpenFile | null = null;
  background = BACKGROUND;
  readonly #files: Files;
  readonly #cache = new Cache();

  constructor(files: Files) {
    this.#files = files;
  }

  /** The files that the profile names. */
  get named(): Profile | null {
    return this.profile && profileIn(this.profile);
  }

  /** The tower's profile at night fits this app best. */
  get likeliestProfile(): OpenFile | null {
    const rank = ({ name }: OpenFile) => (/twr|tower|gnd|ground/i.test(name) ? 2 : 0) + (/night|dark/i.test(name) ? 1 : 0);
    return this.#files.profiles.toSorted((a, b) => rank(b) - rank(a))[0] ?? null;
  }

  /** The symbology of the profile. Undefined if it names none that is open, so that there is a choice to make. */
  get ownSymbology(): OpenFile | undefined {
    return this.named ? findByPath(this.#files.symbologies, (f) => f.path, this.named.symbology) : undefined;
  }

  /** A package often has one per position. Only a single one is certain to be the right one. */
  useOwnSymbology(): void {
    const { symbologies } = this.#files;
    this.useSymbology(this.ownSymbology ?? (symbologies.length === 1 ? symbologies[0] : null));
  }

  /** Takes the default colours and the background from there, or goes back to those of this app. */
  useSymbology(file: OpenFile | null): void {
    this.symbology = file;
    const background = this.defaultColor('sector:inactive sector background');
    this.background = background === undefined ? BACKGROUND : colorToHex(background);
  }

  defaultColor(item: string): number | undefined {
    return this.symbology ? colorsIn(this.symbology).get(item) : undefined;
  }

  /** Screens that the profile puts on F1 and a digit. */
  get fastScreens(): ReadonlyMap<number, OpenFile> {
    const { screens } = this.#files;
    return this.#cache.get('fast screens', [this.named, screens], () => {
      const found = [...(this.named?.fastKeys ?? [])].map(([digit, path]) => [digit, findByPath(screens, (s) => s.path, path)] as const);
      return new Map(found.filter((f): f is [number, OpenFile] => f[1] !== undefined));
    });
  }
}
