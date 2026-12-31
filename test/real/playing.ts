import { LineDoc } from '../../src/core/files/linedoc.ts';
import { builtIn, parsePerformance } from '../../src/core/scenario/performance.ts';
import { parseScenario } from '../../src/core/scenario/read.ts';
import { airportsIn, type Scenario } from '../../src/core/scenario/scenario.ts';
import { airportsOf } from '../../src/core/sector/airports.ts';
import { EseModel } from '../../src/core/sector/ese-model.ts';
import { directionsOf, type Direction } from '../../src/core/sector/runways.ts';
import { SctModel } from '../../src/core/sector/sct-model.ts';
import type { Mover } from '../../src/core/simulation/planned-flight.ts';
import { play, type Playback } from '../../src/core/simulation/playback.ts';
import { NavData } from '../../src/core/traffic/navdata.ts';
import { textOf } from '../helpers.ts';
import { moversOf, RULES } from '../playing.ts';
import { files, named, read } from './data.ts';

/** Plays a real scenario without the app, with what a package in the same folder knows. */

const text = (path: string | undefined): string => (path === undefined ? '' : textOf(read(path)));

/** What the app opens in the folder to play a scenario. */
export function packageFiles(folder: string) {
  const [ese, sct] = ['.ese', '.sct'].map((end) => files.find((f) => f.startsWith(folder) && f.toLowerCase().endsWith(end)));
  const [points, airways, speeds] = ['isec.txt', 'airway.txt', 'aircraftperformance.txt'].map((name) => named(name, folder)[0] as string | undefined);
  return { ese, sct, points, airways, speeds };
}

function openPackage(folder: string) {
  const { ese, sct, points, airways, speeds } = packageFiles(folder);
  return {
    ese: ese === undefined ? undefined : new EseModel(new LineDoc(ese, read(ese), { sections: true })),
    sct: sct === undefined ? undefined : new SctModel(new LineDoc(sct, read(sct), { sections: true })),
    nav: new NavData(text(points), text(airways)),
    tables: speeds === undefined ? [builtIn()] : [parsePerformance(text(speeds)), builtIn()],
  };
}

const opened = new Map<string, ReturnType<typeof openPackage>>();

/** Public scenarios come without their package. They get EuroScope's tables of all points from the Danish one. */
export function playReal(path: string): Playback & { scenario: Scenario; movers: Mover[] } {
  const folder = path.startsWith('private/') ? 'private/' : 'testdata/ekdk-sectorfiles/';
  if (!opened.has(folder)) opened.set(folder, openPackage(folder));
  const { ese, sct, nav, tables } = opened.get(folder)!;
  const s = parseScenario(new LineDoc(path, read(path)));
  const [home] = airportsIn(s);
  const airport = airportsOf(ese?.pieces ?? [], sct?.points('AIRPORT') ?? [], sct?.runways ?? []).find((a) => a.code === home);
  const more = directionsOf(airport?.runways ?? []).filter((d) => !s.ils.some((i) => i.runway === d.runway));
  const scenario = { ...s, ils: [...s.ils, ...more.map(({ runway, from, to }) => ({ line: -1, runway, lat: from.lat, lon: from.lon, far: to }))] };
  const movers = moversOf(scenario, home, airport ?? s.ils[0] ?? s.planes[0], {
    place: (name, near) => sct?.place(name, near) ?? nav.place(name, near),
    airways: (airway, point) => [nav, sct].map((n) => n?.airways(airway, point) ?? []).find((list) => list.length > 0) ?? [],
    sids: (ese?.procedures ?? []).filter((p) => p.airport === home && p.kind === 'SID'),
  });
  const direction = (runway: string): Direction | undefined => {
    const ils = scenario.ils.find((i) => i.runway === runway);
    return ils?.far ? { from: ils, to: ils.far } : undefined;
  };
  return { ...play(s, movers, direction, [s.performance, ...tables], RULES), scenario: s, movers };
}
