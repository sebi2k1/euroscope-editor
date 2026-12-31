import * as actions from './actions.ts';
import { app } from './app.ts';
import type { Controller } from './map/controller.ts';
import { TOOLS } from './tools.ts';

/** The keys of the page. */

type Action = () => void;

/** In these controls and in dialogs, keys have their usual meaning. */
const TYPING = 'input:not([type="checkbox"], [type="radio"], [type="color"], [type="range"]), textarea, select, dialog';

const PAN_PX = 80;
const ARROWS: ReadonlyMap<string, readonly [number, number]> = new Map([
  ['arrowleft', [PAN_PX, 0]],
  ['arrowright', [-PAN_PX, 0]],
  ['arrowup', [0, PAN_PX]],
  ['arrowdown', [0, -PAN_PX]],
]);

/** Gives back the function that ends it. */
export function listenToKeys(map: Controller): () => void {
  const stop = new AbortController();
  window.addEventListener('keydown', (e) => press(e, map), { signal: stop.signal });
  window.addEventListener('keyup', (e) => e.key === ' ' && map.hold(false), { signal: stop.signal });
  letGoOfLists(stop.signal);
  return () => stop.abort();
}

/** After a choice with the mouse, the keys belong to the map again and don't choose the next airport or SID. */
function letGoOfLists(signal: AbortSignal): void {
  let isMouse = false;
  window.addEventListener('pointerdown', () => (isMouse = true), { capture: true, signal });
  window.addEventListener('keydown', () => (isMouse = false), { capture: true, signal });
  const letGo = ({ target }: Event) => {
    // The list gives the keyboard to its field only after this.
    if (isMouse && target instanceof HTMLSelectElement) setTimeout(() => target.blur());
  };
  window.addEventListener('change', letGo, { signal });
}

function press(e: KeyboardEvent, map: Controller): void {
  const action = e.ctrlKey || e.metaKey ? withCtrl(e) : e.altKey ? undefined : (forPage(e) ?? forMap(e, map));
  if (!action) return;
  e.preventDefault();
  action();
}

const isIn = ({ target }: KeyboardEvent, controls: string): boolean => (target as HTMLElement).closest(controls) !== null;

function withCtrl(e: KeyboardEvent): Action | undefined {
  const key = e.key.toLowerCase();
  if (key === 's') return () => e.repeat || saveNow();
  if (isIn(e, TYPING)) return undefined;
  if (key === 'z') return () => (e.shiftKey ? app.redo() : app.undo());
  if (key === 'y') return () => app.redo();
  return key === 'home' && app.files.ready ? actions.goHome : undefined;
}

function saveNow(): void {
  // Lets a field that is being edited hand over its value first.
  (document.activeElement as HTMLElement | null)?.blur();
  if (app.files.ready) void actions.save();
}

function forPage(e: KeyboardEvent): Action | undefined {
  const key = e.key.toLowerCase();
  // In EuroScope the digits come after F1. Here they work alone, but F1 must not open the browser's help.
  if (key === 'f1') return () => {};
  if (!app.files.ready || isIn(e, TYPING)) return undefined;
  const tool = TOOLS[app.mode].find((t) => t.key.toLowerCase() === key)?.tool;
  if (tool) return () => actions.useTool(tool);
  if (/^[1-9]$/.test(key)) return () => actions.showFastScreen(Number(key));
  switch (key) {
    case 'home':
      return isIn(e, '[type="range"]') ? undefined : actions.goHome;
    case 'f':
      return actions.fit;
    case 'f7':
      return actions.nextScreen;
    case 'o':
      return actions.toggleOsm;
    case 'p':
      return app.mode === 'traffic' ? actions.play : undefined;
    case '?':
      return () => app.showHelp(true);
    case '+':
    case '=':
      return () => zoom(1.5);
    case '-':
      return () => zoom(1 / 1.5);
  }
}

function forMap(e: KeyboardEvent, map: Controller): Action | undefined {
  if (!app.files.ready || isIn(e, TYPING)) return undefined;
  const key = e.key.toLowerCase();
  const way = ARROWS.get(key);
  if (way) return map.hasKeyboard ? () => pan(...way) : undefined;
  switch (key) {
    case ' ':
      return isIn(e, 'button, input, summary') ? undefined : () => map.hold(true);
    case 'enter':
      return app.tool === 'select' || isIn(e, 'button') ? undefined : () => map.finish();
    case 'backspace':
      return () => map.takeBack() || actions.deleteSelection();
    case 'delete':
      return actions.deleteSelection;
    case 'escape':
      // It closes the open menu, and nothing else.
      return document.querySelector('#open-menu:popover-open') ? undefined : () => map.giveUp() || actions.letGo();
  }
}

function zoom(factor: number): void {
  app.view.zoomAt(app.view.width / 2, app.view.height / 2, factor);
  app.redraw();
}

function pan(x: number, y: number): void {
  app.view.pan(x, y);
  app.redraw();
}
