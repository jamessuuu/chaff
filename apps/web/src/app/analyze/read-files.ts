/**
 * Client-side file reading for /analyze (SPEC §9/§10): everything here runs
 * in the visitor's browser and never touches the network. Three entry
 * points feed the same `PickedFile[]` shape into the Worker: paste, a
 * `<input webkitdirectory>` fallback, and drag-and-drop (preferring the
 * File System Access API — `DataTransferItem.getAsFileSystemHandle` — with
 * a `webkitGetAsEntry` fallback for browsers that don't have it).
 *
 * Per-file 2 MB cap (SPEC §9: "the page never freezes the main thread"):
 * oversized files are skipped with the file named, not silently dropped.
 */

// Noise no context-analysis tool wants to see; `.claude` is kept — it is
// exactly the directory this tool exists to read.
const SKIP_DIR_NAMES = new Set(["node_modules", ".git", ".next", "out", "dist", ".DS_Store"]);
export const MAX_FILE_BYTES = 2 * 1024 * 1024;

export interface PickedFile {
  path: string;
  text: string;
}

export interface ReadOutcome {
  files: PickedFile[];
  /** File names skipped for being over the 2 MB cap or unreadable. */
  skipped: string[];
}

function isTextLike(name: string): boolean {
  // Broad allowlist by extension, plus dotfiles/extensionless files
  // (CLAUDE.md, AGENTS.md, MEMORY.md, .mcp.json all pass either rule).
  return /\.(md|mdx|json|ya?ml|txt)$/i.test(name) || !name.includes(".") || name.startsWith(".");
}

function stripFirstSegment(path: string): string {
  const idx = path.indexOf("/");
  return idx === -1 ? path : path.slice(idx + 1);
}

async function readFile(file: File, path: string, out: ReadOutcome): Promise<void> {
  if (SKIP_DIR_NAMES.has(file.name) || !isTextLike(file.name)) return;
  if (file.size > MAX_FILE_BYTES) {
    out.skipped.push(path);
    return;
  }
  try {
    const text = await file.text();
    out.files.push({ path, text });
  } catch {
    out.skipped.push(path);
  }
}

/** `<input type="file" webkitdirectory multiple>` or a plain multi-file `<input>`. */
export async function readFileList(list: FileList): Promise<ReadOutcome> {
  const out: ReadOutcome = { files: [], skipped: [] };
  for (const file of Array.from(list)) {
    const relPath = file.webkitRelativePath.length > 0 ? file.webkitRelativePath : file.name;
    const path = file.webkitRelativePath.length > 0 ? stripFirstSegment(relPath) : relPath;
    const segments = path.split("/");
    if (segments.some((s) => SKIP_DIR_NAMES.has(s))) continue;
    await readFile(file, path, out);
  }
  return out;
}

// --- File System Access API (preferred) ---------------------------------

async function walkDirectoryHandle(
  handle: FileSystemDirectoryHandle,
  prefix: string,
  out: ReadOutcome
): Promise<void> {
  if (SKIP_DIR_NAMES.has(handle.name)) return;
  for await (const entry of handle.values()) {
    const path = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === "directory") {
      // `FileSystemHandle.kind` is not declared as a discriminant in TS's
      // lib.dom.d.ts, so the union does not narrow automatically here.
      await walkDirectoryHandle(entry as FileSystemDirectoryHandle, path, out);
    } else {
      if (SKIP_DIR_NAMES.has(entry.name)) continue;
      const file = await (entry as FileSystemFileHandle).getFile();
      await readFile(file, path, out);
    }
  }
}

// --- webkitGetAsEntry fallback (older DataTransfer API) -----------------

async function readEntryFile(entry: FileSystemFileEntry, path: string, out: ReadOutcome): Promise<void> {
  const file = await new Promise<File>((resolve, reject) => {
    entry.file(resolve, reject);
  });
  await readFile(file, path, out);
}

async function readAllEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  const all: FileSystemEntry[] = [];
  // readEntries is paginated by spec — must be called repeatedly until empty.
  // Sequential by necessity: each call continues from where the last left off.
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) break;
    all.push(...batch);
  }
  return all;
}

async function walkFileSystemEntry(entry: FileSystemEntry, prefix: string, out: ReadOutcome): Promise<void> {
  const path = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name;
  if (SKIP_DIR_NAMES.has(entry.name)) return;
  if (entry.isFile) {
    await readEntryFile(entry as FileSystemFileEntry, path, out);
    return;
  }
  if (entry.isDirectory) {
    const children = await readAllEntries((entry as FileSystemDirectoryEntry).createReader());
    // Sequential (not Promise.all): keeps read order deterministic and
    // avoids opening every file in a large drop at once.
    for (const child of children) {
      await walkFileSystemEntry(child, path, out);
    }
  }
}

/** Drag-and-drop: prefers the File System Access API, falls back to `webkitGetAsEntry`, falls back to a flat file. */
export async function readDataTransfer(dt: DataTransfer): Promise<ReadOutcome> {
  const out: ReadOutcome = { files: [], skipped: [] };
  const items = Array.from(dt.items).filter((i) => i.kind === "file");

  // Sequential (not Promise.all): drop-zone scale is small, and it keeps
  // file read order deterministic.
  for (const item of items) {
    if (typeof item.getAsFileSystemHandle === "function") {
      const handle = await item.getAsFileSystemHandle();
      if (handle === null) continue;
      if (handle.kind === "directory") {
        await walkDirectoryHandle(handle as FileSystemDirectoryHandle, "", out);
      } else {
        const file = await (handle as FileSystemFileHandle).getFile();
        await readFile(file, file.name, out);
      }
      continue;
    }

    const entry = item.webkitGetAsEntry();
    if (entry !== null) {
      await walkFileSystemEntry(entry, "", out);
      continue;
    }

    const file = item.getAsFile();
    if (file !== null) {
      await readFile(file, file.name, out);
    }
  }
  return out;
}

export function supportsDirectoryPicker(): boolean {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
}

export async function pickDirectory(): Promise<ReadOutcome> {
  if (typeof window.showDirectoryPicker !== "function") {
    throw new Error("File System Access API unavailable — use the webkitdirectory fallback instead");
  }
  const handle = await window.showDirectoryPicker();
  const out: ReadOutcome = { files: [], skipped: [] };
  await walkDirectoryHandle(handle, "", out);
  return out;
}
