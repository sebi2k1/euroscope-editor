import { inOrder } from '../../../core/lists.ts';
import { colorToCss, colorToHex, hexToColor, type Define } from '../../../core/sector/colors.ts';
import { setDefine } from '../../../core/sector/edit.ts';
import { app } from '../../app.ts';
import { Icon } from '../../icons.tsx';
import { TextField } from '../../parts/fields.tsx';
import { tip } from '../../parts/tip.tsx';

/** A colour by its name in the file, or as a number. */
export function ColorField({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const { model } = app.files.sct!;
  const isMissing = value !== '' && model.color(value) === undefined;
  return (
    <TextField
      caption="Colour"
      label="Colour"
      more={isMissing ? 'This name isn’t defined in the .sct file' : 'A #define of the .sct file, or a number'}
      value={value}
      placeholder="Default"
      options={inOrder(model.defines.map((d) => d.name))}
      onCommit={onChange}
    >
      {isMissing ? <Icon name="warning" /> : <Swatch value={value} />}
    </TextField>
  );
}

/** Changes what the name stands for. A number is the same everywhere. */
function Swatch({ value }: { value: string }) {
  const { model } = app.files.sct!;
  const define = model.define(value);
  const color = model.color(value);
  if (color === undefined) return null;
  if (!define) return <span class="swatch" style={{ background: colorToCss(color) }} />;
  return (
    <input
      type="color"
      aria-label={`Change ${define.name} everywhere`}
      value={colorToHex(color)}
      onChange={(e) => redefine(define, e.currentTarget.value)}
      {...tip(`Change ${define.name}`, 'Everywhere it is used')}
    />
  );
}

const redefine = ({ id, name }: Define, hex: string): void => void app.edit(`Change colour ${name}`, (tx) => setDefine(tx, app.files.sct!.doc, id, hexToColor(hex)));
