import type { LatLon } from '../../../core/geo/coords.ts';
import { formatPosition, parsePosition } from '../../../core/geo/notation.ts';
import type { Vertex } from '../../../core/sector/ese.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { Entry } from '../../parts/Entry.tsx';
import { FirstOf, lights, Section } from '../../parts/lists.tsx';

/** With more points than this, the list begins closed. */
const FEW = 8;

/** The points of the selected object, to mark one or to type its position. */
export function Points({ title = 'Points', pts, vertex }: { title?: string; pts: readonly Vertex[]; vertex: number | null }) {
  return (
    <Section title={title} count={pts.length} open={vertex !== null || pts.length <= FEW}>
      <ol class="points">
        <FirstOf items={pts} most={400} row={(point, i) => <PointRow key={point.line} index={i} point={point} isMarked={i === vertex} />} />
      </ol>
    </Section>
  );
}

function PointRow({ index, point, isMarked }: { index: number; point: Vertex; isMarked: boolean }) {
  const number = index + 1;
  const move = (text: string) => {
    const to = readPosition(text);
    if (to) actions.movePoint(actions.placesAt(point), to, null);
  };
  return (
    <li class={isMarked ? 'on' : undefined} {...lights(() => [[point]])}>
      <button type="button" onClick={() => actions.markPoint(index)} aria-pressed={isMarked} aria-label={`Mark point ${number}`}>
        {number}
      </button>
      <Entry label={`Position of point ${number}`} value={formatPosition(point)} onCommit={move} />
    </li>
  );
}

/** Null if the text is no position. Then it also says what one looks like. */
export function readPosition(text: string): LatLon | null {
  const position = parsePosition(text);
  if (!position) app.say('Not a position. Use N055.12.07.300 E005.25.12.381 or 55.20203 5.42011.', 'error');
  return position;
}
