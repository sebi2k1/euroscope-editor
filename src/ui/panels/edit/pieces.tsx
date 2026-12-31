import { purposeOf, type Piece } from '../../../core/sector/ese.ts';
import { pieceTitle } from '../../../core/sector/names.ts';
import * as actions from '../../actions.ts';
import { Icon, type IconName } from '../../icons.tsx';
import { lights } from '../../parts/lists.tsx';

/** Pieces of the ground network in a list. */

/** By the usage flag. */
const USED_BY: Record<string, IconName[]> = { 1: ['aircraft'], 2: ['vehicle'], 3: ['aircraft', 'vehicle'] };

export const Columns = () => (
  <div class="columns" aria-hidden="true">
    <span>Name</span>
    <span>End</span>
    <span>kt</span>
    <span>Use</span>
  </div>
);

export function PieceRow({ piece: p }: { piece: Piece }) {
  const flag = p.kind === 'taxi' && p.flag !== null ? String(p.flag) : '';
  return (
    <li>
      <button type="button" onClick={() => actions.showPieces([p.id])} {...lights(() => [p.pts])}>
        <span>
          <i class={`line ${purposeOf(p)}`} />
          {p.name || '–'}
        </span>
        <span>{p.kind === 'taxi' ? p.end : `${p.runway} ${p.side}`}</span>
        <span>{p.speed}</span>
        <span>{USED_BY[flag]?.map((icon) => <Icon key={icon} name={icon} />) ?? flag}</span>
      </button>
    </li>
  );
}

/** A piece as a button, among those that meet at a point. */
export const PieceButton = ({ piece: p }: { piece: Piece }) => (
  <button type="button" aria-label={p.kind === 'exit' ? `Exit ${pieceTitle(p)}` : pieceTitle(p)} onClick={() => actions.showPieces([p.id])} {...lights(() => [p.pts])}>
    <i class={`line ${purposeOf(p)}`} />
    {p.name || pieceTitle(p)}
  </button>
);
