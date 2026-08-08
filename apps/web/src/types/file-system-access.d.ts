/**
 * File System Access API augmentations — TypeScript's bundled `lib.dom.d.ts`
 * ships `FileSystemHandle`/`FileSystemDirectoryHandle`/`FileSystemFileHandle`
 * but omits the async-iteration methods, `Window.showDirectoryPicker`, and
 * `DataTransferItem.getAsFileSystemHandle`. All optional — every call site
 * feature-detects before using them (SPEC §10: File System Access API with a
 * `webkitdirectory` fallback for browsers that don't have it).
 */
export {};

declare global {
  interface FileSystemDirectoryHandle {
    keys(): AsyncIterableIterator<string>;
    values(): AsyncIterableIterator<FileSystemHandle>;
    entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
  }

  interface Window {
    showDirectoryPicker?: (options?: { mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;
  }

  interface DataTransferItem {
    getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
  }

  interface HTMLInputElement {
    /** Non-standard directory-select attribute, set imperatively/via JSX spread since React does not model it. */
    webkitdirectory: boolean;
  }
}
