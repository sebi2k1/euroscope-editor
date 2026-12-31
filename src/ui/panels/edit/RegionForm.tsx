import { neighbourInOrder, regionLines, setRegionColor } from '../../../core/sector/edit.ts';
import type { Region } from '../../../core/sector/sct.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { plural } from '../../format.ts';
import { Cell } from '../../parts/buttons.tsx';
import { Field, TextField } from '../../parts/fields.tsx';
import { DeleteCell, Heading, Source } from '../parts.tsx';
import { ColorField } from './ColorField.tsx';
import { Points } from './Points.tsx';

export function RegionForm({ region, vertex }: { region: Region; vertex: number | null }) {
  const { doc } = app.files.sct!;
  const recolor = (color: string) => app.edit('Change colour', (tx) => setRegionColor(tx, doc, region, color));
  return (
    <>
      <Heading icon="region" title={region.name}>
        Region · {plural(region.pts.length, 'corner')}
      </Heading>
      <div class="cells">
        <DeleteCell />
      </div>
      <div class="form">
        <TextField
          caption="Name"
          label="Name"
          more="Screens switch regions on and off by this name"
          focus
          value={region.name}
          options={app.layers.namesNear('Regions')}
          onCommit={(name) => actions.renameRegion(region, name)}
        />
        <ColorField value={region.color} onChange={recolor} />
        <OrderField region={region} />
      </div>
      <Points title="Corners" pts={region.pts} vertex={vertex} />
      <Source doc={doc} lines={regionLines(doc, region)} />
    </>
  );
}

function OrderField({ region }: { region: Region }) {
  const { doc, model } = app.files.sct!;
  const isAlone = (later: boolean) => !neighbourInOrder(doc, region, later, model.regions) && 'Nothing touches it there';
  return (
    <Field caption="Order" label="Drawing order" more="Later regions cover earlier ones">
      <span>
        {model.regions.indexOf(region) + 1} of {model.regions.length}
      </span>
      <Cell icon="up" name="Draw later, on top" more="Past the next region that touches it" off={isAlone(true)} onClick={() => actions.moveRegion(region, true)} />
      <Cell icon="down" name="Draw earlier, below" more="Past the next region that touches it" off={isAlone(false)} onClick={() => actions.moveRegion(region, false)} />
    </Field>
  );
}
