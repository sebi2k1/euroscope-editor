import { formatPosition } from '../../core/geo/notation.ts';
import { app } from '../app.ts';
import { Icon } from '../icons.tsx';
import { tip } from '../parts/tip.tsx';
import { useUpdates } from '../parts/updates.ts';
import { TOOLS } from '../tools.ts';
import { hint } from './hint.ts';

/** The line at the bottom. */
export function Status() {
  useUpdates((update) => app.pointer.onChange(update));
  useUpdates((update) => app.onDraw(update));
  const { at, hover } = app.pointer;
  const { rotation } = app.view;
  return (
    <footer class="status">
      <Icon name={TOOLS[app.mode].find((t) => t.tool === app.tool)!.icon} />
      <span class="hover">{hover || hint()}</span>
      {rotation !== 0 && (
        <span {...tip('Rotation')}>
          <Icon name="rotate" /> {Number(rotation.toFixed(1))}°
        </span>
      )}
      <span class="at">{at && formatPosition(at)}</span>
      <Scale />
    </footer>
  );
}

const LENGTHS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000, 50_000, 100_000, 200_000];
const SHORTEST_PX = 60;

/** A line for the first of the lengths that is long enough to see. */
function Scale() {
  const metresPerPixel = app.view.metresPerPixel();
  const length = LENGTHS.find((m) => m / metresPerPixel > SHORTEST_PX) ?? LENGTHS[LENGTHS.length - 1];
  return (
    <span class="scale">
      <i style={{ width: `${length / metresPerPixel}px` }} />
      {length < 1000 ? `${length} m` : `${length / 1000} km`}
    </span>
  );
}
