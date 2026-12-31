import type { Difference } from '../../core/osm/difference.ts';
import type { OsmItem, OsmKind } from '../../core/osm/items.ts';
import { parseOsm } from '../../core/osm/read.ts';
import { areaOf } from '../../core/osm/request.ts';
import { rename } from '../../core/osm/takeover/rename.ts';
import { Takeover } from '../../core/osm/takeover/takeover.ts';
import { app } from '../app.ts';
import { baseName, cantRead, type Found } from '../disk/found.ts';
import { osmTitle } from '../osm-kinds.ts';
import { askOverpass, NoAnswer } from '../overpass.ts';
import { countAt, type OsmFile } from '../state/osm.ts';
import { goTo } from './show.ts';
import { bringIntoView } from './view.ts';

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Reads files from OpenStreetMap into its layer. */
export async function readOsm(found: readonly Found[], problems: string[]): Promise<OsmFile[]> {
  const read = await Promise.all(found.map((f) => readOne(f, problems)));
  const files = read.filter((f) => f !== null);
  for (const file of files) app.osm.add(file);
  return files;
}

async function readOne({ path, file, single }: Found, problems: string[]): Promise<OsmFile | null> {
  const name = baseName(path);
  try {
    const data = parseOsm(await file.text());
    return { path, name, ...data, time: data.time ?? new Date(file.lastModified).toISOString() };
  } catch (e) {
    // In a folder, files that have to do with something else can have the same ending.
    if (single || /\.osm$/i.test(name)) problems.push(e instanceof DOMException ? cantRead([{ path }]) : `${name} ${messageOf(e)}.`);
    return null;
  }
}

/** Files from OpenStreetMap without any others: shows them at the airport they belong to. */
export async function openOsm(found: readonly Found[]): Promise<void> {
  const problems: string[] = [];
  const files = await readOsm(found, problems);
  app.messages.clear();
  letGoOfOsm();
  if (problems.length > 0) app.say(problems.join(' '), 'error');
  if (files.length === 0) return;
  const names = files.map((f) => f.name).join(', ');
  if (!app.files.ready) return app.say(`${names} is ready. Now open the sector files.`);
  if (!goToAirportOf(files)) return app.say(`${names} is about none of the airports here.`, 'error');
  app.osm.on = true;
  if (app.mode === 'ground') app.setPanel('osm');
  else app.changed();
}

/** Stays where it is if the files have something of this airport. False if they have nothing of any. */
function goToAirportOf(files: readonly OsmFile[]): boolean {
  if (countAt(files, app.airports.here) > 0) return true;
  const [best] = app.airports.all.map((airport) => ({ airport, count: countAt(files, airport) })).sort((a, b) => b.count - a.count);
  if (!best || best.count === 0) return false;
  goTo(best.airport.code);
  return true;
}

/** What is selected may not be there any more. */
function letGoOfOsm(): void {
  if (app.selection?.kind === 'osm') app.selection = null;
}

/** Gets what OpenStreetMap has of the airport. The page asks for nothing else, and for this only when it is told to. */
export async function getOsm(): Promise<void> {
  const { here } = app.airports;
  const { asked } = app.osm;
  if (!here || asked.get(here.code) === 'waiting') return;
  const { panel } = app;
  const name = `${here.code} from OpenStreetMap`;
  asked.set(here.code, 'waiting');
  app.messages.clear();
  app.changed();
  try {
    const data = await askOverpass(areaOf(here), sayBusy);
    app.osm.add({ path: name, name, ...data, time: data.time ?? new Date().toISOString() });
    asked.delete(here.code);
  } catch (e) {
    asked.set(here.code, 'failed');
    return app.say(e instanceof NoAnswer ? e.message : `${name} ${messageOf(e)}.`, 'error');
  }
  app.messages.takeBack(BUSY);
  letGoOfOsm();
  // Something else can have begun in the meantime.
  if (app.airports.code !== here.code) return app.say(`${name} is ready.`);
  app.osm.on = true;
  const isIdle = app.panel === panel && !app.selection && app.tool === 'select' && !app.route.picking;
  if (app.mode === 'ground' && isIdle) app.setPanel('osm');
  else app.say(`${name} is on the map.`);
}

const BUSY = 'OpenStreetMap’s server is busy. Asking again';

/** A mistake that something else has told of in the meantime matters more. */
function sayBusy(seconds: number): void {
  if (app.messages.current?.tone !== 'error') app.say(`${BUSY} in ${seconds} s.`);
}

export function toggleOsm(): void {
  if (!app.airports.here) return app.say('Open a sector file first.', 'error');
  if (app.osm.data.items.length === 0) return void getOsm();
  app.osm.on = !app.osm.on;
  if (!app.osm.on) letGoOfOsm();
  app.changed();
}

export function showOsmKind(kind: OsmKind, on: boolean): void {
  app.osm.show(kind, on);
  letGoOfOsm();
  app.changed();
}

/** Selects objects of OpenStreetMap and brings them into view. */
export function showOsm(items: readonly OsmItem[]): void {
  app.tool = 'select';
  app.osm.on = true;
  app.select({ kind: 'osm', ids: items.map((i) => i.id) }, false);
  bringIntoView(items.flatMap((i) => i.pts));
}

function takeover(): Takeover {
  const here = app.airports.here!;
  return new Takeover(here.network, here.runways, app.osm.data.items, here);
}

/** Adds objects of OpenStreetMap to the ground network, joined to it and named like what is there. */
export function addToNetwork(items: readonly OsmItem[]): void {
  const { doc, model } = app.files.ese!;
  let left = 0;
  const label = items.length === 1 ? `Add ${osmTitle(items[0])}` : `Add ${items.length} objects of OpenStreetMap`;
  const added = app.edit(label, (tx) => {
    const take = takeover();
    left = take.add(items).length;
    const ids = take.write(tx, doc, () => model.pieces);
    if (left < items.length) app.selection = { kind: 'pieces', ids, vertex: null };
    return items.length - left;
  });
  if (added === undefined || left === 0) return;
  app.say(`${added === 0 ? 'Nothing added' : `${left} of them left out`}: there already, without a name, or not beside a taxiway.`);
}

/** Gives pieces of the network the name that OpenStreetMap has for them. */
export function renameLike(d: Difference): void {
  app.edit(`Rename ${d.name}`, (tx) => {
    rename(tx, app.files.ese!.doc, app.airports.here!.network, app.osm.data.items, d);
    app.selection = { kind: 'pieces', ids: d.pieces.map((p) => p.id), vertex: null };
  });
}

/** Moves a stand to where OpenStreetMap has it. */
export function moveLike(d: Difference): void {
  const { doc, model } = app.files.ese!;
  const isMoved = app.edit(`Move ${d.name}`, (tx) => {
    const take = takeover();
    if (!take.move(d.pieces[0], d.items[0])) return false;
    app.selection = { kind: 'pieces', ids: take.write(tx, doc, () => model.pieces), vertex: null };
    return true;
  });
  if (isMoved === false) app.say(`${d.name} stays. It is on a taxiway in OpenStreetMap, or another piece ends at it here.`);
}
