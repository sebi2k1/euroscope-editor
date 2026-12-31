import { pathLength } from '../../../core/geo/path.ts';
import type { OsmItem } from '../../../core/osm/items.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { metres } from '../../format.ts';
import { OSM_KINDS } from '../../osm-kinds.ts';
import { Cell } from '../../parts/buttons.tsx';
import { Section } from '../../parts/lists.tsx';
import { Heading } from '../parts.tsx';

/** What OpenStreetMap says about the selected objects, and what can be made of them. */
export function OsmForm({ items }: { items: readonly OsmItem[] }) {
  const [item, another] = items;
  return (
    <>
      {another ? (
        <Heading icon="osm" title={`${items.length} objects`}>
          OpenStreetMap
        </Heading>
      ) : (
        <Title item={item} />
      )}
      <p class="hint">Add as</p>
      <Takeover items={items} />
      {!another && <Tags item={item} />}
    </>
  );
}

function Title({ item: { kind, ref, pts, closed } }: { item: OsmItem }) {
  const { one } = OSM_KINDS[kind];
  return (
    <Heading icon="osm" title={ref || one}>
      OpenStreetMap · {one}
      {!closed && pts.length > 1 && ` · ${metres(pathLength(pts))}`}
    </Heading>
  );
}

const NEEDS_ESE = 'Needs an .ese file';
const NEEDS_SCT = 'Needs an .sct file';

/** Each button takes the objects that it can use. */
function Takeover({ items }: { items: readonly OsmItem[] }) {
  const { ese, sct } = app.files;
  const forNetwork = items.filter((i) => i.kind === 'taxiway' || i.kind === 'stand' || i.kind === 'holding');
  const isNameless = forNetwork.every((i) => i.kind === 'stand' && i.ref === '');
  const [areas, lines, named] = [items.filter((i) => i.closed), items.filter((i) => i.pts.length > 1), items.filter((i) => i.ref !== '')];
  return (
    <div class="cells">
      <Cell
        icon="network"
        caption="Network"
        name="Add to the ground network"
        more="Joined to it and named like its neighbours"
        off={(!ese && NEEDS_ESE) || (forNetwork.length === 0 && 'Only taxiways, stands and holding points') || (isNameless && 'A stand needs a name')}
        onClick={() => actions.addToNetwork(forNetwork)}
      />
      <Cell icon="region" caption="Region" name="Add as region" more="Name and colour of the region tool" off={(!sct && NEEDS_SCT) || (areas.length === 0 && 'Only areas')} onClick={() => actions.addToMap(areas, 'region')} />
      <Cell icon="line" caption="Lines" name="Add as geo lines" more="Group and colour of the line tool" off={(!sct && NEEDS_SCT) || (lines.length === 0 && 'It is a single point')} onClick={() => actions.addToMap(lines, 'lines')} />
      <Cell icon="text" caption="Text" name="Add its name as free text" more="Group of the text tool" off={(!ese && NEEDS_ESE) || (named.length === 0 && 'It has no name')} onClick={() => actions.addToMap(named, 'labels')} />
    </div>
  );
}

/** Its page there, if the file says which object it is. */
const pageOf = ({ id }: OsmItem): string | undefined => /^(node|way|relation)\/\d+/.exec(id)?.[0];

function Tags({ item }: { item: OsmItem }) {
  const page = pageOf(item);
  return (
    <>
      <Section title="Tags" count={item.tags.size} open={false}>
        <dl class="tags">
          {[...item.tags].map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </Section>
      {page && (
        <p class="hint">
          <a class="link" href={`https://www.openstreetmap.org/${page}`} target="_blank" rel="noreferrer noopener">
            {page} on openstreetmap.org
          </a>
        </p>
      )}
    </>
  );
}
