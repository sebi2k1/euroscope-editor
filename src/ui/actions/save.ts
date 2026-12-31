import { app } from '../app.ts';
import { askNewFile, needsClick } from '../disk/choose.ts';
import { LOCKED } from '../disk/found.ts';
import { download, isProtected, isSameStamp, mayWrite, stampOf, writeHandle } from '../disk/write.ts';
import type { OpenFile } from '../state/files.ts';
import { exportChanges } from './changes.ts';
import { giveFile } from './scenarios.ts';

/** What came out of saving several files. */
interface Outcome {
  saved: OpenFile[];
  downloaded: OpenFile[];
  notes: string[];
  problems: string[];
}

let isSaving = false;

export async function save(files: readonly OpenFile[] = app.files.unsaved): Promise<void> {
  if (files.length === 0) return app.say('Nothing to save.');
  // A second one at the same time would take what the first one writes for the work of another program.
  if (isSaving) return;
  isSaving = true;
  try {
    tell(files, await saveAll(files));
  } finally {
    isSaving = false;
  }
}

async function saveAll(files: readonly OpenFile[]): Promise<Outcome> {
  const outcome: Outcome = { saved: [], downloaded: [], notes: [], problems: [] };
  // For all files at once, because the browser only lets a page ask right after a click.
  const allowed = await Promise.all(files.map(async (f) => !f.handle || mayWrite(f.handle).catch(() => false)));
  for (const [i, file] of files.entries()) {
    try {
      await saveOne(file, allowed[i], outcome);
    } catch (e) {
      outcome.problems.push(`${file.name} wasn’t saved. ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return outcome;
}

async function saveOne(file: OpenFile, isAllowed: boolean, outcome: Outcome): Promise<void> {
  const place = file.fresh && (await askPlace(file));
  if (place === null) return;
  if (!place && !isAllowed) throw new Error('The browser has no permission to change it.');
  // The person can go on editing while the browser writes.
  const [change, bytes] = [app.files.history.lastFor(file.doc), file.doc.toBytes()];
  const way = await put(file, place, bytes, outcome);
  if (way === 'kept') return;
  outcome[way].push(file);
  file.saved = change;
  file.onDisk = bytes;
}

/** Writes the file, or downloads it if there is no other way. The person can also decide to keep what is on disk. */
async function put(file: OpenFile, place: FileSystemFileHandle | undefined, bytes: Uint8Array<ArrayBuffer>, outcome: Outcome): Promise<'saved' | 'downloaded' | 'kept'> {
  try {
    if (place) await moveTo(file, place, outcome);
    if (file.handle) {
      if (!(await mayReplace(file, file.handle))) return 'kept';
      file.stamp = await writeHandle(file.handle, bytes);
      return 'saved';
    }
  } catch (e) {
    if (!isProtected(e)) throw e;
    file.handle = undefined;
    file.locked = true;
  }
  download(file.name, bytes);
  return 'downloaded';
}

/** Null means not now, and undefined that the browser can't ask, so that the file is downloaded. */
async function askPlace(file: OpenFile): Promise<FileSystemFileHandle | null | undefined> {
  if (needsClick() && (await app.messages.ask(`${file.name} is new`, 'Choose where it goes.', ['Not now', 'Choose…'])) !== 1) return null;
  return askNewFile(file.name, file.fresh!.near);
}

async function moveTo(file: OpenFile, place: FileSystemFileHandle, outcome: Outcome): Promise<void> {
  const replaced = await giveFile(file, place);
  if (replaced) outcome.notes.push(`What ${file.name} was before is still open as ${replaced.name}.`);
  file.stamp = await stampOf(place);
}

/** Asks if the file on disk is no longer the one that was opened. */
async function mayReplace(file: OpenFile, handle: FileSystemFileHandle): Promise<boolean> {
  if (isSameStamp(await stampOf(handle), file.stamp)) return true;
  const answer = await app.messages.ask(
    `${file.name} was changed by another program`,
    'Saving puts your version in its place. Or export your changes, open the new file and apply them there.',
    ['Cancel', 'Export my changes', 'Replace it'],
  );
  if (answer === 1) exportChanges([file]);
  return answer === 2;
}

function tell(files: readonly OpenFile[], { saved, downloaded, notes, problems }: Outcome): void {
  const parts = [
    saved.length > 0 && `Saved ${namesOf(saved)}.`,
    downloaded.length > 0 && `Downloaded ${namesOf(downloaded)}. ${whereToPut(downloaded)}`,
    files.some((f) => f.locked) && LOCKED,
    ...notes,
    ...problems,
  ].filter((part) => part !== false);
  if (parts.length > 0) app.say(parts.join(' '), problems.length > 0 ? 'error' : 'info');
  else app.changed();
}

const namesOf = (files: readonly OpenFile[]): string => files.map((f) => f.name).join(', ');

function whereToPut(files: readonly OpenFile[]): string {
  const [it, file] = files.length === 1 ? ['it', 'file'] : ['them', 'files'];
  return `Put ${it} in ${files.every((f) => f.fresh) ? 'your package folder' : `place of the old ${file}`}.`;
}
