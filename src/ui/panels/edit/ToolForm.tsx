import type { ComponentType } from 'preact';
import { inOrder } from '../../../core/lists.ts';
import { setDraft } from '../../actions.ts';
import { app, type Tool } from '../../app.ts';
import { TextField } from '../../parts/fields.tsx';
import { Heading } from '../parts.tsx';
import { ColorField } from './ColorField.tsx';
import { UsageField } from './UsageField.tsx';

/** What a tool will draw. */
export function ToolForm({ tool }: { tool: Tool }) {
  const Form = FORMS[tool];
  return Form ? <Form /> : null;
}

const FORMS: Partial<Record<Tool, ComponentType>> = { taxi: NewTaxiway, exit: NewExit, area: NewRegion, line: NewLines, label: NewText };

/** The name that something gets without one of its own. */
const nameFor = (what: string): string => `${app.airports.code ?? 'New'} ${what}`;

function NewTaxiway() {
  const { name, end, speed, flag } = app.drafts.taxi;
  return (
    <>
      <Heading line="taxi" title="New taxiway">
        Done when it meets the network again
      </Heading>
      <div class="form">
        <TextField caption="Name" label="Name" value={name} placeholder="Like where it starts" onCommit={(name) => setDraft('taxi', { name })} />
        <TextField caption="End" label="End point name" more="For a stand or holding point, draw towards it" value={end} placeholder="None" onCommit={(end) => setDraft('taxi', { end })} />
        <TextField caption="Speed" label="Maximum speed (kt)" more="Empty: like where it starts" unit="kt" value={speed} placeholder="=" onCommit={(speed) => setDraft('taxi', { speed })} />
        <UsageField value={flag} first={[['same', 'Like where it starts', 'same']]} onChange={(flag) => setDraft('taxi', { flag })} />
      </div>
    </>
  );
}

function NewExit() {
  const { name, speed } = app.drafts.exit;
  return (
    <>
      <Heading line="exit" title="New runway exit">
        From the centreline to a taxiway end
      </Heading>
      <div class="form">
        <TextField caption="Name" label="Exit name" value={name} placeholder="Like where it ends" onCommit={(name) => setDraft('exit', { name })} />
        <TextField caption="Speed" label="Maximum speed (kt)" more="Empty: like the other exits of the runway" unit="kt" value={speed} placeholder="=" onCommit={(speed) => setDraft('exit', { speed })} />
      </div>
      <p class="hint">Runway and side come from the direction. It goes last in the order.</p>
    </>
  );
}

function NewRegion() {
  const { name, color } = app.drafts.area;
  return (
    <>
      <Heading icon="region" title="New region">
        Click the corners
      </Heading>
      <div class="form">
        <TextField caption="Name" label="Name" value={name} placeholder={nameFor('Area')} options={app.layers.namesNear('Regions')} onCommit={(name) => setDraft('area', { name })} />
        <ColorField value={color} onChange={(color) => setDraft('area', { color })} />
      </div>
    </>
  );
}

function NewLines() {
  const { group, color } = app.drafts.line;
  return (
    <>
      <Heading icon="line" title="New geo lines">
        Click the points
      </Heading>
      <div class="form">
        <TextField caption="Group" label="Group" value={group} placeholder={nameFor('Lines')} options={app.layers.namesNear('Geo')} onCommit={(group) => setDraft('line', { group })} />
        <ColorField value={color} onChange={(color) => setDraft('line', { color })} />
      </div>
    </>
  );
}

function NewText() {
  const { text, group } = app.drafts.label;
  const groups = inOrder(app.files.ese!.model.labels.map((l) => l.group));
  return (
    <>
      <Heading icon="text" title="New free text">
        Click the place
      </Heading>
      <div class="form">
        <TextField caption="Text" label="Text" value={text} placeholder="Now or afterwards" onCommit={(text) => setDraft('label', { text })} />
        <TextField caption="Group" label="Group" value={group} placeholder={nameFor('Labels')} options={groups} onCommit={(group) => setDraft('label', { group })} />
      </div>
    </>
  );
}
