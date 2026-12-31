import { characterPerByte, concat, decode, encode, hasSpecialCharacters, isUtf16, type Encoding } from './bytes.ts';

/** Names a line for as long as its file is open, wherever it is moved. */
export type LineId = number;

/** The lines between one `[SECTION]` header and the next. The header is the first line. */
export interface Section {
  readonly name: string;
  ids: LineId[];
  /** Another number after every change, so that parsed results can be kept until then. */
  rev: number;
}

/** One reversible step. `before` and `after` are the full text of the line. */
export type Op =
  | { t: 'set'; id: LineId; before: string; after: string }
  | { t: 'splice'; sec: number; at: number; del: LineId[]; ins: LineId[] }
  | { t: 'section'; name: string; header: LineId };

const LF = 10;
const CR = 13;

/** Counts across all files, so that a file which is opened again is never taken for the one before. */
let revisions = 0;

/**
 * A text file, held as its original bytes and an ordered list of lines.
 *
 * This keeps the promise that saving changes only the edited lines: any other line is written back as the bytes it was
 * read from, whatever its encoding, spacing or line ending. Nothing in this app writes a whole file from parsed data.
 */
export class LineDoc {
  /** The path of the file. It only changes when the file is saved under another one. */
  name: string;
  readonly original: Uint8Array;
  readonly sections: Section[] = [];
  /** For new text. Lines that already hold special characters keep the encoding they have. */
  readonly encoding: Encoding;
  /** The line ending that most lines have. */
  readonly newline: string;
  /** The original lines have the ids 0 to originalCount - 1. */
  readonly originalCount: number;

  #characters: string;
  #start: Int32Array;
  #nextId: LineId;
  #text = new Map<LineId, string>();
  #newlineOfNew = new Map<LineId, string>();
  #sectionOfNew = new Map<LineId, number>();
  #sectionStart: LineId[] = [];
  #had = new Map<RegExp, boolean>();

  constructor(name: string, bytes: Uint8Array, { sections = false } = {}) {
    if (isUtf16(bytes)) throw new Error(`${name} is a UTF-16 file. EuroScope files are single-byte text, so it can't be opened.`);
    this.name = name;
    this.original = bytes;
    this.#characters = characterPerByte(bytes);
    this.#start = lineStarts(bytes);
    this.originalCount = this.#start.length - 1;
    this.#nextId = this.originalCount;
    this.newline = this.#usualNewline();
    this.encoding = this.#usualEncoding();
    this.#findSections(sections);
  }

  #usualNewline(): string {
    let windows = 0;
    let all = 0;
    for (let id = 0; id < this.originalCount; id++) {
      const newline = this.newlineOf(id);
      if (newline !== '') all++;
      if (newline === '\r\n') windows++;
    }
    return windows * 2 > all ? '\r\n' : '\n';
  }

  #usualEncoding(): Encoding {
    let found: Encoding = 'windows-1252';
    for (let id = 0; id < this.originalCount; id++) {
      if (!hasSpecialCharacters(this.#originalCharacters(id))) continue;
      if (decode(this.#originalContent(id)).encoding === 'windows-1252') return 'windows-1252';
      found = 'utf-8';
    }
    return found;
  }

  #findSections(hasSections: boolean): void {
    const begin = (name: string, id: LineId) => {
      this.sections.push({ name, ids: [], rev: ++revisions });
      this.#sectionStart.push(id);
    };
    begin('', 0);
    for (let id = 0; id < this.originalCount; id++) {
      const name = hasSections ? sectionName(this.#originalCharacters(id)) : null;
      if (name !== null) begin(name, id);
      this.sections[this.sections.length - 1].ids.push(id);
    }
  }

  #contentEnd(id: LineId): number {
    const [start, end] = [this.#start[id], this.#start[id + 1]];
    if (end === start || this.original[end - 1] !== LF) return end;
    return end - 1 > start && this.original[end - 2] === CR ? end - 2 : end - 1;
  }

  #originalContent(id: LineId): Uint8Array {
    return this.original.subarray(this.#start[id], this.#contentEnd(id));
  }

  #originalCharacters(id: LineId): string {
    return this.#characters.slice(this.#start[id], this.#contentEnd(id));
  }

  isOriginal(id: LineId): boolean {
    return id < this.originalCount;
  }

  /** Whether an original line differs from the file on disk. */
  isEdited(id: LineId): boolean {
    return this.isOriginal(id) && this.#text.has(id);
  }

  originalText(id: LineId): string {
    const characters = this.#originalCharacters(id);
    return hasSpecialCharacters(characters) ? decode(this.#originalContent(id)).text : characters;
  }

  /** The line as it stands now, without its line ending. */
  text(id: LineId): string {
    return this.#text.get(id) ?? this.originalText(id);
  }

  /** The original bytes of a line, with its line ending. */
  originalBytes(id: LineId): Uint8Array {
    return this.original.subarray(this.#start[id], this.#start[id + 1]);
  }

  /** The line ending that a line has of its own. An open last line has none. */
  newlineOf(id: LineId): string {
    return this.isOriginal(id) ? this.#characters.slice(this.#contentEnd(id), this.#start[id + 1]) : this.#newlineOfNew.get(id)!;
  }

  #encodingOf(id: LineId): Encoding {
    const isSpecial = this.isOriginal(id) && hasSpecialCharacters(this.#originalCharacters(id));
    return isSpecial ? decode(this.#originalContent(id)).encoding : this.encoding;
  }

  #newlineToSave(id: LineId, isLast: boolean): string {
    const own = this.newlineOf(id);
    if (!isLast) return own || this.newline;
    const endedOpen = this.originalCount > 0 && this.newlineOf(this.originalCount - 1) === '';
    return !this.isOriginal(id) && endedOpen ? '' : own;
  }

  /** The bytes that a line is saved as. */
  bytes(id: LineId, isLast = false): Uint8Array {
    const newline = this.#newlineToSave(id, isLast);
    const isUntouched = this.isOriginal(id) && !this.#text.has(id);
    if (isUntouched && newline === this.newlineOf(id)) return this.originalBytes(id);
    const content = isUntouched ? this.#originalContent(id) : encode(this.text(id), this.#encodingOf(id));
    return concat([content, encode(newline, 'utf-8')]);
  }

  /** All lines in the order of the file. */
  order(): LineId[] {
    return this.sections.flatMap((s) => s.ids);
  }

  /** The file as it would be saved. */
  toBytes(): Uint8Array<ArrayBuffer> {
    const order = this.order();
    return concat(order.map((id, i) => this.bytes(id, i === order.length - 1)));
  }

  /** Index into `sections` of the section that a line belongs to. */
  sectionOf(id: LineId): number {
    return this.isOriginal(id) ? this.#sectionStart.findLastIndex((start) => start <= id) : this.#sectionOfNew.get(id)!;
  }

  /** Position of a line inside its section, or -1 if it was removed. */
  indexInSection(id: LineId): number {
    const section = this.sectionOf(id);
    const { ids } = this.sections[section];
    const unmoved = id - this.#sectionStart[section];
    return ids[unmoved] === id ? unmoved : ids.indexOf(id);
  }

  /** The line number in the file as it would be saved now, counted from 1. */
  lineNumber(id: LineId): number {
    const before = this.sections.slice(0, this.sectionOf(id));
    return before.reduce((lines, s) => lines + s.ids.length, this.indexInSection(id) + 1);
  }

  /** Registers a new line. It becomes part of the file once a splice puts it somewhere. */
  createLine(text: string, sec: number, newline: string): LineId {
    checkLine(text, this.encoding);
    const id = this.#nextId++;
    this.#put(id, text);
    this.#newlineOfNew.set(id, newline);
    this.#sectionOfNew.set(id, sec);
    return id;
  }

  /** The line ending for a line that is inserted after `id`. */
  newlineAfter(id: LineId | undefined): string {
    return (id !== undefined && this.newlineOf(id)) || this.newline;
  }

  /** Throws if the line can't have this text. */
  checkText(id: LineId, text: string): void {
    checkLine(text, this.#encodingOf(id));
  }

  apply(op: Op): void {
    if (op.t === 'set') this.#set(op.id, op.after);
    else if (op.t === 'splice') this.#splice(op.sec, op.at, op.del, op.ins);
    else {
      this.sections.push({ name: op.name, ids: [op.header], rev: ++revisions });
      this.#sectionOfNew.set(op.header, this.sections.length - 1);
    }
  }

  revert(op: Op): void {
    if (op.t === 'set') this.#set(op.id, op.before);
    else if (op.t === 'splice') this.#splice(op.sec, op.at, op.ins, op.del);
    else this.sections.pop();
  }

  /** False if no line has matched a pattern since the file was opened. Asking again costs nothing, unlike looking for one. */
  everHad(pattern: RegExp): boolean {
    let had = this.#had.get(pattern);
    if (had === undefined) this.#had.set(pattern, (had = pattern.test(this.#characters) || [...this.#text.values()].some((t) => pattern.test(t))));
    return had;
  }

  #put(id: LineId, text: string): void {
    this.#text.set(id, text);
    for (const [pattern, had] of this.#had) if (!had && pattern.test(text)) this.#had.set(pattern, true);
  }

  #set(id: LineId, text: string): void {
    const isOriginalAgain = this.isOriginal(id) && text === this.originalText(id);
    if (isOriginalAgain) this.#text.delete(id);
    else this.#put(id, text);
    this.sections[this.sectionOf(id)].rev = ++revisions;
  }

  #splice(sec: number, at: number, del: LineId[], ins: LineId[]): void {
    const section = this.sections[sec];
    if (del.some((id, i) => section.ids[at + i] !== id)) throw new Error('Internal error: the edit no longer fits the file.');
    section.ids = [...section.ids.slice(0, at), ...ins, ...section.ids.slice(at + del.length)];
    section.rev = ++revisions;
  }
}

/** Where each line starts, and at the end the length of the file. A line includes its line ending. */
function lineStarts(bytes: Uint8Array): Int32Array {
  const starts = [0];
  for (let at = bytes.indexOf(LF); at >= 0; at = bytes.indexOf(LF, at + 1)) starts.push(at + 1);
  if (starts[starts.length - 1] !== bytes.length) starts.push(bytes.length);
  return Int32Array.from(starts);
}

function checkLine(text: string, encoding: Encoding): void {
  if (/[\r\n]/.test(text)) throw new Error('A line can’t contain a line break.');
  encode(text, encoding);
}

const BYTE_ORDER_MARK = 'ï»¿';

/** `[GEO]` gives "GEO". Anything else gives null. */
function sectionName(characters: string): string | null {
  const line = characters.startsWith(BYTE_ORDER_MARK) ? characters.slice(BYTE_ORDER_MARK.length) : characters;
  return /^\s*\[([^\]]+)\]/.exec(line)?.[1].trim().toUpperCase() ?? null;
}
