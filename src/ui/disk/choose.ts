import { chosen, isPreview, pickers } from './browser.ts';
import { fromHandle, readEntry, readFolder, withoutPatches } from './folders.ts';
import { toFound, type Found } from './found.ts';

export async function pickFiles(): Promise<Found[]> {
  if (!pickers.showOpenFilePicker) return askInput(() => {});
  const handles = await chosen(pickers.showOpenFilePicker({ multiple: true }));
  return handles ? some(await Promise.all(handles.map(fromHandle))) : [];
}

export async function pickFolder(): Promise<Found[]> {
  if (!pickers.showDirectoryPicker) return askFolder();
  const folder = await chosen(pickers.showDirectoryPicker({ mode: 'read' }));
  return folder ? some(await readFolder(folder)) : [];
}

/** The classic dialog also opens folders that the browser keeps pages from changing, like AppData. */
export const pickFolderToRead = async (): Promise<Found[]> => (await askFolder()).map((f) => ({ ...f, locked: true }));

/** Files and folders dropped on the page. Has to be called while the drop event is being handled. */
export async function fromDrop(data: DataTransfer): Promise<Found[]> {
  // These are only there during the event, so all of them are taken before the first wait.
  const dropped = ([...data.items] as DroppedItem[])
    .filter((item) => item.kind === 'file')
    .map((item) => ({ handle: item.getAsFileSystemHandle?.().catch(() => null), entry: item.webkitGetAsEntry(), file: item.getAsFile() }));
  const found = await Promise.all(dropped.map(async ({ handle, entry, file }) => readDropped(await handle, entry, file)));
  return dropped.length === 0 ? [] : some(found.flat());
}

type DroppedItem = DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> };

async function readDropped(handle: FileSystemHandle | null | undefined, entry: FileSystemEntry | null, file: File | null): Promise<(Found | null)[]> {
  if (handle?.kind === 'directory') return readFolder(handle as FileSystemDirectoryHandle);
  if (handle) return [await fromHandle(handle as FileSystemFileHandle)];
  if (entry?.isDirectory) return readEntry(entry as FileSystemDirectoryEntry);
  return file ? [await fromFile(file)] : [];
}

/** Someone who chose something waits for it to open. */
function some(found: readonly (Found | null)[]): Found[] {
  const ours = found.filter((f) => f !== null);
  if (ours.length === 0) throw new Error('No EuroScope file among these.');
  return ours;
}

const askFolder = async (): Promise<Found[]> => withoutPatches(await askInput((input) => (input.webkitdirectory = true)));

/** The dialog that every browser has. It only lets the page read. */
function askInput(setUp: (input: HTMLInputElement) => void): Promise<Found[]> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    setUp(input);
    input.onchange = () => {
      input.remove();
      Promise.all([...(input.files ?? [])].map(fromFile)).then(some).then(resolve, reject);
    };
    input.oncancel = () => {
      input.remove();
      resolve([]);
    };
    // In the page, because the browser forgets an input that nobody holds, even while its dialog is open.
    document.head.append(input);
    input.click();
  });
}

/** Paths begin inside the chosen folder, so that they look the same in every browser. */
const fromFile = (file: File): Promise<Found | null> => toFound(file.webkitRelativePath.replace(/^[^/]+\//, '') || file.name, file, { single: !file.webkitRelativePath });

const canAskForPlace = (): boolean => !isPreview && pickers.showSaveFilePicker !== undefined;

/** True if a file is written to the disk by saving it. Otherwise it is downloaded. */
export const savesInPlace = (file: { handle?: FileSystemFileHandle; fresh?: object }): boolean => file.handle !== undefined || (file.fresh !== undefined && canAskForPlace());

/** Browsers show their dialogs only for a few seconds after a click. Then it takes another one. */
export const needsClick = (): boolean => canAskForPlace() && navigator.userActivation?.isActive === false;

/** Asks where a new file goes. Null means the person thought better of it, undefined that the browser can't ask. */
export async function askNewFile(name: string, near?: FileSystemFileHandle): Promise<FileSystemFileHandle | null | undefined> {
  if (!canAskForPlace()) return undefined;
  const options = { suggestedName: name, types: [{ description: 'Scenario', accept: { 'text/plain': ['.txt'] } }], ...(near && { startIn: near }) };
  try {
    return (await chosen(pickers.showSaveFilePicker!(options))) ?? null;
  } catch (e) {
    console.warn(e);
    return undefined;
  }
}
