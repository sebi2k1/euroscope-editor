import { inOrder } from '../../../core/lists.ts';
import type { Difference } from '../../../core/osm/difference.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { metres } from '../../format.ts';
import { Icon, type IconName } from '../../icons.tsx';
import { OSM_KINDS, SIGNS } from '../../osm-kinds.ts';
import { FirstOf, lights, Section } from '../../parts/lists.tsx';
import { tip } from '../../parts/tip.tsx';
import { GetOsm } from './GetOsm.tsx';

const GROUPS: readonly { kind: Difference['kind']; title: string; why: string }[] = [
  { kind: 'missing', title: 'Only in OpenStreetMap', why: 'Added pieces are joined to the network and named like their neighbours.' },
  { kind: 'moved', title: 'Elsewhere', why: 'The stand of this name is in another place there.' },
  { kind: 'renamed', title: 'Other name', why: 'The same place has this name there.' },
  { kind: 'extra', title: 'Only in the network', why: 'Closed, or not yet drawn there.' },
];

/** Where OpenStreetMap and the ground network differ, to go through one by one. */
export function OsmPanel() {
  const { items, date } = app.osm.data;
  if (items.length === 0) {
    return (
      <>
        <p class="hint first">No OpenStreetMap data of {app.airports.code ?? 'this place'} is open.</p>
        <GetOsm />
      </>
    );
  }
  if (!app.files.ese) return <p class="hint first">Comparing needs an .ese file.</p>;
  const all = Map.groupBy(app.osm.differences, (d) => d.kind);
  return (
    <>
      <p class="hint first">OpenStreetMap{date && ` of ${date}`} and the ground network. Either one can be wrong.</p>
      {all.size === 0 && (
        <p class="empty good">
          <Icon name="checks" /> Nothing differs
        </p>
      )}
      {GROUPS.map(({ kind, title, why }) => all.has(kind) && <Group key={kind} kind={kind} title={title} why={why} list={all.get(kind)!} />)}
    </>
  );
}

function Group({ kind, title, why, list }: { kind: Difference['kind']; title: string; why: string; list: readonly Difference[] }) {
  return (
    <Section title={title} icon={SIGNS[kind]} count={list.length} open={list.length < 30}>
      <p class="hint">{why}</p>
      <ul class="findings">
        <FirstOf items={list} most={100} row={(d) => <Row key={`${d.what} ${d.name} ${d.paths[0][0].lat} ${d.paths[0][0].lon}`} difference={d} />} />
      </ul>
      {kind === 'missing' && list.length > 1 && (
        <button type="button" class="fix all" onClick={() => actions.addToNetwork(list.flatMap((d) => d.items))}>
          <Icon name="add" /> Add all {list.length}
        </button>
      )}
    </Section>
  );
}

function Row({ difference: d }: { difference: Difference }) {
  const { one, icon } = OSM_KINDS[d.what];
  const newNames = inOrder(d.names?.values() ?? []).join(', ');
  const show = () => (d.kind === 'missing' ? actions.showOsm(d.items) : actions.showPieces(d.pieces.map((p) => p.id)));
  const remedy = remedyFor(d);
  return (
    <li>
      <button type="button" class="finding" onClick={show} {...lights(() => d.paths)}>
        <span class="mark" {...tip(one)}>
          <Icon name={icon} />
          <span class="sr">{one} </span>
        </span>
        <span class="which">
          {d.name || 'No name'}
          {newNames && ` → ${newNames}`}
        </span>
        {d.metres !== undefined && <span class="count">{metres(d.metres)}</span>}
      </button>
      {remedy && (
        <button type="button" class="fix" onClick={remedy.run}>
          <Icon name={remedy.icon} /> {remedy.word}
        </button>
      )}
    </li>
  );
}

interface Remedy {
  icon: IconName;
  word: string;
  run: () => void;
}

function remedyFor(d: Difference): Remedy | null {
  if (d.kind === 'missing') return { icon: 'add', word: 'Add', run: () => actions.addToNetwork(d.items) };
  if (d.kind === 'renamed') return { icon: 'fix', word: 'Rename', run: () => actions.renameLike(d) };
  // With two ways in, they can't both be the one line there.
  const isMovable = d.kind === 'moved' && d.pieces.length === 1 && d.items.length === 1;
  return isMovable ? { icon: 'move', word: 'Move', run: () => actions.moveLike(d) } : null;
}
