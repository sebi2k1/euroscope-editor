import { LineDoc } from '../../core/files/linedoc.ts';
import { EseModel } from '../../core/sector/ese-model.ts';
import { SctModel } from '../../core/sector/sct-model.ts';
import { app } from '../app.ts';
import { baseName, cantRead, LOCKED, withoutEnding, type FileKind, type Found } from '../disk/found.ts';
import { stampOn } from '../disk/write.ts';
import type { OpenFile, SectorFile } from '../state/files.ts';
import { applyFrom } from './changes.ts';
import { useProfileFiles } from './look.ts';
import { openOsm, readOsm } from './osm.ts';
import { useScenario } from './scenarios.ts';
import { goTo, setAirport, showScreen } from './show.ts';

/** Opens what someone chooses, and says why if that fails. */
export async function openWith(choose: () => Promise<Found[]> | Found[]): Promise<void> {
  try {
    await openFound(await choose());
  } catch (e) {
    app.say(`Not opened. ${e instanceof Error ? e.message : String(e)}`, 'error');
  }
}

/** Exported changes among the files are applied to what is open then. */
async function openFound(found: readonly Found[]): Promise<void> {
  const [patches, files] = [ofKind(found, 'patch'), found.filter((f) => f.kind !== 'patch')];
  if (files.length > 0) await open(files);
  if (patches.length === 0) return;
  if (!app.files.ready) return app.say('Open the sector files first.', 'error');
  await applyFrom(patches);
}

async function open(found: readonly Found[]): Promise<void> {
  const [maps, unread] = [ofKind(found, 'osm'), ofKind(found, 'unread')];
  if (maps.length + unread.length === found.length) return maps.length > 0 ? openOsm(maps) : app.say(cantRead(unread), 'error');
  app.messages.clear();
  const pair = choosePair(found);
  const replaced = [pair.ese && app.files.ese, pair.sct && app.files.sct].filter((f) => f != null);
  if (!(await mayReplace(replaced))) return;
  const problems: string[] = [];
  const read = await readAll(found, pair, problems);
  await readOsm(maps, problems);
  if (replaced.length > 0) app.files.forgetHistory();
  putInPlace(read);
  app.files.others = pair.others;
  // The folder of another package has its own tables and plugin maps, or none. What is chosen by itself goes with what is open.
  const isAnotherPackage = replaced.length > 0 && [read.ese, read.sct].some((f) => f && !f.single);
  takeTables(ofKind(found, 'tables'), isAnotherPackage);
  takeLook(read, ofKind(found, 'topsky'), isAnotherPackage);
  tellAbout(problems, unread);
  showOpened(read);
}

const ofKind = (found: readonly Found[], kind: FileKind): Found[] => found.filter((f) => f.kind === kind);

interface Pair {
  ese?: Found;
  sct?: Found;
  others: Found[];
}

/** Picks the .ese and .sct that belong together: the same name, large, and the newest of those. */
function choosePair(found: readonly Found[]): Pair {
  const [eses, scts] = [ranked(ofKind(found, 'ese')), ranked(ofKind(found, 'sct'))];
  const ese = eses.find((e) => scts.some((s) => stem(s) === stem(e))) ?? eses[0];
  const sct = scts.find((s) => ese && stem(s) === stem(ese)) ?? scts[0];
  return { ese, sct, others: [...eses, ...scts].filter((f) => f !== ese && f !== sct) };
}

const stem = ({ path }: Found): string => withoutEnding(path).toLowerCase();

/** Packages also hold small files, and a folder can hold the packages of several cycles. */
function ranked(found: Found[]): Found[] {
  const large = Math.max(...found.map((f) => f.file.size)) / 2;
  const isLarge = ({ file }: Found) => Number(file.size >= large);
  return found.sort((a, b) => isLarge(b) - isLarge(a) || b.file.lastModified - a.file.lastModified || b.file.size - a.file.size);
}

async function mayReplace(files: readonly OpenFile[]): Promise<boolean> {
  const changed = files.filter((f) => app.files.isChanged(f)).map((f) => f.name);
  if (changed.length === 0) return true;
  const title = `${changed.join(' and ')} has unsaved changes`;
  return (await app.messages.ask(title, 'Opening another file in its place drops them.', ['Keep it open', 'Drop the changes'])) === 1;
}

interface Read {
  ese: OpenFile | null;
  sct: OpenFile | null;
  screens: OpenFile[];
  scenarios: OpenFile[];
  profiles: OpenFile[];
  symbologies: OpenFile[];
  radarMaps: OpenFile[];
}

async function readAll(found: readonly Found[], pair: Pair, problems: string[]): Promise<Read> {
  const one = (f: Found | undefined) => (f ? readOne(f, problems) : null);
  const all = async (kind: FileKind) => {
    const files = await Promise.all(ofKind(found, kind).map((f) => readOne(f, problems)));
    return files.filter((f) => f !== null).sort((a, b) => a.path.localeCompare(b.path));
  };
  const [ese, sct] = await Promise.all([one(pair.ese), one(pair.sct)]);
  const [screens, scenarios, profiles, symbologies, radarMaps] = await Promise.all((['asr', 'scenario', 'prf', 'symbology', 'grp'] as const).map(all));
  await app.files.tellApart(app.files.screens, screens);
  await app.files.tellApart(app.files.scenarios, scenarios);
  return { ese, sct, screens, scenarios, profiles, symbologies, radarMaps };
}

async function readOne(found: Found, problems: string[]): Promise<OpenFile | null> {
  const { path, file, handle, locked, single } = found;
  const kind = found.kind as OpenFile['kind'];
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Named by its path, so that exported changes can be applied in the package folder.
    const doc = new LineDoc(path, bytes, { sections: kind === 'ese' || kind === 'sct' });
    return { kind, path, name: baseName(path), doc, handle, locked, single, stamp: stampOn(file), saved: undefined };
  } catch (e) {
    problems.push(e instanceof DOMException ? cantRead([found]) : e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** Files of the same path take the place of those that are open, except when these have changes. */
function putInPlace(read: Read): void {
  const { files, screens, scenarios } = app;
  if (read.ese) files.ese = withModel(read.ese, new EseModel(read.ese.doc));
  if (read.sct) files.sct = withModel(read.sct, new SctModel(read.sct.doc));
  files.screens = files.joined(files.screens, read.screens);
  files.scenarios = files.joined(files.scenarios, read.scenarios);
  screens.current = samePath(files.screens, screens.current);
  scenarios.current = samePath(files.scenarios, scenarios.current);
  app.report = null;
  app.selection = null;
}

const withModel = <Model>(file: OpenFile, model: Model): SectorFile<Model> => Object.assign(file, { model });

const samePath = (files: readonly OpenFile[], file: OpenFile | null): OpenFile | null => files.find((f) => f.path === file?.path) ?? null;

function takeTables(tables: readonly Found[], isAnotherPackage: boolean): void {
  if (isAnotherPackage) app.tables.replaceBy(tables);
  else if (tables.length > 0) app.tables.add(tables);
}

function takeLook({ profiles, symbologies, radarMaps }: Read, topsky: readonly Found[], isAnotherPackage: boolean): void {
  const { files, look } = app;
  if (radarMaps.length > 0) files.allRadarMaps = radarMaps;
  if (symbologies.length > 0) files.symbologies = symbologies;
  const joins = !isAnotherPackage && topsky.every((f) => f.single);
  if (!joins) app.topsky.folders.replaceBy(topsky);
  if (radarMaps.length + symbologies.length + profiles.length > 0) {
    // New colours or maps without a profile aren't the ones that the old profiles speak of.
    files.profiles = profiles;
    look.profile = look.likeliestProfile;
    useProfileFiles();
  } else app.topsky.folders.useOwn();
  if (joins && topsky.length > 0) app.topsky.folders.add(topsky);
}

function tellAbout(problems: readonly string[], unread: readonly Found[]): void {
  if (problems.length > 0) app.say(problems.join(' '), 'error');
  else if (unread.length > 0) app.say(cantRead(unread));
  else if (app.files.all.some((f) => f.locked)) app.say(LOCKED);
}

function showOpened({ ese, sct, screens, scenarios }: Read): void {
  const { airports, files } = app;
  if (!airports.here) setAirport(airports.likeliest?.code ?? null);
  // Opening a single screen or a scenario means: show me this one.
  const isPackage = ese !== null || sct !== null;
  if (!isPackage && screens.length === 0 && scenarios.length > 0) return useScenario(samePath(files.scenarios, scenarios[0]));
  if (app.scenarios.current) {
    void app.tables.read();
    setAirport(app.scenarios.homeAirport?.code ?? airports.code);
  }
  if (!isPackage && screens.length === 1) showScreen(samePath(files.screens, screens[0])!);
  else if (airports.code) goTo(airports.code);
  else if (files.screens.length > 0) showScreen(files.screens[0]);
  else app.changed();
}
