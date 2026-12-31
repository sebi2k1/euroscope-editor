/** What the browser is able to do with files. The types of TypeScript don't have these functions yet. */
interface PickerWindow {
  showOpenFilePicker?: (options: object) => Promise<FileSystemFileHandle[]>;
  showDirectoryPicker?: (options: object) => Promise<FileSystemDirectoryHandle>;
  showSaveFilePicker?: (options: object) => Promise<FileSystemFileHandle>;
}

export const pickers = globalThis as unknown as PickerWindow;

/** True if this browser can write changes straight into the opened file. */
export const canSaveInPlace = (): boolean => pickers.showOpenFilePicker !== undefined;

/** True where the page is shown as a preview inside another one. Browsers don't open file dialogs there. */
export const isPreview = window !== window.top;

/** Waits for a dialog. Undefined means that the person closed it without a choice. */
export async function chosen<T>(dialog: Promise<T>): Promise<T | undefined> {
  try {
    return await dialog;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return undefined;
    throw e;
  }
}
