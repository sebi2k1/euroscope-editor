import { isOsm } from '../../core/osm/read.ts';
import { isScenario } from '../../core/scenario/read.ts';

/** What a file is for. An unread one couldn't be read, so nobody knows what it is. */
export type FileKind = 'ese' | 'sct' | 'asr' | 'grp' | 'topsky' | 'symbology' | 'prf' | 'scenario' | 'tables' | 'osm' | 'patch' | 'unread';

/** A file that the person chose. */
export interface Found {
  /** Path inside the opened folder, or just the file name. */
  path: string;
  kind: FileKind;
  file: File;
  /** Present when the browser lets us write to the file. */
  handle?: FileSystemFileHandle;
  /** The browser keeps pages from changing this file. Chrome does so for everything in AppData. */
  locked?: boolean;
  /** Chosen by itself. Its path may be that of a file in another folder. */
  single?: boolean;
}

export const LOCKED = 'The browser protects this folder, so changes are downloaded. To save in place, open a copy in another folder.';

export const cantRead = (found: readonly { path: string }[]): string =>
  `Can’t be read: ${found.slice(0, 3).map((f) => f.path).join(', ')}${found.length > 3 ? ' …' : ''}`;

export const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

export const withoutEnding = (name: string): string => name.replace(/\.[^./]+$/, '');

export const folderOf = ({ path }: { path: string }): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));

const KINDS: readonly [pattern: RegExp, kind: FileKind][] = [
  [/\.ese$/i, 'ese'],
  [/\.sct2?$/i, 'sct'],
  [/\.asr$/i, 'asr'],
  [/\.prf$/i, 'prf'],
  [/grpluginmaps.*\.txt$/i, 'grp'],
  [/^topsky(maps|settings|symbols)\.txt$/i, 'topsky'],
  [/symbology.*\.txt$/i, 'symbology'],
  [/^(isec|airway|aircraftperformance|grpluginstands|grpluginoperatorinfo)\.txt$/i, 'tables'],
  [/^icao_aircraft\.json$/i, 'tables'],
  [/\.(patch|diff)$/i, 'patch'],
  [/\.(osm|geojson)$/i, 'osm'],
];

/** What a file is by its name. Of other texts, only the content tells. */
export function kindByName(path: string, single = false): FileKind | 'text' | null {
  const name = baseName(path);
  const known = KINDS.find(([pattern]) => pattern.test(name));
  if (known) return known[1];
  // A download from OpenStreetMap can have any name, often "interpreter". In a folder, such files are something else.
  return single || /\.txt$/i.test(name) ? 'text' : null;
}

/** Reads the first lines, because scenarios begin with who controls the traffic, or with a comment. */
async function kindByContent(file: File): Promise<FileKind | null> {
  const text = await file.slice(0, 16_384).text().catch(() => null);
  if (text === null) return 'unread';
  return isScenario(text) ? 'scenario' : isOsm(text) ? 'osm' : null;
}

/** Null for a file that this app has no use for. */
export async function toFound(path: string, file: File, more: Partial<Found> = {}): Promise<Found | null> {
  const named = kindByName(path, more.single);
  const kind = named === 'text' ? await kindByContent(file) : named;
  return kind && { path, kind, file, ...more };
}

/** A file can change after its folder was opened. */
const asItIsNow = async ({ handle, file }: Found): Promise<File> => (handle ? handle.getFile() : file);

export const contentNow = async (found: Found): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await (await asItIsNow(found)).arrayBuffer());

export const textNow = async (found: Found): Promise<string> => (await asItIsNow(found)).text();
