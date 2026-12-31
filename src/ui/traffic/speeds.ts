import { builtIn, type Speeds, type Table } from '../../core/scenario/performance.ts';
import { typeOf, type Plane } from '../../core/scenario/scenario.ts';
import * as playback from '../../core/simulation/playback.ts';
import { app } from '../app.ts';
import { baseName } from '../disk/found.ts';

/** How fast the types of the chosen scenario fly. */

/** The tables of speeds, the one that counts first in front. */
export const speedTables = (): Table[] => [app.scenarios.traffic!.performance, ...(app.tables.speeds ? [app.tables.speeds.table] : []), builtIn()];
/** The file that a table is from. The scenario's own has none. */
export const fileOf = (table: Table): string | undefined => (table === app.scenarios.traffic!.performance ? undefined : table === app.tables.speeds?.table ? baseName(app.tables.speeds.path) : 'VATSIM’s public table');
export const flownType = (p: Plane): string => typeOf(p).toUpperCase();
export const speedsOf = (p: Plane): Speeds => playback.speedsOf(p, speedTables());
