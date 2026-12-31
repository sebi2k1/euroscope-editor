import type { Tool } from './app.ts';
import type { IconName } from './icons.tsx';

/** The tools of the bar with their keys, for the ground and for the traffic of a scenario. */

export interface ToolInfo {
  tool: Tool;
  icon: IconName;
  caption: string;
  name: string;
  more?: string;
  key: string;
}

const SELECT: ToolInfo = { tool: 'select', icon: 'select', caption: 'Select', name: 'Select and move', key: 'V' };
const MEASURE: ToolInfo = { tool: 'measure', icon: 'measure', caption: 'Dist', name: 'Measure a distance', key: 'M' };

export const TOOLS: Record<'ground' | 'traffic', readonly ToolInfo[]> = {
  ground: [
    SELECT,
    { tool: 'taxi', icon: 'taxi', caption: 'Taxi', name: 'Draw a taxiway', more: 'Joins the network where it starts and ends', key: 'T' },
    { tool: 'exit', icon: 'exit', caption: 'Exit', name: 'Draw a runway exit', more: 'From the centreline to the end of a taxiway', key: 'E' },
    { tool: 'area', icon: 'region', caption: 'Region', name: 'Draw a region', key: 'R' },
    { tool: 'line', icon: 'line', caption: 'Line', name: 'Draw geo lines', key: 'L' },
    { tool: 'label', icon: 'text', caption: 'Text', name: 'Place a free text', key: 'X' },
    MEASURE,
  ],
  traffic: [
    SELECT,
    { tool: 'departure', icon: 'departure', caption: 'Dep', name: 'Add a departure', more: 'At a stand, with a SID', key: 'D' },
    { tool: 'arrival', icon: 'arrival', caption: 'Arr', name: 'Add an arrival', more: 'On a STAR, on final or on the runway', key: 'A' },
    MEASURE,
  ],
};
