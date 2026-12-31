import { diff, type Hunk } from '../../core/files/diff.ts';
import { History, type Change } from '../../core/files/history.ts';
import type { LineDoc } from '../../core/files/linedoc.ts';
import type { Label } from '../../core/sector/ese.ts';
import type { EseModel } from '../../core/sector/ese-model.ts';
import type { SctModel } from '../../core/sector/sct-model.ts';
import type { Found } from '../disk/found.ts';
import { isSameContent, type Stamp } from '../disk/write.ts';
import { onceForEachRevision } from './cache.ts';

export interface OpenFile {
  kind: 'ese' | 'sct' | 'asr' | 'grp' | 'symbology' | 'prf' | 'scenario';
  path: string;
  name: string;
  doc: LineDoc;
  handle?: FileSystemFileHandle;
  /** The browser keeps pages from changing this file, so it can only be downloaded. */
  locked?: boolean;
  /** Chosen by itself, not with its folder. */
  single?: boolean;
  /** The file on disk as we last saw it, to notice changes made by other programs. */
  stamp: Stamp;
  /** The newest change that is already on disk. */
  saved: Change | undefined;
  /** What is on disk, after it was saved here. Before that, it is what the file was opened with. */
  onDisk?: Uint8Array;
  /** Has no file yet. Saving asks for its name and place, first in the folder of this one. */
  fresh?: { near?: FileSystemFileHandle };
}

export type SectorFile<Model> = OpenFile & { readonly model: Model };

/** Stands for a change that can no longer be undone and isn't on disk either. */
export const NOT_SAVED: Change = { label: '', steps: [] };

/** The files that are open, and how they differ from those on disk. */
export class Files {
  readonly history = new History();
  ese: SectorFile<EseModel> | null = null;
  sct: SectorFile<SctModel> | null = null;
  /** The file with the maps of Ground Radar in use, and all that were found. Packages come with one for the day and one for the night. */
  radarMaps: OpenFile | null = null;
  allRadarMaps: OpenFile[] = [];
  screens: OpenFile[] = [];
  scenarios: OpenFile[] = [];
  /** Each profile brings its own colours and plugin maps, for example for the day and the night. */
  profiles: OpenFile[] = [];
  symbologies: OpenFile[] = [];
  /** Further .ese and .sct files found in the folder. */
  others: Found[] = [];

  /** All that can be changed. */
  get all(): OpenFile[] {
    return [this.ese, this.sct, this.radarMaps, ...this.screens, ...this.scenarios].filter((f) => f !== null);
  }

  /** True once there is a file to look at. */
  get ready(): boolean {
    return this.all.length > 0;
  }

  /** Both sector files have texts for the map. */
  sourceOf(label: Label): 'ese' | 'sct' {
    return this.ese?.model.label(label.id) === label ? 'ese' : 'sct';
  }

  isChanged(file: OpenFile): boolean {
    return this.history.lastFor(file.doc) !== file.saved;
  }

  /** Files whose content differs from the file on disk. */
  get unsaved(): OpenFile[] {
    return this.all.filter((f) => this.isChanged(f));
  }

  /** All changes since the file was opened, saved or not. */
  readonly hunksOf: (file: OpenFile) => Hunk[] = onceForEachRevision(diff);

  /** Undo steps reach across files, so when one of them is replaced, none can be undone any more. */
  forgetHistory(): void {
    const changed = this.unsaved;
    this.history.clear();
    for (const f of this.all) f.saved = changed.includes(f) ? NOT_SAVED : undefined;
  }

  /** Files that were chosen by themselves may have the name of another one that is open. Then they get a path of their own. */
  async tellApart(open: readonly OpenFile[], fresh: readonly OpenFile[]): Promise<void> {
    const known = [...open];
    for (const f of fresh) {
      const twin = () => known.find((k) => k.path === f.path);
      while (f.single && twin() && !(await this.#isSame(twin()!, f))) f.path = f.doc.name = `…/${f.path}`;
      known.push(f);
    }
  }

  /** Without handles, only one that would hide unsaved work has to be told apart. */
  #isSame(open: OpenFile, fresh: OpenFile): boolean | Promise<boolean> {
    if (open.handle && fresh.handle) return open.handle.isSameEntry(fresh.handle);
    return !this.isChanged(open) || isSameContent(open.onDisk ?? open.doc.original, fresh.doc.original);
  }

  /** The files of both lists by their paths. One that is open and changed stays as it is. */
  joined(open: readonly OpenFile[], fresh: readonly OpenFile[]): OpenFile[] {
    const known = new Map(open.map((f) => [f.path, f]));
    for (const f of fresh) {
      const before = known.get(f.path);
      if (!before || !this.isChanged(before)) known.set(f.path, f);
    }
    return [...known.values()].sort((a, b) => a.path.localeCompare(b.path));
  }
}
