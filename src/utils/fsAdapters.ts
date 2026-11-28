/**
 * Android file-system adapters for the project scanner and uploader.
 *
 * Folder detection on SAF (content://) URIs is done in layers, because the
 * legacy `getInfoAsync` does not reliably report SAF folders as directories:
 *   1. New Expo FileSystem API (`Directory#list()`), which knows each entry's type
 *      from the document provider. Works in Expo Go and dev builds (SDK 54).
 *   2. Legacy fallback: `getInfoAsync`, and if that does not say "directory",
 *      probe the entry with `StorageAccessFramework.readDirectoryAsync`.
 */
import * as NewFileSystem from 'expo-file-system';
import * as FileSystem from 'expo-file-system/legacy';
import { DirEntry, FsAdapter, ScannedFile } from './projectScanner';

const INFO_BATCH = 6;

/** Display name of a SAF URI: content://…/document/primary%3AProjects%2FMyApp → MyApp */
export function safDisplayName(uri: string): string {
  const last = uri.split('/').pop() || uri;
  let decoded = last;
  try { decoded = decodeURIComponent(last); } catch { /* keep raw */ }
  const tail = decoded.split('/').pop() || decoded;
  return tail.includes(':') ? tail.split(':').pop() || tail : tail;
}

/** Document id of a SAF URI (`primary:Projects/MyApp/src`), or null if not parseable. */
export function safDocumentId(uri: string): string | null {
  const match = uri.match(/\/(?:document|tree)\/([^/]+)$/);
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return null; }
}

/**
 * True when `childUri` is a direct or nested child of `parentUri`.
 * Only path-like document ids (`primary:A/B`) can be checked; opaque ids
 * (some providers use `msf:123`) are accepted and protected by name validation.
 */
export function isSafDescendant(parentUri: string, childUri: string): boolean {
  const parent = safDocumentId(parentUri);
  const child = safDocumentId(childUri);
  if (!parent || !child) return true;
  if (child === parent) return false;
  if (parent.endsWith(':')) return child.startsWith(parent); // storage root, e.g. "primary:"
  // Path-based ids (`primary:Projects/MyApp/src`) can be checked exactly.
  if (child.includes('/')) return child.startsWith(`${parent}/`);
  // Opaque ids (e.g. `msf:1234` from the Downloads provider) cannot be compared.
  return true;
}

async function inBatches<T, R>(items: T[], size: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const output: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    output.push(...await Promise.all(items.slice(i, i + size).map(worker)));
  }
  return output;
}

// ---------------------------------------------------------------------------
// Dependencies (injectable so the logic can be tested without a device)
// ---------------------------------------------------------------------------

type NewFsEntry = { uri: string; name?: string; size?: number | null };
type NewDirectoryCtor = new (uri: string) => { list(): NewFsEntry[] };

export type SafDeps = {
  /** New-API Directory class, if available. */
  Directory?: NewDirectoryCtor;
  readDirectory: (uri: string) => Promise<string[]>;
  getInfo: (uri: string) => Promise<{ exists: boolean; isDirectory?: boolean; size?: number }>;
};

const defaultDeps: SafDeps = {
  Directory: (NewFileSystem as unknown as { Directory?: NewDirectoryCtor }).Directory,
  readDirectory: (uri) => FileSystem.StorageAccessFramework.readDirectoryAsync(uri),
  getInfo: async (uri) => {
    const info = await FileSystem.getInfoAsync(uri);
    return { exists: info.exists, isDirectory: info.isDirectory, size: info.exists && typeof (info as { size?: number }).size === 'number' ? (info as { size?: number }).size : undefined };
  }
};

/** Layer 1: new API. Returns null if unavailable or it fails, so the legacy path runs. */
function listWithNewApi(deps: SafDeps, directoryUri: string): DirEntry[] | null {
  const DirectoryClass = deps.Directory;
  if (!DirectoryClass) return null;
  try {
    const items = new DirectoryClass(directoryUri).list();
    return items.map((item) => {
      const isDirectory = item instanceof DirectoryClass;
      let size = 0;
      if (!isDirectory) {
        try { size = typeof item.size === 'number' ? item.size : 0; } catch { size = 0; }
      }
      return { uri: item.uri, name: item.name || safDisplayName(item.uri), isDirectory, size };
    });
  } catch {
    return null;
  }
}

/** Layer 2: legacy listing with a directory probe for every entry. */
async function listWithLegacyApi(deps: SafDeps, directoryUri: string): Promise<DirEntry[]> {
  let children: string[];
  try {
    children = await deps.readDirectory(directoryUri);
  } catch {
    throw new Error('Android denied access to the selected folder. Select it again to restore access.');
  }
  const entries = await inBatches(children, INFO_BATCH, async (uri): Promise<DirEntry | null> => {
    const name = safDisplayName(uri);
    let info: { exists: boolean; isDirectory?: boolean; size?: number } = { exists: false };
    try { info = await deps.getInfo(uri); } catch { /* probe below */ }
    if (info.isDirectory) return { uri, name, isDirectory: true, size: 0 };

    // getInfoAsync often says "not a directory" (or "does not exist") for SAF folders,
    // so ask the provider for the entry's children.
    try {
      const grandChildren = await deps.readDirectory(uri);
      const realChildren = grandChildren.filter((child) => child !== uri && isSafDescendant(uri, child));
      if (realChildren.length > 0) return { uri, name, isDirectory: true, size: 0 };
      // An empty list: an empty folder if the entry can't be opened as a file.
      if (!info.exists) return { uri, name, isDirectory: true, size: 0 };
    } catch {
      // Listing failed → it is a file.
    }
    if (!info.exists) return null;
    return { uri, name, isDirectory: false, size: typeof info.size === 'number' ? info.size : 0 };
  });
  return entries.filter((entry): entry is DirEntry => entry !== null);
}

export function createSafAdapter(rootUri: string, deps: SafDeps = defaultDeps): FsAdapter {
  return {
    kind: 'saf',
    async list(directoryUri: string): Promise<DirEntry[]> {
      const entries = listWithNewApi(deps, directoryUri) ?? await listWithLegacyApi(deps, directoryUri);
      // Drop anything that is not inside the folder being listed (path-escape protection).
      return entries.filter((entry) => entry.uri !== directoryUri && isSafDescendant(directoryUri, entry.uri) && isSafDescendant(rootUri, entry.uri));
    }
  };
}

export function createLocalAdapter(): FsAdapter {
  return {
    kind: 'local',
    async list(directoryUri: string): Promise<DirEntry[]> {
      const base = directoryUri.replace(/\/+$/, '');
      const names = await FileSystem.readDirectoryAsync(base);
      const entries = await inBatches(names, INFO_BATCH, async (name): Promise<DirEntry | null> => {
        if (!name || name === '.' || name === '..' || name.includes('/')) return null;
        const uri = `${base}/${encodeURIComponent(name)}`;
        try {
          const info = await FileSystem.getInfoAsync(uri);
          if (!info.exists) return null;
          return {
            uri,
            name,
            isDirectory: Boolean(info.isDirectory),
            size: !info.isDirectory && typeof info.size === 'number' ? info.size : 0
          };
        } catch {
          return null;
        }
      });
      return entries.filter((entry): entry is DirEntry => entry !== null);
    }
  };
}

/** Reads any scanned file (SAF or local) as Base64 — works for text and binary files. */
export async function readFileBase64(file: Pick<ScannedFile, 'absolutePath'>): Promise<string> {
  return FileSystem.readAsStringAsync(file.absolutePath, { encoding: FileSystem.EncodingType.Base64 });
}

/** Reads a scanned file as UTF-8 text (used for credential detection). */
export async function readFileText(file: Pick<ScannedFile, 'absolutePath'>): Promise<string> {
  return FileSystem.readAsStringAsync(file.absolutePath, { encoding: FileSystem.EncodingType.UTF8 });
}

/** Opens the Android SAF folder picker. Returns the tree URI, or null when cancelled. */
export async function pickSafFolder(): Promise<{ uri: string; name: string } | null> {
  const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permission.granted || !permission.directoryUri) return null;
  return { uri: permission.directoryUri, name: safDisplayName(permission.directoryUri) || 'Selected folder' };
}
