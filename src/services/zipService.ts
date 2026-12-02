/**
 * ZIP project handling (Android): pick → copy into private cache → extract →
 * strip a single wrapper folder → scan. The ZIP itself is never uploaded.
 *
 * Requires the native module `react-native-zip-archive`, so it only works in a
 * development build / EAS build — not in Expo Go.
 */
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { isPasswordProtected, unzip } from 'react-native-zip-archive';
import { createLocalAdapter } from '../utils/fsAdapters';
import { detectWrapperFolder } from '../utils/pathUtils';
import { ProjectScanResult, scanProject } from '../utils/projectScanner';

export type ZipErrorKind = 'cancelled' | 'not_zip' | 'too_large' | 'copy_failed' | 'password' | 'corrupt' | 'empty' | 'native_missing';

export class ZipError extends Error {
  readonly kind: ZipErrorKind;
  constructor(kind: ZipErrorKind, message: string) {
    super(message);
    this.name = 'ZipError';
    this.kind = kind;
  }
}

export type PickedZip = { uri: string; name: string; size: number | null };

export type PreparedZipProject = {
  zipName: string;
  workDirUri: string;
  extractDirUri: string;
  projectRootUri: string;
  wrapperFolder: string | null;
  scan: ProjectScanResult;
};

const WORK_ROOT_NAME = 'zip-uploads';
export const MAX_ZIP_BYTES = 300 * 1024 * 1024;

function workRootUri(): string {
  const cache = FileSystem.cacheDirectory;
  if (!cache) throw new ZipError('copy_failed', 'The app cache directory is not available on this device.');
  return `${cache.replace(/\/+$/, '')}/${WORK_ROOT_NAME}`;
}

/** react-native-zip-archive expects plain file-system paths, not file:// URIs. */
function toNativePath(uri: string): string {
  const path = uri.replace(/^file:\/\//, '');
  try { return decodeURIComponent(path); } catch { return path; }
}

/** Opens the system document picker for a .zip file. Returns null when cancelled. */
export async function pickZipFile(): Promise<PickedZip | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/zip', 'application/x-zip-compressed', 'application/x-zip', 'application/octet-stream'],
    copyToCacheDirectory: false,
    multiple: false
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const name = asset.name || 'project.zip';
  if (!/\.zip$/i.test(name) && !/zip/i.test(asset.mimeType || '')) {
    throw new ZipError('not_zip', `"${name}" is not a ZIP file. Choose a file ending in .zip.`);
  }
  if (typeof asset.size === 'number' && asset.size > MAX_ZIP_BYTES) {
    throw new ZipError('too_large', `This ZIP is ${(asset.size / 1048576).toFixed(0)} MB. The limit is ${MAX_ZIP_BYTES / 1048576} MB.`);
  }
  return { uri: asset.uri, name, size: typeof asset.size === 'number' ? asset.size : null };
}

/**
 * Opens the document picker for several ZIP files at once. Files that are not ZIPs or are too large are
 * skipped and reported, so one bad file does not lose the rest of the selection.
 */
export async function pickZipFiles(): Promise<{ picked: PickedZip[]; skipped: string[] }> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/zip', 'application/x-zip-compressed', 'application/x-zip', 'application/octet-stream'],
    copyToCacheDirectory: false,
    multiple: true
  });
  if (result.canceled || !result.assets?.length) return { picked: [], skipped: [] };
  const picked: PickedZip[] = [];
  const skipped: string[] = [];
  for (const asset of result.assets) {
    const name = asset.name || 'project.zip';
    if (!/\.zip$/i.test(name) && !/zip/i.test(asset.mimeType || '')) { skipped.push(`${name} (not a ZIP file)`); continue; }
    if (typeof asset.size === 'number' && asset.size > MAX_ZIP_BYTES) { skipped.push(`${name} (larger than ${MAX_ZIP_BYTES / 1048576} MB)`); continue; }
    picked.push({ uri: asset.uri, name, size: typeof asset.size === 'number' ? asset.size : null });
  }
  return { picked, skipped };
}

/** Copies, extracts, unwraps, and scans a picked ZIP. Cleans up on failure. */
export async function prepareZipProject(
  picked: PickedZip,
  onStage?: (stage: 'copying' | 'extracting' | 'scanning') => void
): Promise<PreparedZipProject> {
  const root = workRootUri();
  const workDirUri = `${root}/${Date.now()}`;
  const zipUri = `${workDirUri}/source.zip`;
  const extractDirUri = `${workDirUri}/extracted`;

  try {
    await FileSystem.makeDirectoryAsync(extractDirUri, { intermediates: true });

    onStage?.('copying');
    try {
      await FileSystem.copyAsync({ from: picked.uri, to: zipUri });
    } catch {
      throw new ZipError('copy_failed', 'Could not copy the ZIP into app storage. Check free space and try again.');
    }

    onStage?.('extracting');
    let locked = false;
    try {
      locked = await isPasswordProtected(toNativePath(zipUri));
    } catch (error) {
      if (isNativeModuleMissing(error)) throw nativeMissingError();
      throw new ZipError('corrupt', 'This ZIP file is damaged or is not a valid ZIP archive.');
    }
    if (locked) throw new ZipError('password', 'This ZIP is password-protected. Extract it on a computer and upload the folder or an unprotected ZIP.');

    try {
      await unzip(toNativePath(zipUri), toNativePath(extractDirUri), 'UTF-8');
    } catch (error) {
      if (isNativeModuleMissing(error)) throw nativeMissingError();
      throw new ZipError('corrupt', 'The ZIP could not be extracted. It may be damaged or use an unsupported format.');
    }

    // The ZIP is no longer needed once extracted.
    await FileSystem.deleteAsync(zipUri, { idempotent: true });

    onStage?.('scanning');
    const adapter = createLocalAdapter();
    const rootEntries = await adapter.list(extractDirUri);
    const wrapperFolder = detectWrapperFolder(rootEntries);
    const projectRootUri = wrapperFolder ? `${extractDirUri}/${encodeURIComponent(wrapperFolder)}` : extractDirUri;
    const displayName = wrapperFolder || picked.name.replace(/\.zip$/i, '');

    const scan = await scanProject(adapter, projectRootUri, displayName);
    if (scan.files.length === 0) {
      throw new ZipError('empty', 'The ZIP is empty, or it only contains excluded folders such as node_modules or .git.');
    }

    return { zipName: picked.name, workDirUri, extractDirUri, projectRootUri, wrapperFolder, scan };
  } catch (error) {
    await FileSystem.deleteAsync(workDirUri, { idempotent: true }).catch(() => undefined);
    throw error;
  }
}

/** Deletes one prepared ZIP's extracted files. */
export async function cleanupZipProject(project: Pick<PreparedZipProject, 'workDirUri'> | null): Promise<void> {
  if (!project) return;
  await FileSystem.deleteAsync(project.workDirUri, { idempotent: true }).catch(() => undefined);
}

/** Removes leftovers from earlier sessions (call when the upload screen opens). */
export async function cleanupAllZipWork(): Promise<void> {
  try {
    await FileSystem.deleteAsync(workRootUri(), { idempotent: true });
  } catch {
    // Nothing to clean.
  }
}

function isNativeModuleMissing(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /null is not an object|cannot read propert(y|ies) of null|native module|RNZipArchive/i.test(message);
}

function nativeMissingError(): ZipError {
  return new ZipError('native_missing', 'ZIP extraction needs the development build of this app. It does not work in Expo Go — see README "Development build".');
}
