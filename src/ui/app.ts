import type { HunkResult } from '../core/files/apply.ts';
import { EncodingError } from '../core/files/bytes.ts';
import { EditError, type Tx } from '../core/files/history.ts';
import type { FilePatch } from '../core/files/patch.ts';
import type { LatLon } from '../core/geo/coords.ts';
import { View } from './map/view.ts';
import { Airports } from './state/airports.ts';
import { Checks } from './state/checks.ts';
import { emptyDrafts } from './state/drafts.ts';
import { Files, type OpenFile } from './state/files.ts';
import { GroundRadar } from './state/ground-radar.ts';
import { Layers } from './state/layers.ts';
import { Listeners } from './state/listeners.ts';
import { Look } from './state/look.ts';
import { Messages, type Tone } from './state/messages.ts';
import { OsmLayer } from './state/osm.ts';
import { Pointer } from './state/pointer.ts';
import { RouteTest } from './state/route-test.ts';
import { Scenarios } from './state/scenarios.ts';
import { Screens } from './state/screens.ts';
import { Selected, type Selection } from './state/selection.ts';
import { Tables } from './state/tables.ts';
import { TopSky } from './state/topsky.ts';

export type Tool = 'select' | 'taxi' | 'exit' | 'area' | 'line' | 'label' | 'measure' | 'departure' | 'arrival';
/** The file that new things of a tool go into. */
const NEEDS: Partial<Record<Tool, 'ese' | 'sct'>> = { taxi: 'ese', exit: 'ese', area: 'sct', line: 'sct', label: 'ese' };

export type Panel = 'edit' | 'exits' | 'checks' | 'route' | 'osm' | 'changes' | 'traffic' | 'sequence' | 'setup';
/** What the window on the right has while the ground is edited, and while a scenario is. */
export const PANELS: Record<'ground' | 'traffic', readonly Panel[]> = {
  ground: ['edit', 'exits', 'checks', 'route', 'osm', 'changes'],
  traffic: ['traffic', 'sequence', 'setup', 'checks', 'changes'],
};

/** What became of the exported changes to one file. `file` is null if no open file matches. */
export interface ApplyReport {
  patch: FilePatch;
  file: OpenFile | null;
  results: readonly HunkResult[];
}

/**
 * The state of the app. Each subject has a store of its own. What the person is doing is kept here: the tool, the
 * selection and the open window. Whoever changes something calls `changed` when it is done.
 */
class App {
  readonly view = new View();
  readonly pointer = new Pointer();
  readonly messages = new Messages(() => this.changed());
  readonly files = new Files();
  readonly airports = new Airports(this.files);
  readonly screens = new Screens(this.files, this.airports);
  readonly layers = new Layers(this.files, this.airports, this.screens);
  readonly look = new Look(this.files);
  readonly groundRadar = new GroundRadar(this.files, this.airports, this.screens, this.layers, this.look);
  readonly topsky = new TopSky(this.files, this.airports, this.screens, this.look, () => this.changed());
  readonly osm = new OsmLayer(this.airports);
  readonly route = new RouteTest(this.airports);
  readonly scenarios = new Scenarios(this.files, this.airports);
  readonly tables = new Tables(this.files, this.look, () => this.changed());
  readonly checks = new Checks(this.files, this.airports, this.screens, this.layers, this.scenarios, this.tables);

  tool: Tool = 'select';
  panel: Panel = 'edit';
  selection: Selection | null = null;
  readonly selected = new Selected(() => this.selection, this.files, this.scenarios, this.osm);
  drafts = emptyDrafts();
  /** Set right after drawing something, so that its first field gets the keyboard. */
  focusName = false;
  /** Windows of which only the title bar is left. */
  rolled = { left: false, right: false };
  help = false;
  /** Result of applying exported changes, until it is dismissed. */
  report: ApplyReport[] | null = null;
  /** Places that the map lights up, for the row of a list that is under the pointer. */
  lit: readonly (readonly LatLon[])[] = [];

  readonly #listeners = new Listeners();
  readonly #drawers = new Listeners();

  onChange(fn: () => void): () => void {
    return this.#listeners.add(fn);
  }
  onDraw(fn: () => void): () => void {
    return this.#drawers.add(fn);
  }

  /** Something the windows show has changed. Also redraws the map. */
  changed(): void {
    // The row that lit something up may be gone now.
    this.lit = [];
    this.#listeners.call();
    this.redraw();
  }

  /** Only the map has to be drawn again, for example while it is moved. */
  redraw(): void {
    this.#drawers.call();
  }

  light(paths: (readonly LatLon[])[]): void {
    if (paths.length + this.lit.length === 0) return;
    this.lit = paths;
    this.redraw();
  }

  say(text: string, tone?: Tone): void {
    this.messages.say(text, tone);
  }

  /** What is edited: the ground, or the traffic of a scenario. */
  get mode(): 'ground' | 'traffic' {
    return this.scenarios.current ? 'traffic' : 'ground';
  }

  /** The panel with the form of what is selected. */
  get formPanel(): Panel {
    return this.mode === 'traffic' ? 'traffic' : 'edit';
  }

  select(selection: Selection | null, open = true): void {
    this.selection = selection;
    this.focusName = false;
    if (selection && open) this.panel = this.formPanel;
    this.changed();
  }

  /** What has to be opened before a tool can be used. */
  lacks(tool: Tool): string | undefined {
    const file = NEEDS[tool];
    if (file && !this.files[file]) return `an .${file} file`;
    const { missingLayout } = this.scenarios;
    return tool !== 'select' && tool !== 'measure' && missingLayout !== null ? `the ground layout of ${missingLayout}` : undefined;
  }

  setTool(tool: Tool): void {
    const lacking = this.lacks(tool);
    if (lacking !== undefined) return this.say(`That needs ${lacking}.`, 'error');
    this.tool = tool;
    if (tool !== 'select') this.selection = null;
    if (tool !== 'select' && tool !== 'measure') this.panel = this.formPanel;
    this.route.picking = null;
    this.changed();
  }

  /** Goes from drawing something to its form, whose first field gets the keyboard if the thing has a name. */
  showNew(hasName = this.selection !== null): void {
    this.tool = 'select';
    this.panel = this.formPanel;
    this.focusName = hasName;
    this.changed();
  }

  setPanel(panel: Panel): void {
    this.panel = panel;
    this.rolled.right = false;
    if (panel === 'osm') this.osm.on = true;
    if (panel !== 'route') this.route.picking = null;
    this.changed();
  }

  /** The list of what mouse and keys do. */
  showHelp(isOpen: boolean): void {
    this.help = isOpen;
    this.changed();
  }

  /** Runs an edit as one undo step. A problem is shown to the person and leaves the files as they were. */
  edit<T>(label: string, run: (tx: Tx) => T): T | undefined {
    try {
      const result = this.layers.keepUpWith(() => this.files.history.run(label, run), false);
      this.selection = this.selected.tidied;
      if (this.messages.current?.tone === 'error') this.messages.clear();
      this.changed();
      return result;
    } catch (e) {
      if (!(e instanceof EditError || e instanceof EncodingError)) console.error(e);
      this.selection = this.selected.tidied;
      this.say(e instanceof Error ? e.message : String(e), 'error');
      return undefined;
    }
  }

  undo(): void {
    this.#goInHistory('undo', 'Undone');
  }
  redo(): void {
    this.#goInHistory('redo', 'Redone');
  }

  #goInHistory(direction: 'undo' | 'redo', done: string): void {
    const change = this.layers.keepUpWith(() => this.files.history[direction](), true);
    if (!change) return;
    this.selection = this.selected.tidied;
    this.say(`${done}: ${change.label}`);
  }
}

export const app = new App();
