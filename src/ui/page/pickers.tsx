import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import * as actions from '../actions.ts';
import { app } from '../app.ts';
import { withoutEnding } from '../disk/found.ts';
import { tip } from '../parts/tip.tsx';
import type { OpenFile } from '../state/files.ts';

export function ProfilePicker() {
  const { profiles } = app.files;
  if (profiles.length === 0) return null;
  const { profile } = app.look;
  return (
    <Picker kind="profile" caption="Profile" more="Its colours, Ground Radar maps and F1 screens" value={profile?.path} onChange={(path) => actions.useProfile(profiles.find((p) => p.path === path)!)}>
      {profiles.map((p) => (
        <option key={p.path} value={p.path} selected={p === profile}>
          {withoutEnding(p.name)}
        </option>
      ))}
    </Picker>
  );
}

export function AirportPicker() {
  const { groups, code } = app.airports;
  if (groups.length === 0) return null;
  return (
    <Picker kind="airport" caption="Airport" value={code ?? ''} onChange={actions.goTo}>
      {groups.map(({ title, airports }) => (
        <optgroup key={title} label={title}>
          {airports.map((airport) => (
            <option key={airport.code} value={airport.code} selected={airport.code === code}>
              {airport.code}
            </option>
          ))}
        </optgroup>
      ))}
    </Picker>
  );
}

export function ScreenPicker() {
  const { screens } = app.files;
  if (screens.length === 0) return null;
  const { code } = app.airports;
  const { groups, current } = app.screens;
  const choose = (path: string) => {
    const screen = screens.find((s) => s.path === path);
    if (screen) actions.showScreen(screen);
    else if (code) actions.showAirport(code);
  };
  return (
    <Picker kind="screens" caption="Screen" more="F7: next one at this airport" value={current?.path ?? ''} onChange={choose}>
      <option value="" selected={!current}>
        Plain map
      </option>
      <ScreenGroup title={code ?? 'Close up'} screens={groups.near} />
      <ScreenGroup title="Others" screens={groups.rest} />
    </Picker>
  );
}

function ScreenGroup({ title, screens }: { title: string; screens: readonly OpenFile[] }) {
  if (screens.length === 0) return null;
  const skip = sharedPath(app.files.screens);
  const digits = new Map([...app.look.fastScreens].map(([digit, screen]) => [screen, digit]));
  return (
    <optgroup label={title}>
      {screens.map((s) => (
        <option key={s.path} value={s.path} selected={s === app.screens.current}>
          {withoutEnding(s.path.slice(skip))}
          {digits.has(s) && ` (F1 ${digits.get(s)})`}
        </option>
      ))}
    </optgroup>
  );
}

export function ScenarioPicker() {
  const { scenarios } = app.files;
  if (scenarios.length === 0) return null;
  const { current } = app.scenarios;
  const skip = sharedPath(scenarios);
  const choose = (path: string) => actions.useScenario(scenarios.find((s) => s.path === path) ?? null);
  return (
    <Picker kind="scenario" caption="Scenario" more="Traffic for the simulator. It is edited instead of the ground." value={current?.path ?? ''} onChange={choose}>
      <option value="" selected={!current}>
        –
      </option>
      {scenarios.map((s) => (
        <option key={s.path} value={s.path} selected={s === current}>
          {withoutEnding(s.path.slice(skip))}
          {app.files.isChanged(s) && ' *'}
        </option>
      ))}
    </Picker>
  );
}

/** The length of the path to the folder that all of these files are in. It says nothing about them, and without it the names fit. */
function sharedPath(files: readonly OpenFile[]): number {
  const [first, ...others] = files.map((f) => f.path.split('/').slice(0, -1));
  const depth = first.findIndex((folder, i) => others.some((path) => path[i] !== folder));
  const shared = depth < 0 ? first : first.slice(0, depth);
  return shared.map((folder) => `${folder}/`).join('').length;
}

interface PickerProps {
  kind: string;
  caption: string;
  more?: string;
  value: string | undefined;
  onChange: (value: string) => void;
  children: ComponentChildren;
}

/** As wide as its longest name, or the bar would move with every choice. */
function Picker({ kind, caption, more, value, onChange, children }: PickerProps) {
  const list = useRef<HTMLSelectElement>(null);
  useLayoutEffect(() => {
    const { options, style } = list.current!;
    style.setProperty('--longest', String(Math.max(...[...options].map((option) => option.label.length))));
  });
  return (
    <label class={`picker-field ${kind}`} {...tip(caption, more)}>
      <span class="caption">{caption}</span>
      <select ref={list} value={value} onChange={(e) => onChange(e.currentTarget.value)}>
        {children}
      </select>
    </label>
  );
}
