/**
 * Download repositories (ZIP of a branch/tag/commit) and single files to the phone.
 * Files are first downloaded to the app cache, then copied into a folder the user picks with
 * Android's folder picker (Storage Access Framework), so no storage permission is needed.
 */
import * as FileSystem from 'expo-file-system/legacy';
import { pickSafFolder } from '../utils/fsAdapters';
import { usePrefsStore } from '../store/prefsStore';

const API_BASE = 'https://api.github.com';
export const SAVE_LIMIT_BYTES = 150 * 1024 * 1024; // base64 copy goes through memory; keep it safe

export type DownloadProgress = (fraction: number) => void;
export type SavedFile = { fileName: string; folderName: string; size: number };

const safeName = (value: string) => value.replace(/[^\w.\-]+/g, '-').replace(/^-+|-+$/g, '') || 'download';
const encodeRef = (ref: string) => ref.split('/').filter(Boolean).map(encodeURIComponent).join('/');

async function downloadToCache(url: string, fileName: string, headers: Record<string, string>, onProgress?: DownloadProgress): Promise<{ uri: string; size: number }> {
  if (!FileSystem.cacheDirectory) throw new Error('This device has no cache folder available.');
  const target = `${FileSystem.cacheDirectory}${fileName}`;
  await FileSystem.deleteAsync(target, { idempotent: true });
  const task = FileSystem.createDownloadResumable(url, target, { headers }, (p) => {
    if (onProgress && p.totalBytesExpectedToWrite > 0) onProgress(p.totalBytesWritten / p.totalBytesExpectedToWrite);
  });
  let result: FileSystem.FileSystemDownloadResult | undefined;
  try {
    result = await task.downloadAsync();
  } catch {
    throw new Error('The download failed. Check your internet connection and try again.');
  }
  if (!result || result.status < 200 || result.status >= 300) {
    await FileSystem.deleteAsync(target, { idempotent: true });
    const status = result?.status;
    throw new Error(status === 404 ? 'Not found, or your account has no access to this repository.' : status === 401 ? 'Your GitHub session is no longer valid. Reconnect in Settings.' : status === 403 ? 'GitHub refused the download (permission or rate limit).' : `Download failed (HTTP ${status ?? 'unknown'}).`);
  }
  const info = await FileSystem.getInfoAsync(result.uri);
  return { uri: result.uri, size: info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0 };
}

/** Copies a cached file into a user-chosen folder. Remembers the folder for next time. */
async function saveToChosenFolder(cacheUri: string, fileName: string, mime: string): Promise<SavedFile> {
  const prefs = usePrefsStore.getState();
  const info = await FileSystem.getInfoAsync(cacheUri);
  const size = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
  if (size > SAVE_LIMIT_BYTES) throw new Error(`This file is ${(size / 1048576).toFixed(0)} MB. Saving is limited to ${SAVE_LIMIT_BYTES / 1048576} MB in the app.`);

  const base64 = await FileSystem.readAsStringAsync(cacheUri, { encoding: FileSystem.EncodingType.Base64 });
  const baseName = mime === 'application/zip' ? fileName.replace(/\.zip$/i, '') : fileName;

  const tryWrite = async (folder: { uri: string; name: string }): Promise<SavedFile> => {
    const destination = await FileSystem.StorageAccessFramework.createFileAsync(folder.uri, baseName, mime);
    await FileSystem.writeAsStringAsync(destination, base64, { encoding: FileSystem.EncodingType.Base64 });
    return { fileName, folderName: folder.name, size };
  };

  const remembered = prefs.downloadFolder;
  if (remembered) {
    try { return await tryWrite(remembered); } catch { /* permission lost or folder removed: ask again */ }
  }
  const picked = await pickSafFolder();
  if (!picked) throw new Error('No folder selected. The download was not saved.');
  const saved = await tryWrite(picked);
  prefs.setDownloadFolder(picked);
  return saved;
}

/** Download a repository snapshot (branch, tag or commit) as a ZIP and save it to the device. */
export async function downloadRepositoryZip(token: string, owner: string, name: string, ref: string, onProgress?: DownloadProgress): Promise<SavedFile> {
  const fileName = `${safeName(name)}-${safeName(ref)}.zip`;
  const url = `${API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/zipball/${encodeRef(ref)}`;
  try {
    const { uri } = await downloadToCache(url, fileName, { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }, onProgress);
    return await saveToChosenFolder(uri, fileName, 'application/zip');
  } finally {
    if (FileSystem.cacheDirectory) await FileSystem.deleteAsync(`${FileSystem.cacheDirectory}${fileName}`, { idempotent: true }).catch(() => undefined);
  }
}

/** Download one file (the contents API's temporary download URL works for private repositories too). */
export async function downloadSingleFile(url: string, fileName: string, onProgress?: DownloadProgress): Promise<SavedFile> {
  const cacheName = `dl-${Date.now()}-${safeName(fileName)}`;
  try {
    const { uri } = await downloadToCache(url, cacheName, {}, onProgress);
    return await saveToChosenFolder(uri, fileName, 'application/octet-stream');
  } finally {
    if (FileSystem.cacheDirectory) await FileSystem.deleteAsync(`${FileSystem.cacheDirectory}${cacheName}`, { idempotent: true }).catch(() => undefined);
  }
}
