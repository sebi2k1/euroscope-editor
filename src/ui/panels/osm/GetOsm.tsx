import { areaOf, overpassUrl } from '../../../core/osm/request.ts';
import type { Airport } from '../../../core/sector/airports.ts';
import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { Icon, type IconName } from '../../icons.tsx';
import { Cell } from '../../parts/buttons.tsx';
import { tip } from '../../parts/tip.tsx';

/** Gets the data of the airport. If the server doesn't answer, links lead to a file with it. */
export function GetOsm() {
  const { here } = app.airports;
  if (!here) return null;
  const asked = app.osm.asked.get(here.code);
  return (
    <>
      <div class="cells">
        <Cell
          icon="download"
          caption={`Get ${here.code}`}
          name={`Get ${here.code} from OpenStreetMap`}
          more="Asks overpass.private.coffee for this place. Nothing of yours is sent."
          busy={asked === 'waiting' && 'On its way. This can take half a minute.'}
          onClick={() => void actions.getOsm()}
        />
        {asked === 'failed' && <OtherWays airport={here} />}
      </div>
      {asked === 'failed' && <p class="hint">Or drop the file here</p>}
    </>
  );
}

const OtherWays = ({ airport }: { airport: Airport }) => (
  <>
    <Away icon="file" caption="File" name={`Download ${airport.code} as a file`} more="From overpass.private.coffee" href={overpassUrl(areaOf(airport))} />
    <Away
      icon="osm"
      caption="Export"
      name="Export page of openstreetmap.org"
      more="Choose the area, then Export"
      href={`https://www.openstreetmap.org/export#map=15/${airport.lat.toFixed(4)}/${airport.lon.toFixed(4)}`}
    />
  </>
);

/** Looks like a button of the app, but leads to another page. */
const Away = ({ icon, caption, name, more, href }: { icon: IconName; caption: string; name: string; more: string; href: string }) => (
  <a class="cell" href={href} target="_blank" rel="noreferrer noopener" aria-label={name} {...tip(name, more)}>
    <Icon name={icon} />
    <span class="caption">{caption}</span>
  </a>
);
