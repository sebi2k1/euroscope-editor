import type { LineDoc, LineId } from '../files/linedoc.ts';
import { byId } from '../lists.ts';
import { ParsedFile } from './cache.ts';
import { parseFreetext, parseGround, parsePositions, type Label, type Piece, type Position } from './ese.ts';
import { parseProcedures, type Procedure } from './procedures.ts';
import type { BadLine } from './section.ts';

/** What the .ese file contains. */
export class EseModel {
  readonly doc: LineDoc;
  #file: ParsedFile;

  constructor(doc: LineDoc) {
    this.doc = doc;
    this.#file = new ParsedFile(doc);
  }

  get pieces(): Piece[] {
    return this.#file.all('GROUND', parseGround).items;
  }

  piece(id: LineId): Piece | undefined {
    return byId(this.pieces).get(id);
  }

  get labels(): Label[] {
    return this.#file.all('FREETEXT', parseFreetext).items;
  }

  label(id: LineId): Label | undefined {
    return byId(this.labels).get(id);
  }

  /** SIDs and STARs. */
  get procedures(): Procedure[] {
    return this.#file.all('SIDSSTARS', (doc, section) => ({ items: parseProcedures(doc, section), bad: [] })).items;
  }

  get positions(): Position[] {
    return this.#file.all('POSITIONS', parsePositions).items;
  }

  /** Lines that can't be read, in the sections that this app draws. */
  get bad(): BadLine[] {
    return [...this.#file.all('GROUND', parseGround).bad, ...this.#file.all('FREETEXT', parseFreetext).bad];
  }
}
