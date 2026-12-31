import { app } from '../../app.ts';
import { NeedsLayout } from '../parts.tsx';
import { ManyPlanes } from './ManyPlanes.tsx';
import { NewArrival } from './NewArrival.tsx';
import { NewDeparture } from './NewDeparture.tsx';
import { Overview } from './Overview.tsx';
import { PlaneForm } from './PlaneForm.tsx';

/** The selected aircraft, or what a tool will add, or a list of all traffic. */
export function TrafficPanel() {
  const { planes } = app.selected;
  if (app.tool === 'departure') return <NewDeparture />;
  if (app.tool === 'arrival') return <NewArrival />;
  if (planes.length === 0) return <Overview />;
  return <NeedsLayout>{planes.length > 1 ? <ManyPlanes planes={planes} /> : <PlaneForm key={planes[0].id} plane={planes[0]} />}</NeedsLayout>;
}
