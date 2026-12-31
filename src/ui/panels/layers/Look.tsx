import * as actions from '../../actions.ts';
import { app } from '../../app.ts';
import { Icon } from '../../icons.tsx';
import { tip } from '../../parts/tip.tsx';

/** Background and rotation, and where the default colours come from if the profile doesn't say so. */
export const Look = () => (
  <section class="look">
    <Background />
    <Rotation />
    {app.look.ownSymbology === undefined && app.files.symbologies.length > 0 && <Symbology />}
  </section>
);

function Background() {
  const change = (color: string) => {
    app.look.background = color;
    app.changed();
  };
  return (
    <label {...tip('Background')}>
      <input type="color" aria-label="Background" value={app.look.background} onChange={(e) => change(e.currentTarget.value)} />
    </label>
  );
}

function Rotation() {
  const turn = (degrees: number) => {
    if (Number.isFinite(degrees)) app.view.rotation = ((degrees % 360) + 360) % 360;
    app.changed();
  };
  return (
    <label class="number" {...tip('Rotation', 'Clockwise, in degrees')}>
      <Icon name="rotate" />
      <input type="number" aria-label="Rotation" min="0" max="359.9" step="1" value={Number(app.view.rotation.toFixed(1))} onChange={(e) => turn(Number(e.currentTarget.value))} />°
    </label>
  );
}

function Symbology() {
  const { symbologies } = app.files;
  const { symbology } = app.look;
  const use = (path: string) => actions.useSymbology(symbologies.find((s) => s.path === path) ?? null);
  return (
    <select aria-label="Default colours from" value={symbology?.path ?? ''} onChange={(e) => use(e.currentTarget.value)} {...tip('Default colours from')}>
      <option value="">Own colours</option>
      {symbologies.map((s) => (
        <option key={s.path} value={s.path} selected={s === symbology}>
          {s.path}
        </option>
      ))}
    </select>
  );
}
