import type { Area } from '../core/geo/area.ts';
import type { OsmFileData } from '../core/osm/objects.ts';
import { isOsm, parseOsm } from '../core/osm/read.ts';
import { overpassUrl } from '../core/osm/request.ts';

/** The only place where the page asks a server for something. The content policy in `scripts/build.ts` allows no other. */

/** Its message is a whole sentence. */
export class NoAnswer extends Error {}

interface Answer {
  status: number;
  text: string;
  /** Seconds after which a busy server wants to be asked again, or 0 if it doesn't say. */
  wait: number;
}

async function ask(address: string): Promise<Answer> {
  try {
    const answer = await fetch(address, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(90_000) });
    return { status: answer.status, text: await answer.text(), wait: Number(answer.headers.get('retry-after')) || 0 };
  } catch {
    return { status: 0, text: '', wait: 0 };
  }
}

/** For so many seconds one click goes on asking a busy server. It took up to eight refusals to get the data of an airport. */
const PATIENCE = 180;

/** Asks for the data of an area. `onBusy` gets the seconds until it asks again. Throws a message for people. */
export async function askOverpass(area: Area, onBusy: (seconds: number) => void): Promise<OsmFileData> {
  const address = overpassUrl(area);
  const start = performance.now();
  const since = (moment: number) => (performance.now() - moment) / 1000;
  for (let failed = false; ; ) {
    const asked = performance.now();
    const { status, text, wait } = await ask(address);
    if (status === 200 && isOsm(text)) return parseOsm(text);
    if ([429, 503, 504].includes(status)) {
      // At busy times it often does, and says when to come back. Without that it is left alone.
      if (wait <= 0 || since(start) + wait > PATIENCE) throw new NoAnswer('OpenStreetMap’s server is busy. Try again in a minute.');
      onBusy(wait);
      await new Promise((done) => setTimeout(done, wait * 1000));
    } else if (failed || since(asked) > 10) throw new NoAnswer('OpenStreetMap’s server doesn’t answer. Try again, or get the file yourself.');
    // Several servers share the address, and now and then one of them is out of order. If it says so at once, another may do.
    else failed = true;
  }
}
