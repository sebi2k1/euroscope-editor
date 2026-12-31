import { bearing, distance } from '../../../core/geo/coords.ts';
import type { Runway } from '../../../core/sector/sct.ts';
import { app } from '../../app.ts';
import { heading, metres } from '../../format.ts';
import { Heading, Source } from '../parts.tsx';

export function RunwayInfo({ runway }: { runway: Runway }) {
  const [a, b] = runway.ends;
  return (
    <>
      <Heading icon="lock" title={runway.label}>
        Runway · {metres(distance(a, b))} · {heading(bearing(a, b))}° true from {a.name}
      </Heading>
      <p class="hint">View only. Runways come with the sector data.</p>
      <Source doc={app.files.sct!.doc} lines={[runway.id]} />
    </>
  );
}
