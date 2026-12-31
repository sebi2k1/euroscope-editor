import { applyPatch, type HunkResult } from '../../core/files/apply.ts';
import { concat } from '../../core/files/bytes.ts';
import { rewriteAs } from '../../core/files/compare.ts';
import { History, type Tx } from '../../core/files/history.ts';
import { LineDoc } from '../../core/files/linedoc.ts';
import { parsePatch, toPatch, type FilePatch } from '../../core/files/patch.ts';
import { app, type ApplyReport } from '../app.ts';
import { pickFiles } from '../disk/choose.ts';
import { baseName, cantRead, contentNow, type Found } from '../disk/found.ts';
import { download } from '../disk/write.ts';
import type { OpenFile } from '../state/files.ts';

type Patch = Uint8Array<ArrayBuffer> | null;

/** One patch for all changed files. It holds the changes since the files were opened, saved or not. */
export function exportChanges(files: readonly OpenFile[] = app.files.all): void {
  // A new file has nothing it could be applied to.
  downloadPatch(files.filter((f) => !f.fresh).map((f) => toPatch(f.doc, app.files.hunksOf(f))));
}

function downloadPatch(patches: readonly Patch[]): boolean {
  const parts = patches.filter((p) => p !== null);
  if (parts.length === 0) app.say('No changes to export.');
  else download(`${app.airports.code ?? 'ground'}-changes-${today()}.patch`, concat(parts));
  return parts.length > 0;
}

function today(): string {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

/** Exports how the open files differ from untouched ones, for changes that were saved on an earlier day. */
export async function compareWithOriginals(): Promise<void> {
  const found = (await pickFiles()).filter((f) => f.kind !== 'patch');
  if (found.length === 0) return;
  const unread = found.filter((f) => f.kind === 'unread');
  if (unread.length > 0) return app.say(cantRead(unread), 'error');
  const pairs = found.map((original) => ({ original, file: namesake(baseName(original.path)) }));
  const stranger = pairs.find(({ file }) => file === null);
  if (stranger) return app.say(`No open file belongs to ${stranger.original.path}.`, 'error');
  const compared = await Promise.all(pairs.map(({ original, file }) => compare(original, file!)));
  const places = compared.reduce((sum, c) => sum + c.places, 0);
  if (downloadPatch(compared.map((c) => c.patch))) app.say(`Exported ${places} ${places === 1 ? 'place' : 'places'} where your files differ.`);
}

async function compare(found: Found, { path, doc }: OpenFile): Promise<{ places: number; patch: Patch }> {
  const original = new LineDoc(path, await contentNow(found), { sections: true });
  const texts = doc.order().map((id) => doc.text(id));
  const places = new History().run('', (tx) => rewriteAs(tx, original, texts));
  return { places, patch: toPatch(original) };
}

/** The open file with this name. Sector files are renamed with every cycle, so for them the ending decides. */
function namesake(name: string): OpenFile | null {
  const same = app.files.all.filter((f) => f.name.toLowerCase() === name.toLowerCase());
  if (same.length === 1) return same[0];
  if (/\.ese$/i.test(name)) return app.files.ese;
  return /\.sct2?$/i.test(name) ? app.files.sct : null;
}

export async function chooseChanges(): Promise<void> {
  const found = await pickFiles();
  if (found.length === 0) return;
  const patches = found.filter((f) => f.kind === 'patch');
  if (patches.length === 0) return app.say('Choose a .patch file that was exported here.', 'error');
  await applyFrom(patches);
}

export async function applyFrom(found: readonly Found[]): Promise<void> {
  const patches = await readPatches(found);
  if (!patches) return;
  if (patches.length === 0) return app.say('No changes in this file.', 'error');
  // If a line can't be written, everything is taken back, and the message says why.
  const report = app.edit('Apply changes from a file', (tx) => patches.map((patch) => applyTo(tx, targetOf(patch), patch)));
  if (!report) return;
  app.report = report;
  app.setPanel('changes');
}

/** Undefined if one of them can't be read. */
async function readPatches(found: readonly Found[]): Promise<FilePatch[] | undefined> {
  const patches: FilePatch[] = [];
  for (const file of found) {
    try {
      patches.push(...parsePatch(await contentNow(file)));
    } catch (e) {
      app.say(`${file.path}: ${e instanceof Error ? e.message : String(e)}`, 'error');
      return undefined;
    }
  }
  return patches.filter((p) => p.hunks.length > 0);
}

const targetOf = ({ path, name }: FilePatch): OpenFile | null => app.files.all.find((f) => f.path.toLowerCase() === path.toLowerCase()) ?? namesake(name);

function applyTo(tx: Tx, file: OpenFile | null, patch: FilePatch): ApplyReport {
  const results: HunkResult[] = file ? applyPatch(tx, file.doc, patch) : patch.hunks.map((hunk) => ({ hunk, outcome: 'not found' }));
  return { patch, file, results };
}
