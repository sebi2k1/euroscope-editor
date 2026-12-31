import { app } from '../app.ts';
import { player } from '../player.ts';
import { onGround } from '../traffic/planes.ts';

/** What the mouse and some keys do right now. */
export function hint(): string {
  const { drawing } = app.pointer;
  if (app.route.picking) return 'Click near the end of a piece';
  switch (app.tool) {
    case 'select':
      return player.time === null ? forSelection() : whilePlaying();
    case 'label':
      return 'Click the place · Esc ends';
    case 'measure':
      return 'Click the points · right click clears · Esc ends';
    case 'departure':
      return 'Click a stand or a taxiway · Ctrl doesn’t snap · Esc ends';
    case 'arrival':
      return 'Click where it starts, on its way or on the runway · Ctrl doesn’t snap · Esc ends';
    default:
      return drawing === 0 ? 'Click the first point · Esc ends' : `${drawing} · right click or Enter finishes · Backspace takes one back · Esc cancels`;
  }
}

const whilePlaying = (): string => `P ${player.running ? 'stops' : 'goes on'} · Click an aircraft for its way · Esc ${app.selection ? 'lets go' : 'ends'}`;

function forSelection(): string {
  switch (app.selection?.kind) {
    case 'planes':
      return forPlanes();
    case 'osm':
      return 'Shift adds or takes away · Esc lets go';
    case 'pieces':
      return 'Drag a point · Alt drags one piece off a junction · Ctrl doesn’t snap · Del deletes · Esc lets go';
    case 'region':
    case 'lines':
      return 'Drag a point · Ctrl doesn’t snap · Del deletes · Esc lets go';
    default:
      return 'Click selects, again what lies below · Shift adds · ? shows all keys';
  }
}

function forPlanes(): string {
  const [plane, ...others] = app.selected.planes;
  if (others.length > 0) return 'Shift adds or takes away · Del deletes · Esc lets go';
  return `${onGround(plane) ? 'Drag moves it, the dot turns it' : 'Drag moves it'} · Ctrl doesn’t snap · Del deletes · Esc lets go`;
}
