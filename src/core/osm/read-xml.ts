import type { Area } from '../geo/area.ts';
import type { LatLon } from '../geo/coords.ts';
import type { Member, OsmObject, OsmObjects } from './objects.ts';

/** Only the elements that matter. Values in quotes may contain a ">". */
const ELEMENT = /<(\/?)(node|way|relation|nd|tag|member|meta|bounds|center)\b((?:[^"'>]|"[^"]*"|'[^']*')*)>/g;

/** Reads what the site itself, Overpass and JOSM hand out as .osm. */
export function readXml(text: string): OsmObjects & { remark: string | undefined } {
  const isCutOff = /<osm\b[^>]*[^>/]>/.test(text) && !/<\/osm>\s*$/.test(text);
  if (isCutOff) throw new Error('is incomplete');
  const reader = new XmlReader();
  for (const [, slash, name, rest] of text.matchAll(ELEMENT)) {
    if (!slash) reader.open(name, (key) => attributeOf(rest, key));
    if (slash || rest.endsWith('/')) reader.close(name);
  }
  return { objects: reader.objects, time: reader.time, areas: reader.areas, remark: /<remark>([^<]*)</.exec(text)?.[1] };
}

type Attributes = (key: string) => string | undefined;

const KEYS = ['id', 'lat', 'lon', 'action', 'visible', 'timestamp', 'k', 'v', 'ref', 'type', 'role', 'osm_base', 'minlat', 'minlon', 'maxlat', 'maxlon'];
const PATTERNS = new Map(KEYS.map((key) => [key, new RegExp(String.raw`\s${key}\s*=\s*(?:"([^"]*)"|'([^']*)')`)]));

function attributeOf(rest: string, key: string): string | undefined {
  const found = PATTERNS.get(key)!.exec(rest);
  return found ? decoded(found[1] ?? found[2]) : undefined;
}

const ENTITY = /&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi;
const ENTITIES = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"]]);
const LAST_CHARACTER = 0x10ffff;

const decoded = (text: string): string =>
  text.replace(ENTITY, (written, hex, decimal, name) => {
    if (name) return ENTITIES.get(name) ?? written;
    return String.fromCodePoint(Math.min(LAST_CHARACTER, hex ? parseInt(hex, 16) : Number(decimal)));
  });

function placeOf(attribute: Attributes): LatLon | undefined {
  const [lat, lon] = [attribute('lat'), attribute('lon')];
  return lat === undefined || lon === undefined ? undefined : { lat: Number(lat), lon: Number(lon) };
}

class XmlReader {
  readonly objects: OsmObject[] = [];
  readonly areas: Area[] = [];
  time: string | undefined;
  #object: OsmObject | null = null;
  #isDeleted = false;
  #member: Member | null = null;

  open(name: string, attribute: Attributes): void {
    if (name === 'node' || name === 'way' || name === 'relation') this.#begin(name, attribute);
    else if (name === 'tag') this.#object?.tags.set(attribute('k') ?? '', attribute('v') ?? '');
    else if (name === 'nd') this.#addNode(attribute('ref') ?? '', placeOf(attribute));
    else if (name === 'member') this.#addMember(attribute);
    else if (name === 'center' && this.#object) this.#object.at = placeOf(attribute);
    else if (name === 'meta') this.time = attribute('osm_base');
    // Overpass can also tell the bounds of each object.
    else if (name === 'bounds' && !this.#object) this.#addArea(attribute);
  }

  close(name: string): void {
    if (name === 'member') this.#member = null;
    if (name !== this.#object?.type) return;
    if (!this.#isDeleted) this.objects.push(this.#object);
    this.#object = null;
  }

  #begin(type: OsmObject['type'], attribute: Attributes): void {
    this.#object = { type, id: attribute('id') ?? '', tags: new Map(), changed: attribute('timestamp'), at: placeOf(attribute), nodes: [], members: [] };
    // JOSM keeps what was deleted.
    this.#isDeleted = attribute('action') === 'delete' || attribute('visible') === 'false';
  }

  #addNode(id: string, at: LatLon | undefined): void {
    if (!this.#member) this.#object?.nodes.push({ id, at });
    else if (at) this.#member.pts.push(at);
  }

  #addMember(attribute: Attributes): void {
    this.#member = { type: attribute('type') ?? '', id: attribute('ref') ?? '', role: attribute('role') ?? '', pts: [] };
    this.#object?.members.push(this.#member);
  }

  #addArea(attribute: Attributes): void {
    const [south, west, north, east] = ['minlat', 'minlon', 'maxlat', 'maxlon'].map((key) => Number(attribute(key) ?? NaN));
    if (south <= north && west <= east) this.areas.push({ south, west, north, east });
  }
}
