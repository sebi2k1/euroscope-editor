import type { LineDoc, LineId } from '../files/linedoc.ts';

/** One thing that a screen shows, such as `Regions:EDZZ Taxiways:polygon`. */
interface AsrItem {
  id: LineId;
  type: string;
  name: string;
  attr: string;
}

/** Bottom left and top right corner. */
export interface ScreenArea {
  lat1: number;
  lon1: number;
  lat2: number;
  lon2: number;
}

export interface AsrScreen {
  items: AsrItem[];
  displayType: string;
  /** False when `DisplayTypeNeedRadarContent:0` turns the sector file background off. */
  drawsSector: boolean;
  /** Clockwise turn of the picture in degrees. */
  rotation: number;
  area: ScreenArea | null;
  lines: { rotation: LineId | null; area: LineId | null };
  /** Values of `PLUGIN:Ground Radar plugin:` lines, and of those for TopSky. */
  groundRadar: Map<string, string>;
  topsky: Map<string, string>;
}

/** Item types and the lines that EuroScope writes for one item: one per part that is switched on. */
export const ITEM_ATTRS: Record<string, string[]> = {
  'ARTCC boundary': [''],
  'ARTCC high boundary': [''],
  'ARTCC low boundary': [''],
  Airports: ['symbol', 'name'],
  Fixes: ['symbol', 'name'],
  'Free Text': ['freetext'],
  Geo: [''],
  'High airways': ['line'],
  'Low airways': ['line'],
  NDBs: ['symbol', 'name'],
  Regions: ['polygon'],
  Runways: ['centerline'],
  Sids: [''],
  Stars: [''],
  VORs: ['symbol', 'name'],
};

export const GROUND_RADAR_DISPLAY = 'Ground Radar display';

export const itemKey = ({ type, name }: { type: string; name: string }): string => `${type}:${name}`;

export function parseAsr(doc: LineDoc): AsrScreen {
  const screen: AsrScreen = {
    items: [],
    displayType: '',
    drawsSector: true,
    rotation: 0,
    area: null,
    lines: { rotation: null, area: null },
    groundRadar: new Map(),
    topsky: new Map(),
  };
  for (const id of doc.order()) {
    const [, key, value] = /^\ufeff?([^:]*):(.*)$/.exec(doc.text(id)) ?? [];
    if (key === undefined) continue;
    if (key in ITEM_ATTRS) screen.items.push(...itemOf(id, key, value));
    else readSetting(screen, id, key, value.trim());
  }
  return screen;
}

function itemOf(id: LineId, type: string, value: string): AsrItem[] {
  const [, name, attr] = /^(.*):(.*)$/.exec(value) ?? [];
  return name === undefined ? [] : [{ id, type, name, attr: attr.trim() }];
}

function readSetting(screen: AsrScreen, id: LineId, key: string, value: string): void {
  switch (key) {
    case 'DisplayTypeName':
      screen.displayType = value;
      break;
    case 'DisplayTypeNeedRadarContent':
      screen.drawsSector = value !== '0';
      break;
    case 'DisplayRotation':
      screen.rotation = Number(value) || 0;
      screen.lines.rotation = id;
      break;
    case 'WINDOWAREA': {
      const corners = value.split(':').map(Number);
      const [lat1, lon1, lat2, lon2] = corners;
      if (corners.length === 4 && corners.every(Number.isFinite)) screen.area = { lat1, lon1, lat2, lon2 };
      screen.lines.area = id;
      break;
    }
    case 'PLUGIN': {
      const [, plugin, name, setting] = /^(Ground Radar|TopSky) plugin:([^:]+):(.*)$/.exec(value) ?? [];
      if (plugin) (plugin === 'TopSky' ? screen.topsky : screen.groundRadar).set(name, setting);
    }
  }
}
