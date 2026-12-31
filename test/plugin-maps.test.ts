import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bearing, distance, type LatLon } from '../src/core/geo/coords.ts';
import { pathLength } from '../src/core/geo/path.ts';
import { isMapNear, passesFilter } from '../src/core/plugins/maps.ts';
import { parsePluginMaps } from '../src/core/plugins/read-maps.ts';
import { parsePluginColors } from '../src/core/plugins/settings.ts';
import { SctModel } from '../src/core/sector/sct-model.ts';
import { open } from './helpers.ts';

const SCT = `[AIRPORT]
EDZZ 118.100 N055.12.00.000 E005.25.00.000 D
[RUNWAY]
08 26 080 260 N055.12.00.000 E005.24.00.000 N055.12.10.000 E005.26.00.000 EDZZ
`;

const MAPS = `// a comment
COLORDEF:Grey:100:110:120
COLORDEF:Red:200:0:0
SYMBOLDEF:HP
MOVETO:-3:0
LINETO:3:0

MAP:Layout
HIDDEN
AIRPORT:EDZZ,EDZY
FOLDER:Airport Layout|Base
LAYER:-2
ACTIVE:1
COLOR:Grey
COORDTYPE:OTHER:REGION
COORD:N055.12.00.000:E005.25.00.000
COORD:N055.12.01.000:E005.25.00.000
N055.12.02.000:E005.25.01.000
COORDTYPE:TWYCLOSED:REGION:X
COORD:55.2:5.4
COORD:55.2:5.5
COORD:55.3:5.5
SCTFILEDATA:REGIONS\\EDZZ Grass
SCTFILEDATA/MONO:FREETEXT\\EDZZ TWY\\A1

MAP:Centreline:GT
FOLDER:|
FILTER_ASR:TWR,GND
COLOR:Red/128
LINE:EDZZ/08:EDZZ/26
FILTERS_OFF
ZOOM:400
TEXT/LB:N055.12.00.000:E005.25.00.000:A1:3:-4
SYMBOL:HP:EDZZ
RWY_XS:EDZZ/08:EDZZ/26:45
LINE:NOWHERE:EDZZ/26
`;

const parsed = () => {
  const sct = new SctModel(open('EDZZ.sct', SCT).doc);
  return parsePluginMaps(open('GRpluginMaps.txt', MAPS).doc, sct.pointOrThreshold);
};

test('Ground Radar maps are read by the rules of the plugin’s guide', () => {
  const { maps, symbols, skipped } = parsed();
  assert.deepEqual(maps.map((m) => [m.name, m.folder, m.layer, m.displays, m.hidden, m.airports.join()]), [
    ['Layout', 'Airport Layout|Base', -2, 'GT2', true, 'EDZZ,EDZY'],
    ['Centreline', '|', 1, 'GT', false, ''],
  ]);
  const [ground, closed, grass, label] = maps[0].shapes;
  assert.ok(ground.t === 'area' && ground.filled && ground.hatch === '');
  // Real files also hold bare positions between the COORD lines.
  assert.equal(ground.t === 'area' && ground.pts.length, 3);
  assert.equal(closed.t === 'area' && closed.hatch, 'X');
  assert.deepEqual(grass.t === 'sector' && [grass.section, grass.name, grass.mono], ['REGIONS', 'EDZZ Grass', false]);
  assert.deepEqual(label.t === 'sector' && [label.section, label.name, label.mono], ['FREETEXT', 'EDZZ TWY\\A1', true]);

  const [line, text, symbol] = maps[1].shapes;
  assert.ok(line.t === 'area' && !line.closed && line.pts.length === 2, 'thresholds are found by runway name');
  assert.deepEqual([line.asr, line.style.line], [['TWR', 'GND'], 'rgba(200,0,0,0.502)']);
  assert.deepEqual(text.t === 'text' && [text.text, text.align, text.dx, text.dy, text.zoom, text.asr], ['A1', 'LB', 3, -4, [400], null]);
  assert.equal(symbol.t === 'symbol' && symbol.symbol, 'HP');
  assert.equal(symbols.get('HP')!.length, 2);
  assert.deepEqual([...skipped], [['RWY_XS', 1], ['LINE with an unknown point', 1]]);
});

test('a broken line in the Ground Radar maps doesn’t take the others with it', () => {
  const { maps, skipped } = parsePluginMaps(open('GRpluginMaps.txt', 'COLORDEF\nSYMBOLDEF:\nLINESTYLEDEF\nMAP\nMAP:Layout\nCOLOR\nLAYER\n').doc, () => undefined);
  assert.deepEqual(maps.map((m) => m.name), ['', 'Layout']);
  assert.deepEqual([...skipped.keys()], ['COLORDEF without a name', 'SYMBOLDEF without a name', 'LINESTYLEDEF without a name']);
});

test('a screen chooses parts of maps by ShowMapData and HideMapData', () => {
  const cases: [string[] | null, string | undefined, string | undefined, boolean][] = [
    [null, 'TWR', undefined, true],
    [['TWR'], undefined, undefined, true],
    [['TWR', 'GND'], 'APP, GND', undefined, true],
    [['TWR'], 'GND', undefined, false],
    [['TWR'], undefined, 'TWR', false],
    [['GND'], undefined, 'TWR', true],
  ];
  for (const [names, show, hide, want] of cases) assert.equal(passesFilter(names, show, hide), want, `${names} ${show} ${hide}`);
});

const TOPSKY = `OVERRIDE_SCT_MAP:GEO
COLORDEF:Land:40:50:60
MAP:CTR
FOLDER:EDZZ
ACTIVE:1
COLOR:Active_Map_Type_1:Land
STYLE:Dash:2
COORD:EDZZ/08
COORD_PBD:EDZZ:0:5
TEXT:EDZZ:D(CTR)
COORD_PBD:EDZZ:90M:5
COORDPOLY:25
FONTSIZE:+:4
TEXT/LT:EDZZ:1500
FONTSIZE:0
SYMBOL/LB:FIX:EDZZ:N1:3:-4
STYLE:Null
COORD:EDZZ/08
COORD:EDZZ/26
COORDLINE
MAP:Far
FOLDER:EDYY
COLOR:NoSuchColour
LINE:N050.00.00.000:E010.00.00.000:N051.00.00.000:E011.00.00.000
SCTFILEDATA:SECTOR\\EDYY
`;

test('TopSky’s maps are read with the colours and symbols of its other files', () => {
  const settings = 'Color_Active_Map_Type_1=80,90,160\r\nColor_Warning = 1, 2, 3 ; comment\r\n[_APP]\r\nColor_Active_Map_Type_1=9,9,9\r\n';
  const colors = parsePluginColors(open('TopSkySettings.txt', settings).doc);
  assert.deepEqual([...colors], [['ACTIVE_MAP_TYPE_1', '80,90,160'], ['WARNING', '1,2,3']], 'what is only for some callsigns doesn’t count');
  const { symbols } = parsePluginMaps(open('TopSkySymbols.txt', 'SYMBOL:FIX\nMOVETO:-2:1\nLINETO:0:-2\nARC:0:0:3:0:90\nELLIPSE:1:2:4\n\nSYMBOL:VOR\nARC:0:0:2:5:0:360\nARC:0:0:7:0:0\n').doc);
  assert.deepEqual(symbols.get('FIX')!.map((s) => [s.d, ...s.v].join()), ['M,-2,1', 'L,0,-2', 'A,0,0,3,3,0,90,0', 'A,1,2,4,4,0,360,1']);
  assert.deepEqual(symbols.get('VOR')!.map((s) => s.v), [[0, 0, 2, 5, 0, 360, 0], [0, 0, 7, 7, 0, 360, 0]], 'an arc that ends where it begins is a circle');

  const info = (names: string) => new SctModel(open('EDZZ.sct', `[INFO]\n${names}\nN055.12.00.000\nE005.25.00.000\n60\n34\n-3.5 ; east\n1\n${SCT}`).doc);
  const sct = info('Test\nEDZZ_TWR\nEDZZ');
  assert.deepEqual([sct.variation, info(' ; no name\nEDZZ_TWR\nEDZZ').variation], [3.5, 3.5], 'the file has west as positive');
  const { maps, skipped } = parsePluginMaps(open('TopSkyMaps.txt', TOPSKY).doc, sct.pointOrThreshold, { colors, symbols, variation: sct.variation });
  assert.deepEqual(maps.map((m) => [m.folder, m.name, m.active.join()]), [['EDZZ', 'CTR', '1'], ['EDYY', 'Far', '']]);
  // The text between them doesn't take the places away from the area.
  const [inside, zone, larger, symbol, label, line] = maps[0].shapes;
  assert.ok(zone.t === 'area' && zone.closed && zone.filled === 0.25 && zone.pts.length === 3);
  assert.deepEqual(zone.style, { line: 'rgb(80,90,160)', fill: 'rgb(40,50,60)', width: 2, dash: [8, 4] });
  const at = sct.lookup('EDZZ')!;
  assert.ok(Math.abs(bearing(at, zone.pts[2]) - 93.5) < 0.1, 'a magnetic bearing');
  assert.deepEqual([inside, larger, label].map((s) => s.t === 'text' && [s.text, s.size, s.align]), [['D(CTR)', 11, 'CC'], ['1500', 15, 'LT'], ['N1', 11, 'LB']]);
  assert.equal(symbol.t === 'symbol' && symbol.symbol, 'FIX');
  assert.ok(line.t === 'area' && !line.closed && line.filled === 0 && line.style.width === 0, 'a line without a pen');
  assert.deepEqual([...skipped], [['SCTFILEDATA:SECTOR', 1]]);
  assert.deepEqual(maps.map((m) => isMapNear(m, at, 20_000)), [true, false]);
});

test('nothing is drawn from a place that isn’t known', () => {
  const file = open('TopSkyMaps.txt', 'MAP:X\nCOORD:A\nCOORD:NOPE\nCOORD_FC:90:10\nCOORD_FC:180:10\nCOORDLINE\nCOORD:NOPE\nCOORD:A\nCOORD_FC:90:10\nCOORDLINE\nRWY_AREA:A:NOPE\nTEXT:NOPE:Tower\nSYMBOL:DOT:NOPE\n').doc;
  const { maps, skipped } = parsePluginMaps(file, (name) => ({ A: { lat: 50, lon: 10 } })[name]);
  assert.deepEqual(maps[0].shapes.map((s) => s.t === 'area' && s.pts.length), [2]);
  assert.deepEqual([...skipped], [['COORD with an unknown point', 4], ...['RWY_AREA', 'TEXT', 'SYMBOL'].map((key) => [`${key} with an unknown point`, 1])]);
});

test('places are worked out from bearings, arcs, turns and holdings', () => {
  const A = { lat: 50, lon: 10 };
  const B = { lat: 50, lon: 10.5 };
  /** The places a line stands for, after a first one at A. */
  const places = (line: string): LatLon[] => {
    const file = open('TopSkyMaps.txt', `MAP:X\nCOORD:A\n${line}\nCOORDLINE\n`).doc;
    const { maps, skipped } = parsePluginMaps(file, (name) => ({ A, B })[name], { variation: 4 });
    assert.equal(skipped.size, 0, line);
    const [shape] = maps[0].shapes;
    return shape.t === 'area' ? shape.pts.slice(1) : [];
  };
  const nm = (a: LatLon, b: LatLon) => distance(a, b) / 1852;
  const near = (got: number, want: number, off: number, what: string) => assert.ok(Math.abs(got - want) <= off, `${what}: ${got}, not ${want}`);
  const turned = (pts: LatLon[]) => ((bearing(pts.at(-2)!, pts.at(-1)!) - bearing(pts[0], pts[1])) % 360 + 360) % 360;

  for (const line of ['COORD_PBD:A:120:10', 'COORD_PBD:50:10:116M:10', 'COORD_FC:120:10']) {
    const [p] = places(line);
    near(nm(A, p), 10, 0.05, line);
    near(bearing(A, p), 120, 0.2, line);
  }
  const [cross] = places('COORD_PBX:A:45:B:315');
  near(bearing(A, cross), 45, 0.2, 'the crossing, seen from the first point');
  near(bearing(B, cross), 315, 0.3, 'and from the second');
  near(bearing(B, places('COORD_CR:45:B:315')[0]), 315, 0.3, 'a course to a radial');
  const [met] = places('COORD_FD:90:B:5');
  near(nm(B, met), 5, 0.05, 'a course to a circle');
  assert.ok(met.lon < B.lon, 'the nearer side of it');

  const circle = places('COORD_CIRCLE:B:4:30');
  assert.equal(circle.length, 13);
  for (const p of circle) near(nm(B, p), 4, 0.03, 'a circle');
  const part = places('COORD_AF:B:4:10:350:>:030');
  near(bearing(B, part[0]), 350, 0.2, 'an arc begins');
  near(bearing(B, part.at(-1)!), 30, 0.2, 'and ends');
  assert.equal(part.length, 5);
  assert.equal(places('COORD_AF:B:4:10:350:<:030').length, 33, 'the other way round');

  const left = places('COORD_TURN:2:5:90:-90');
  near(nm(A, left[0]), 0, 0.01, 'a turn begins where the line is');
  near(left.at(-1)!.lat, 50 + 2 / 60, 0.001, 'and goes to the left');
  near(turned(left), 275, 1, 'by 90 degrees, less one step');
  assert.deepEqual([360, 1e9].map((by) => places(`COORD_TURN:2:5:90:${by}`).length), [73, 73], 'once around at most');
  // 180 kt can't turn at 3° a second with 25° of bank: 1.01 miles instead of 0.95.
  near(nm(places('COORD_TURN:180KTS:5:90:180')[0], places('COORD_TURN:180KTS:5:90:180').at(-1)!), 2.02, 0.01, 'a turn as fast as 180 kt');
  near(nm(places('COORD_TURN:120KTS:5:90:180')[0], places('COORD_TURN:120KTS:5:90:180').at(-1)!), 1.27, 0.01, 'and as fast as 120 kt');

  const direct = places('COORD_DF:270:R:1.5:5:B');
  assert.deepEqual(direct.at(-1), B);
  near(bearing(direct.at(-2)!, B), bearing(direct.at(-3)!, direct.at(-2)!), 4, 'the turn ends on the course to the point');
  assert.ok(direct[5].lat > A.lat, 'a right turn from the west goes over the north');
  assert.ok(places('COORD_DF:270:L:1.5:5:B')[5].lat < A.lat);
  assert.ok(places('COORD_DF:280:E:1.5:5:B')[5].lat > A.lat, 'the shorter way');
  for (const side of ['L', 'R', 'E']) near(pathLength([A, ...places(`COORD_DF:${bearing(A, B)}:${side}:1.5:5:B`)]) / 1852, nm(A, B), 0.01, 'straight ahead there is no turn');

  const holding = places('COORD_HM:B:090:R:4:1:10');
  near(nm(holding[0], B), 0, 0.01, 'a holding begins at its point');
  near(nm(holding.at(-1)!, B), 0, 0.01, 'and ends there');
  near(Math.min(...holding.map((p) => p.lat)), 50 - 2 / 60, 0.001, 'with right turns, the other leg is in the south');
  near(nm(holding.at(-2)!, B), 4, 0.02, 'and the leg to it is this long');
  near(nm(places('COORD_HM:B:090:L:1MIN:180KTS:10').at(-2)!, B), 3, 0.02, 'or as long as a minute takes');
});
