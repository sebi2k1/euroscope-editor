import { canSaveInPlace } from './browser.ts';
import { baseName, kindByName, toFound, type Found } from './found.ts';

/** How many folders deep a package is searched. */
const DEPTH = 8;

type Pending = Promise<Found | null>;

/** The folders that were opened, the last one first. */
const opened: FileSystemDirectoryHandle[] = [];

/** The path of a file inside an opened folder, as files get it that are opened with one. */
export async function pathIn(handle: FileSystemFileHandle): Promise<string | undefined> {
  for (const folder of opened) {
    const path = await folder.resolve(handle).catch(() => null);
    if (path) return path.join('/');
  }
  return undefined;
}

export const fromHandle = async (handle: FileSystemFileHandle): Promise<Found | null> => readHandle(handle, (await pathIn(handle)) ?? handle.name, true);

/** A file that can't be read doesn't keep the others from opening. */
async function readHandle(handle: FileSystemFileHandle, path: string, single?: boolean): Promise<Found | null> {
  if (kindByName(path, single) === null) return null;
  const file = await handle.getFile().catch(() => null);
  return file ? toFound(path, file, { handle, single }) : { path, kind: 'unread', file: new File([], baseName(path)), handle, single };
}

export async function readFolder(folder: FileSystemDirectoryHandle): Promise<Found[]> {
  opened.unshift(folder);
  const pending: Pending[] = [];
  await walk(folder, '', DEPTH, pending);
  return withoutPatches(await Promise.all(pending));
}

async function walk(folder: FileSystemDirectoryHandle, prefix: string, depth: number, pending: Pending[]): Promise<void> {
  const entries = (folder as unknown as { values(): AsyncIterable<FileSystemHandle> }).values();
  const deeper: Promise<void>[] = [];
  for await (const entry of entries) {
    const path = `${prefix}${entry.name}`;
    if (entry.kind === 'file') pending.push(readHandle(entry as FileSystemFileHandle, path));
    else if (isSearched(entry.name, depth)) deeper.push(walk(entry as FileSystemDirectoryHandle, `${path}/`, depth - 1, pending));
  }
  await Promise.all(deeper);
}

/** Reads a dropped folder without handles, for browsers that don't have them and for folders that Chrome protects. */
export async function readEntry(folder: FileSystemDirectoryEntry): Promise<Found[]> {
  const pending: Pending[] = [];
  try {
    await visit(folder, '', DEPTH, pending);
    return withoutPatches(await Promise.all(pending));
  } catch {
    // In Chrome this always happens when the page itself was opened from the disk.
    throw new Error('The browser protects this folder. Open a copy in another folder, or open it read-only.');
  }
}

async function visit(folder: FileSystemDirectoryEntry, prefix: string, depth: number, pending: Pending[]): Promise<void> {
  const deeper: Promise<void>[] = [];
  for (const entry of await entriesOf(folder)) {
    const path = `${prefix}${entry.name}`;
    if (entry.isFile) pending.push(readFileEntry(entry as FileSystemFileEntry, path));
    else if (isSearched(entry.name, depth)) deeper.push(visit(entry as FileSystemDirectoryEntry, `${path}/`, depth - 1, pending));
  }
  await Promise.all(deeper);
}

async function readFileEntry(entry: FileSystemFileEntry, path: string): Promise<Found | null> {
  if (kindByName(path) === null) return null;
  const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject));
  return toFound(path, file, { locked: canSaveInPlace() || undefined });
}

/** The browser gives the entries in portions, and an empty one at the end. */
async function entriesOf(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = folder.createReader();
  const next = () => new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
  const entries: FileSystemEntry[] = [];
  for (let some = await next(); some.length > 0; some = await next()) entries.push(...some);
  return entries;
}

const isSearched = (name: string, depth: number): boolean => depth > 0 && !name.startsWith('.');

/** Opening a folder doesn't apply exported changes that happen to lie in it. They have to be chosen. */
export const withoutPatches = (found: readonly (Found | null)[]): Found[] => found.filter((f) => f !== null && f.kind !== 'patch') as Found[];
