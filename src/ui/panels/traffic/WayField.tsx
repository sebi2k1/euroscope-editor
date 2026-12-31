import type { ArrivalRoute } from '../../../core/traffic/arrival-routes.ts';
import { Field } from '../../parts/fields.tsx';
import { wayKey, waysIn } from '../../traffic/ways.ts';

const GROUPS: readonly (readonly [title: string, isIn: (way: ArrivalRoute) => boolean])[] = [
  ['In this scenario', (way) => way.flights.length > 0],
  ['STARs', (way) => way.flights.length === 0 && way.star !== undefined],
  ['Final only', (way) => way.flights.length === 0 && way.star === undefined],
];

/** The ways in: what arrivals of this scenario fly, then the STARs of the .ese file, then a plain final. */
export function WayField({ value, onChange }: { value: ArrivalRoute | undefined; onChange: (way: ArrivalRoute) => void }) {
  const ways = waysIn();
  return (
    <Field caption="STAR" label="STAR and runway" more="From the .ese file. The routes change with it.">
      <select aria-label="STAR and runway" value={value ? wayKey(value) : ''} onChange={(e) => onChange(ways.find((way) => wayKey(way) === e.currentTarget.value)!)}>
        {!value && (
          <option value="" selected>
            –
          </option>
        )}
        {GROUPS.map(([title, isIn]) => ways.some(isIn) && <WayGroup key={title} title={title} ways={ways.filter(isIn)} value={value} />)}
      </select>
    </Field>
  );
}

const WayGroup = ({ title, ways, value }: { title: string; ways: readonly ArrivalRoute[]; value: ArrivalRoute | undefined }) => (
  <optgroup label={title}>
    {ways.map((way) => (
      <option key={wayKey(way)} value={wayKey(way)} selected={way === value}>
        {nameOf(way)} · {way.runway}
        {way.flights.length > 0 && ` (${way.flights.length})`}
      </option>
    ))}
  </optgroup>
);

const nameOf = ({ star, route }: ArrivalRoute): string => star?.name ?? (route.length === 1 ? 'Final' : route[0].name);
