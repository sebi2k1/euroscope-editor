import { setScreenView, setShown } from '../../core/screens/edit.ts';
import { app } from '../app.ts';

/** Stores in the screen file which layers are on. */
export function updateScreenLayers(): void {
  const { current, content } = app.screens;
  if (!current || !content) return;
  const { add, remove } = app.layers.unstored;
  app.edit(`Change what ${current.name} shows`, (tx) => setShown(tx, current.doc, content, add, remove));
}

/** Stores the part of the map that is in view. */
export function updateScreenView(): void {
  const { current, content } = app.screens;
  if (!current || !content) return;
  app.edit(`Change the view of ${current.name}`, (tx) => setScreenView(tx, current.doc, content, app.view.area(), app.view.rotation));
}
