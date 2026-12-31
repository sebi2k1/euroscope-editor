import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import type { PluginMap, PluginMaps } from '../../../core/plugins/maps.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { folderOf } from '../../disk/found.ts';
import { Icon, type IconName } from '../../icons.tsx';
import { Branch, Check, FirstOf } from '../../parts/lists.tsx';
import { tip } from '../../parts/tip.tsx';
import type { PluginLayer } from '../../state/plugin.ts';

export function GroundRadar({ query }: { query: string }) {
  const { files, groundRadar } = app;
  if (!groundRadar.maps) return null;
  const maps = groundRadar.listed(app.layers.everywhere);
  const airport = app.screens.content?.groundRadar.get('GroundMode') || app.airports.code;
  const needsSct = !files.sct && [...groundRadar.shown.values()].flat().some((shape) => shape.t === 'sector');
  const sources = files.allRadarMaps.map((file) => ({ path: file.path, folder: folderOf(file), isUsed: file === files.radarMaps, use: () => actions.useGroundRadar(file) }));
  return (
    <Plugin
      title="Ground Radar"
      icon="radar"
      more="View only. The German packages generate GRpluginMaps.txt from other files, so edits would be lost."
      layer={groundRadar}
      listed={maps}
      sources={groundRadar.own === undefined ? sources : []}
      query={query}
    >
      {maps.length === 0 && <p class="hint">No maps for {airport ?? 'this place'}</p>}
      {needsSct && <p class="hint">Some of these need the .sct file</p>}
    </Plugin>
  );
}

/** Control zones, extended centrelines and more. */
export function TopSky({ query }: { query: string }) {
  const { topsky } = app;
  const { code } = app.airports;
  if (!topsky.maps) return null;
  const maps = topsky.listed(app.layers.everywhere);
  const ofAirport = maps.find((map) => code !== null && map.folder.includes(code));
  const { all, inUse, own } = topsky.folders;
  const sources = own === undefined ? all.map((path) => ({ path, folder: path, isUsed: path === inUse, use: () => void topsky.folders.use(path) })) : [];
  return (
    <Plugin
      title="TopSky"
      icon="centreline"
      more="Control zone, extended centrelines and more. View only. What you switch stays that way on every screen."
      layer={topsky}
      listed={maps}
      sources={sources}
      query={query}
      first={ofAirport && titleOfFolder(ofAirport)}
      isUnfolded={app.mode === 'traffic'}
    >
      {maps.length === 0 && <p class="hint">No maps near {code ?? 'this place'}</p>}
    </Plugin>
  );
}

const MOST_ROWS = 250;

const titleOfFolder = ({ folder }: PluginMap): string => folder.replace(/^\|$/, '').replaceAll('|', ' / ') || 'Other';

interface PluginProps {
  title: string;
  icon: IconName;
  more: string;
  layer: PluginLayer;
  listed: readonly PluginMap[];
  /** Where its maps can come from, if the profile leaves a choice. */
  sources: readonly Source[];
  query: string;
  /** The folder that comes first, and whether it begins open. */
  first?: string;
  isUnfolded?: boolean;
  children: ComponentChildren;
}

/** The maps that a plugin draws, by the folders that it lists them in. */
function Plugin({ title, icon, more, layer, listed, sources, query, first, isUnfolded, children }: PluginProps) {
  /** The folder that was opened by hand, or an empty text after it was closed. */
  const [opened, setOpened] = useState<string>();
  const found = listed.filter((map) => map.name.toLowerCase().includes(query));
  if (found.length === 0 && query !== '') return null;
  const open = opened ?? (isUnfolded ? first : undefined);
  const folders = [...Map.groupBy(found, titleOfFolder)].sort(([a], [b]) => Number(b === first) - Number(a === first));
  return (
    <section class="radar">
      <h3 {...tip(`${title} maps`, more)}>
        <Icon name={icon} /> {title} <Icon name="lock" />
      </h3>
      <SourcePicker title={title} sources={sources} />
      {children}
      {folders.map(([folder, maps]) => (
        <Branch
          key={folder}
          label={folder}
          open={open === folder || query !== ''}
          onToggle={() => setOpened(open === folder ? '' : folder)}
          head={<Switch name={folder} maps={maps} layer={layer} count={maps.length} />}
        >
          <FirstOf
            items={maps}
            most={MOST_ROWS}
            hint=", use the search"
            row={(map, i) => (
              <li key={i}>
                <Switch name={map.name} maps={[map]} layer={layer} />
              </li>
            )}
          />
        </Branch>
      ))}
      <Skipped kinds={layer.maps!.skipped} />
    </section>
  );
}

function Switch({ name, maps, layer, count }: { name: string; maps: readonly PluginMap[]; layer: PluginLayer; count?: number }) {
  const on = maps.filter((map) => layer.shown.has(map)).length;
  return <Check label={name} on={on} of={maps.length} count={count} onChange={(isOn) => actions.switchMaps(layer, maps, isOn)} />;
}

interface Source {
  path: string;
  folder: string;
  isUsed: boolean;
  use: () => void;
}

function SourcePicker({ title, sources }: { title: string; sources: readonly Source[] }) {
  if (sources.length < 2) return null;
  return (
    <select aria-label={`${title} map file`} value={sources.find((s) => s.isUsed)?.path} onChange={(e) => sources.find((s) => s.path === e.currentTarget.value)!.use()}>
      {sources.map(({ path, folder, isUsed }) => (
        <option key={path} value={path} selected={isUsed}>
          {folder.split('/').at(-1) || path}
        </option>
      ))}
    </select>
  );
}

function Skipped({ kinds }: { kinds: PluginMaps['skipped'] }) {
  const count = [...kinds.values()].reduce((a, b) => a + b, 0);
  if (count === 0) return null;
  return (
    <p class="hint" {...tip('Not drawn by this app', [...kinds].map(([what, n]) => `${n} × ${what}`).join(', '))}>
      {count} {count === 1 ? 'item' : 'items'} not drawn
    </p>
  );
}
