import { distance } from '../../core/geo/coords.ts';
import { itemKey, type AsrScreen } from '../../core/screens/asr.ts';
import type { Airport } from '../../core/sector/airports.ts';
import { app } from '../app.ts';
import type { OpenFile } from '../state/files.ts';
import { goHome } from './view.ts';

/** What the plain map of an airport shows. */
const PLAIN_LAYERS = ['Regions', 'Geo', 'Free Text', 'Runways'];

/** The centre of a screen is this near to the airport that it is about. */
const OWN_METRES = 15_000;

/** An airport the way its ground controllers see it, or its plain map if no screen is made for it. */
export function goTo(code: string): void {
  // Without the plugin's maps, most of these screens are empty.
  const own = app.screens.groundScreensOf(code).filter((s) => app.files.radarMaps !== null || app.screens.contentOf(s).drawsSector);
  // Of EDDF_GND and EDDF_S_GND, the first one is for the whole airport.
  const [first] = own.toSorted((a, b) => a.name.length - b.name.length);
  if (!first) return showAirport(code);
  setAirport(code);
  showScreen(first);
}

export function setAirport(code: string | null): void {
  if (code !== app.airports.code) app.route.clear();
  app.airports.code = code;
}

/** The airport without any screen: regions, lines, texts and runways nearby. */
export function showAirport(code: string): void {
  setAirport(code);
  app.screens.current = null;
  app.selection = null;
  const own = app.layers.all.filter((t) => PLAIN_LAYERS.includes(t.type)).flatMap((t) => t.items.filter((layer) => layer.near));
  app.layers.showOnly(own.map((layer) => layer.key));
  app.groundRadar.showUsual();
  goHome();
  app.changed();
}

export function showScreen(file: OpenFile): void {
  const content = app.screens.contentOf(file);
  app.screens.current = file;
  app.selection = null;
  goHome();
  const airport = airportOf(content);
  if (airport) setAirport(airport.code);
  // A screen without radar content shows none of the sector file, whatever it lists.
  app.layers.showOnly(content.drawsSector ? content.items.map(itemKey) : []);
  app.groundRadar.showUsual();
  app.changed();
}

function airportOf({ area, groundRadar }: AsrScreen): Airport | undefined {
  if (!area) return undefined;
  const centre = { lat: (area.lat1 + area.lat2) / 2, lon: (area.lon1 + area.lon2) / 2 };
  const airport = app.airports.find(groundRadar.get('GroundMode')) ?? app.airports.nearest(centre, OWN_METRES);
  return airport && distance(airport, centre) < OWN_METRES ? airport : undefined;
}

/** From one screen of this airport to the next, and over its plain map back to the first. */
export function nextScreen(): void {
  const { near } = app.screens.groups;
  const { current } = app.screens;
  const next = near[current ? near.indexOf(current) + 1 : 0];
  if (next) showScreen(next);
  else if (app.airports.code && current) showAirport(app.airports.code);
}

/** The screen that the profile puts on F1 and a digit. */
export function showFastScreen(digit: number): void {
  const { profile, fastScreens } = app.look;
  const screen = fastScreens.get(digit);
  if (screen) showScreen(screen);
  else app.say(profile ? `${profile.name} has no screen on F1 ${digit}.` : 'The screens on F1 and a digit come from a profile (.prf). None is open.');
}
