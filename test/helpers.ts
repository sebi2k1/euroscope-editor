import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { History } from '../src/core/files/history.ts';
import { LineDoc } from '../src/core/files/linedoc.ts';
import { parseScenario } from '../src/core/scenario/read.ts';
import { EseModel } from '../src/core/sector/ese-model.ts';
import { SctModel } from '../src/core/sector/sct-model.ts';

export const latin1 = (text: string) => Uint8Array.from([...text].map((c) => c.charCodeAt(0)));
export const textOf = (bytes: Uint8Array) => new TextDecoder('windows-1252').decode(bytes);
export const example = (name: string) => new Uint8Array(readFileSync(new URL(`fixtures/example/${name}`, import.meta.url)));

export function open(name: string, content: string | Uint8Array) {
  const doc = new LineDoc(name, typeof content === 'string' ? latin1(content) : content, { sections: true });
  const history = new History();
  return { doc, history, saved: () => textOf(doc.toBytes()) };
}

export function openEse(content: string | Uint8Array) {
  const file = open('TEST.ese', content);
  const model = new EseModel(file.doc);
  const taxi = (n: number) => model.pieces.filter((p) => p.kind === 'taxi')[n];
  const exit = (n: number) => model.pieces.filter((p) => p.kind === 'exit')[n];
  return { ...file, model, taxi, exit };
}

export function openSct(content: string | Uint8Array) {
  const file = open('TEST.sct', content);
  return { ...file, model: new SctModel(file.doc) };
}

/** Lines that differ between two texts, as `-old` and `+new`. Only for edits that keep the line count. */
export function changedLines(before: string, after: string): string[] {
  const [a, b] = [before.split('\n'), after.split('\n')];
  const out: string[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) out.push(`-${a[i]}`, `+${b[i]}`);
  return out;
}

export function openScenario(content: string | Uint8Array) {
  const doc = new LineDoc('TEST.txt', typeof content === 'string' ? latin1(content) : content);
  const history = new History();
  const now = () => parseScenario(doc);
  const plane = (callsign: string) => now().planes.find((p) => p.callsign === callsign)!;
  return { doc, history, now, plane, saved: () => textOf(doc.toBytes()) };
}

/** The lines that a text has gained. All others have to be there as before, in the same order. */
export function addedLines(before: string, after: string): string[] {
  const kept = before.split('\r\n').reverse();
  const added = after.split('\r\n').filter((line) => line !== kept.at(-1) || kept.pop() === undefined);
  assert.deepEqual(kept.reverse().slice(0, 1), [], 'lost, or somewhere else');
  return added;
}
