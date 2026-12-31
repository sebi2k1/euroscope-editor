import { LineDoc } from '../../core/files/linedoc.ts';
import { byName } from '../../core/lists.ts';
import * as edit from '../../core/scenario/edit.ts';
import { airportsIn } from '../../core/scenario/scenario.ts';
import type { Airport } from '../../core/sector/airports.ts';
import { directionsOf } from '../../core/sector/runways.ts';
import { app, PANELS } from '../app.ts';
import { pathIn } from '../disk/folders.ts';
import { baseName, folderOf, withoutEnding } from '../disk/found.ts';
import { NOT_SAVED, type OpenFile } from '../state/files.ts';
import { goTo } from './show.ts';
import { fitTraffic } from './view.ts';

/** Edits the traffic of a scenario, or with null the ground again. */
export function useScenario(file: OpenFile | null): void {
  app.scenarios.current = file;
  app.selection = null;
  app.tool = 'select';
  app.route.picking = null;
  if (!PANELS[app.mode].includes(app.panel)) app.panel = app.formPanel;
  if (file) {
    void app.tables.read();
    showHome();
  }
  app.changed();
}

function showHome(): void {
  const { homeAirport } = app.scenarios;
  if (!homeAirport) fitTraffic();
  else if (homeAirport.code !== app.airports.code) goTo(homeAirport.code);
}

/** An empty scenario for the airport on the map, with its runways. */
export function newScenario(): void {
  const { here } = app.airports;
  if (!here) return app.say('Open a sector file first.', 'error');
  const like = scenarioLike(here);
  const near = like ?? app.files.scenarios[0];
  const elevation = like && app.scenarios.contentOf(like).altitude?.feet;
  const folder = near ? folderOf(near) : '';
  const path = unusedPath(`${folder && `${folder}/`}${here.code}.txt`);
  const doc = new LineDoc(path, new TextEncoder().encode(edit.newScenario(directionsOf(here.runways), elevation)));
  const fresh = { near: near?.handle ?? app.files.sct?.handle };
  const file: OpenFile = { kind: 'scenario', path, name: baseName(path), doc, stamp: { modified: 0, size: 0 }, saved: NOT_SAVED, fresh };
  setScenarios([...app.files.scenarios, file]);
  useScenario(file);
  if (elevation !== undefined) return;
  app.panel = 'setup';
  app.say(`Set the elevation of ${here.code} first.`);
}

/** Another scenario of the airport that has its elevation. */
const scenarioLike = ({ code }: Airport): OpenFile | undefined =>
  app.files.scenarios.find((file) => {
    const content = app.scenarios.contentOf(file);
    return content.altitude !== null && airportsIn(content)[0] === code;
  });

/** Goes on under another name, with all that isn't saved yet. The old file is as it is on disk again. */
export function copyScenario(file: OpenFile): void {
  // One that was never saved stays as it is now, because there is nothing to go back to.
  const wasNeverSaved = file.fresh !== undefined && !file.onDisk;
  const doc = new LineDoc(file.path, wasNeverSaved ? file.doc.toBytes() : (file.onDisk ?? file.doc.original));
  const old: OpenFile = { ...file, doc, saved: wasNeverSaved ? NOT_SAVED : undefined, onDisk: undefined };
  detach(file);
  setScenarios([...app.files.scenarios, old]);
  app.say(`${file.name} is a copy. Saving asks where to put it.`);
}

/** Gives a new scenario its file. If another open one had it, that one goes on as a new one and is returned. */
export async function giveFile(file: OpenFile, handle: FileSystemFileHandle): Promise<OpenFile | undefined> {
  const others = app.files.scenarios.filter((s) => s !== file);
  const isSame = await Promise.all(others.map((s) => s.handle?.isSameEntry(handle)));
  const replaced = others[isSame.indexOf(true)];
  if (replaced) detach(replaced);
  // Outside the opened folders there is only its name, which another one may have as well.
  let path = (await pathIn(handle)) ?? handle.name;
  while (others.some((s) => s.path === path)) path = `…/${path}`;
  file.path = file.doc.name = path;
  file.name = handle.name;
  file.handle = handle;
  file.fresh = undefined;
  setScenarios(app.files.scenarios);
  return replaced;
}

/** Makes it a new scenario that has no file yet. */
function detach(file: OpenFile): void {
  file.fresh = { near: file.handle ?? file.fresh?.near };
  file.path = file.doc.name = nextPath(file.path);
  file.name = baseName(file.path);
  file.handle = file.locked = undefined;
  file.saved = NOT_SAVED;
  file.onDisk = undefined;
}

const isUsed = (path: string): boolean => app.files.scenarios.some((s) => s.path.toLowerCase() === path.toLowerCase());
const unusedPath = (path: string): string => (isUsed(path) ? nextPath(path) : path);

/** Counts up to a name that no scenario has yet. */
function nextPath(path: string): string {
  const [, stem, number] = /^(.*?)(?: (\d+))?(?:\.txt)?$/i.exec(path)!;
  let next = Number(number ?? 1) + 1;
  while (isUsed(`${stem} ${next}.txt`)) next++;
  return `${stem} ${next}.txt`;
}

/** In the order of their names without the ending, or a copy would come before what it was made from. */
function setScenarios(files: readonly OpenFile[]): void {
  app.files.scenarios = files.toSorted((a, b) => byName(withoutEnding(a.path), withoutEnding(b.path)));
  app.changed();
}
