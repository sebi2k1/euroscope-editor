import type { FunctionComponent } from 'preact';
import { RULES } from '../../core/findings.ts';
import { app, PANELS, type Panel } from '../app.ts';
import type { IconName } from '../icons.tsx';
import { ChangesPanel } from '../panels/ChangesPanel.tsx';
import { ChecksPanel } from '../panels/ChecksPanel.tsx';
import { EditPanel } from '../panels/edit/EditPanel.tsx';
import { ExitsPanel } from '../panels/ExitsPanel.tsx';
import { OsmPanel } from '../panels/osm/OsmPanel.tsx';
import { RoutePanel } from '../panels/RoutePanel.tsx';
import { SequencePanel } from '../panels/sequence/SequencePanel.tsx';
import { SetupPanel } from '../panels/setup/SetupPanel.tsx';
import { TrafficPanel } from '../panels/traffic/TrafficPanel.tsx';
import { Cell } from '../parts/buttons.tsx';
import { Window } from '../parts/windows.tsx';
import { tooClose } from '../traffic/playing.ts';

interface Badge {
  badge: number;
  badgeTone?: 'error' | 'warning';
}

interface Tab {
  icon: IconName;
  name: string;
  more: string;
  Content: FunctionComponent;
  /** How much there is to look at. */
  count?: () => Badge;
}

const TABS: Record<Panel, Tab> = {
  edit: { icon: 'edit', name: 'Edit', more: 'The selected object, or everything at the airport', Content: EditPanel },
  exits: { icon: 'exit', name: 'Exits', more: 'Runway exits in their order', Content: ExitsPanel },
  traffic: { icon: 'aircraft', name: 'Traffic', more: 'The selected aircraft, or all of them', Content: TrafficPanel },
  sequence: { icon: 'sequence', name: 'Sequence', more: 'Who lands and takes off when, and how far apart', Content: SequencePanel, count: () => ({ badge: tooClose(), badgeTone: 'warning' }) },
  setup: { icon: 'radar', name: 'Setup', more: 'Runways, controllers, routes, holdings and weather', Content: SetupPanel },
  checks: { icon: 'checks', name: 'Checks', more: 'Mistakes and how to fix them', Content: ChecksPanel, count: countProblems },
  route: { icon: 'route', name: 'Route', more: 'The shortest way from A to B', Content: RoutePanel },
  osm: { icon: 'osm', name: 'OSM', more: 'What OpenStreetMap has differently', Content: OsmPanel },
  changes: { icon: 'changes', name: 'Changes', more: 'Every changed line, to save or to export', Content: ChangesPanel, count: () => ({ badge: app.files.all.flatMap((f) => app.files.hunksOf(f)).length }) },
};

/** All that the checks find, except for mere notes. */
function countProblems(): Badge {
  const severities = app.checks.findings.map((f) => RULES[f.rule].severity).filter((severity) => severity !== 'info');
  return { badge: severities.length, badgeTone: severities.includes('error') ? 'error' : 'warning' };
}

/** The window on the right, with a tab for each of its panels. */
export function Details() {
  const { panel } = app;
  const { Content } = TABS[panel];
  const isThere = (p: Panel) => p !== 'osm' || app.osm.files.length > 0;
  return (
    <Window
      side="right"
      label="Details"
      tools={
        <div class="tabs" role="tablist">
          {PANELS[app.mode].filter(isThere).map((p) => {
            const { icon, name, more, count } = TABS[p];
            return <Cell key={p} tab icon={icon} caption={name} name={name} more={more} on={p === panel} {...count?.()} onClick={() => app.setPanel(p)} />;
          })}
        </div>
      }
    >
      <div class="body" role="tabpanel" key={panel}>
        <Content />
      </div>
    </Window>
  );
}
