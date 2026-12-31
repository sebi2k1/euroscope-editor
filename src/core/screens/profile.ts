import type { LineDoc } from '../files/linedoc.ts';

/**
 * A EuroScope profile (.prf). It says which files belong together, for example the symbology and the Ground Radar plugin
 * for the night. Paths are kept as the file has them.
 */
export interface Profile {
  symbology: string;
  /** The folders of the plugins Ground Radar and TopSky, which hold the maps that they draw. */
  groundRadar: string;
  topsky: string;
  /** How fast aircraft types fly in the simulator. */
  performance: string;
  /** Screens on F1 and a digit. */
  fastKeys: Map<number, string>;
}

export function parseProfile(doc: LineDoc): Profile {
  const profile: Profile = { symbology: '', groundRadar: '', topsky: '', performance: '', fastKeys: new Map() };
  for (const id of doc.order()) {
    const [group, key, value] = doc.text(id).split('\t').map((s) => s.trim());
    if (!value) continue;
    if (group === 'ASRFastKeys' && /^\d$/.test(key)) profile.fastKeys.set(Number(key), value);
    else if (group === 'Settings' && key === 'SettingsfileSYMBOLOGY') profile.symbology = value;
    else if (group === 'Settings' && key === 'performance') profile.performance = value;
    else if (group === 'Plugins') readPlugin(profile, value);
  }
  return profile;
}

function readPlugin(profile: Profile, path: string): void {
  const [, folder, name] = /^(.*)[\\/](GRplugin|TopSky)[^\\/]*\.dll$/i.exec(path) ?? [];
  if (name) profile[name.toLowerCase() === 'topsky' ? 'topsky' : 'groundRadar'] = folder;
}

const stepsOf = (path: string): string[] => path.toLowerCase().split(/[\\/]+/).filter((s) => s !== '' && s !== '.');

/**
 * The file or folder that a profile means. Its paths start at the folder of EuroScope, and people open that folder, one
 * inside it or one around it. So the longer of the two paths has to end in the other one.
 */
export function findByPath<T>(items: readonly T[], pathOf: (item: T) => string, wanted: string): T | undefined {
  const want = stepsOf(wanted);
  return items.find((item) => {
    const have = stepsOf(pathOf(item));
    const shared = Math.min(have.length, want.length);
    return shared > 0 && have.slice(-shared).join('/') === want.slice(-shared).join('/');
  });
}
