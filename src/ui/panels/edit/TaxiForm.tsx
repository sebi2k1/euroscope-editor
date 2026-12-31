import { pathLength } from '../../../core/geo/path.ts';
import { inOrder } from '../../../core/lists.ts';
import { blockLines, type TaxiValues } from '../../../core/sector/edit.ts';
import { purposeOf, type Taxi } from '../../../core/sector/ese.ts';
import { pieceTitle } from '../../../core/sector/names.ts';
import { endOf, piecesAt, type Side } from '../../../core/sector/network.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { metres, plural } from '../../format.ts';
import { Icon } from '../../icons.tsx';
import { Cell } from '../../parts/buttons.tsx';
import { Field, TextField } from '../../parts/fields.tsx';
import { tip } from '../../parts/tip.tsx';
import { DeleteCell, Heading, Source } from '../parts.tsx';
import { PieceButton } from './pieces.tsx';
import { Points } from './Points.tsx';
import { ReverseCell } from './ReverseCell.tsx';
import { UsageField } from './UsageField.tsx';

export function TaxiForm({ piece, vertex }: { piece: Taxi; vertex: number | null }) {
  const isInner = vertex !== null && vertex > 0 && vertex < piece.pts.length - 1;
  return (
    <>
      <Heading line={purposeOf(piece)} title={pieceTitle(piece)}>
        Taxiway · {metres(pathLength(piece.pts))} · {plural(piece.pts.length, 'point')}
      </Heading>
      <div class="cells">
        <Cell icon="split" caption="Split" name="Split at the marked point" off={!isInner && 'Mark a point between the ends first'} onClick={actions.splitSelected} />
        <ReverseCell more="The end name then belongs to the other end" />
        <DeleteCell />
      </div>
      <Unconnected piece={piece} />
      <Values piece={piece} />
      <Points pts={piece.pts} vertex={vertex} />
      <Source doc={app.files.ese!.doc} lines={blockLines(app.files.ese!.doc, piece.id)} />
    </>
  );
}

function Unconnected({ piece }: { piece: Taxi }) {
  const island = app.airports.here?.network.island.get(piece) ?? 0;
  if (island === 0) return null;
  return (
    <p class="note warn">
      <Icon name="warning" /> <span>Not connected to the main network</span>
    </p>
  );
}

function Values({ piece }: { piece: Taxi }) {
  const set = (change: Partial<TaxiValues>) => actions.setTaxis([piece], change);
  const names = inOrder(app.airports.here?.network.taxis.map((t) => t.name) ?? []);
  return (
    <div class="form">
      <TextField caption="Name" label="Name" focus value={piece.name} options={names} onCommit={(name) => set({ name })} />
      <TextField
        caption="End"
        label="End point name"
        more="Stand, holding point, line-up or backtrack position at the last point, where the arrow is"
        value={piece.end}
        placeholder="None"
        onCommit={(end) => set({ end })}
      />
      <TextField caption="Speed" label="Maximum speed (kt)" unit="kt" value={piece.speed} onCommit={(speed) => set({ speed })} />
      <UsageField value={piece.flag} onChange={(flag) => set({ flag })} />
      <Field caption="Joins" label="Connected pieces">
        <Neighbours piece={piece} side={0} />
        <Neighbours piece={piece} side={1} />
      </Field>
    </div>
  );
}

/** What else meets at one end of a piece. */
function Neighbours({ piece, side }: { piece: Taxi; side: Side }) {
  const network = app.airports.here?.network;
  if (!network || piece.pts.length < 2) return null;
  const isLast = side === 1;
  const others = piecesAt(network, endOf(piece, side)).filter((p) => p !== piece);
  return (
    <span class="joins" {...tip(isLast ? 'At the last point' : 'At the first point')}>
      <i class={isLast ? 'last' : 'first'} />
      {others.length === 0 && <span class="hint">{(isLast && piece.end) || 'nothing'}</span>}
      {others.map((p) => (
        <PieceButton key={p.id} piece={p} />
      ))}
    </span>
  );
}
