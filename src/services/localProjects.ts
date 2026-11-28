import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createSafAdapter } from '../utils/fsAdapters';

const LAST_FOLDER_KEY = 'github-manager.local-project-folder.v1';
const MAX_ENTRIES = 1500;
const MAX_DEPTH = 20;

export type ProjectEntry = {
  id: string;
  uri: string;
  name: string;
  relativePath: string;
  isDirectory: boolean;
  size: number;
  depth: number;
  included: boolean;
  defaultExcluded: boolean;
};

export type ProjectScan = {
  rootUri: string;
  rootName: string;
  entries: ProjectEntry[];
  truncated: boolean;
};

const EXCLUDED_DIRECTORY_NAMES = new Set([
  '.git', 'node_modules', '.expo', '.next', 'dist', 'build', 'coverage',
  '.dart_tool', '.gradle', 'Pods', '__pycache__', '.venv', 'venv'
]);

const EXCLUDED_FILE_NAMES = new Set([
  '.env', '.env.local', '.env.development', '.env.production',
  'id_rsa', 'id_ed25519', 'credentials.json', 'secrets.json'
]);

function getName(uri: string): string {
  const last = uri.split('/').pop() || uri;
  let decoded = last;
  try { decoded = decodeURIComponent(last); } catch { /* Keep the original URI segment. */ }
  const name = decoded.split('/').pop() || decoded;
  return name.includes(':') ? name.split(':').pop() || name : name;
}

function shouldExclude(name: string, isDirectory: boolean): boolean {
  if (isDirectory && EXCLUDED_DIRECTORY_NAMES.has(name)) return true;
  if (!isDirectory && EXCLUDED_FILE_NAMES.has(name)) return true;
  if (!isDirectory && (/^\.env(?:\..*)?$/.test(name) || /\.(pem|key|p12|pfx)$/i.test(name))) return true;
  return false;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function chooseProjectFolder(): Promise<string | null> {
  if (Platform.OS !== 'android') {
    throw new Error('Folder selection in this version is available on Android.');
  }
  const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permission.granted || !permission.directoryUri) return null;
  await SecureStore.setItemAsync(LAST_FOLDER_KEY, permission.directoryUri);
  return permission.directoryUri;
}

export async function getLastProjectFolder(): Promise<string | null> {
  return SecureStore.getItemAsync(LAST_FOLDER_KEY);
}

export async function forgetLastProjectFolder(): Promise<void> {
  await SecureStore.deleteItemAsync(LAST_FOLDER_KEY);
}

export async function scanProjectFolder(rootUri: string): Promise<ProjectScan> {
  try {
    await FileSystem.StorageAccessFramework.readDirectoryAsync(rootUri);
  } catch {
    throw new Error('The selected folder is no longer available. Select it again to restore access.');
  }

  const rootName = getName(rootUri) || 'Selected project';
  const adapter = createSafAdapter(rootUri);
  const entries: ProjectEntry[] = [];
  let truncated = false;

  async function visit(directoryUri: string, parentPath: string, depth: number): Promise<void> {
    if (depth > MAX_DEPTH || entries.length >= MAX_ENTRIES) {
      truncated = true;
      return;
    }

    // Uses the shared SAF adapter, which detects sub-folders reliably.
    let discovered: Array<{ uri: string; name: string; isDirectory: boolean; size: number }>;
    try {
      discovered = await adapter.list(directoryUri);
    } catch {
      return;
    }
    if (entries.length + discovered.length > MAX_ENTRIES) {
      discovered = discovered.slice(0, Math.max(0, MAX_ENTRIES - entries.length));
      truncated = true;
    }

    discovered.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));

    for (const item of discovered) {
      const relativePath = parentPath ? `${parentPath}/${item.name}` : item.name;
      const excluded = shouldExclude(item.name, item.isDirectory);
      entries.push({
        id: item.uri,
        uri: item.uri,
        name: item.name,
        relativePath,
        isDirectory: item.isDirectory,
        size: item.size,
        depth,
        included: !excluded,
        defaultExcluded: excluded
      });

      if (item.isDirectory && !excluded) {
        await visit(item.uri, relativePath, depth + 1);
      }
      if (entries.length >= MAX_ENTRIES) {
        truncated = true;
        return;
      }
    }
  }

  await visit(rootUri, '', 0);
  return { rootUri, rootName, entries, truncated };
}

export function summarizeProject(entries: ProjectEntry[]) {
  const files = entries.filter((entry) => !entry.isDirectory);
  const includedFiles = files.filter((entry) => entry.included);
  return {
    includedFiles: includedFiles.length,
    excludedItems: entries.filter((entry) => !entry.included).length,
    totalBytes: includedFiles.reduce((total, file) => total + file.size, 0)
  };
}
