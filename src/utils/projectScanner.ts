/**
 * Recursive project scanner (Android).
 *
 * Works for two kinds of roots:
 *  - `saf`:   a folder chosen with the Android Storage Access Framework (content:// tree URI)
 *  - `local`: a folder inside the app's own storage (file:// URI), e.g. an extracted ZIP
 *
 * The walking logic is independent of the file system through a small adapter,
 * so it never assumes direct file access to a user-selected SAF folder.
 */
import { extensionOf, getPathProblem, joinPath } from './pathUtils';

export type FileSourceKind = 'saf' | 'local';
export type ExclusionReason = 'default' | 'secret' | 'too_large' | 'invalid_path';

export type ScannedFile = {
  id: string;
  absolutePath: string;      // content:// or file:// URI used to read the file
  relativePath: string;      // path relative to the selected root, e.g. src/App.tsx
  fileName: string;
  fileSize: number;          // bytes
  extension: string;
  mimeType: string;
  source: FileSourceKind;
  included: boolean;
  excludedReason?: ExclusionReason;
  /** True when the user may switch this file on/off. */
  toggleable: boolean;
};

export type ExcludedFolder = { relativePath: string; name: string };

export type ProjectScanResult = {
  rootUri: string;
  rootName: string;
  source: FileSourceKind;
  files: ScannedFile[];
  excludedFolders: ExcludedFolder[];
  /** Every folder that was entered, as a relative path (e.g. `src`, `src/layout`). */
  folders: string[];
  /** Folders with no files at all — Git cannot store empty folders. */
  emptyFolders: string[];
  invalidPaths: string[];
  truncated: boolean;
};

export type DirEntry = { uri: string; name: string; isDirectory: boolean; size: number };

export interface FsAdapter {
  kind: FileSourceKind;
  list(directoryUri: string): Promise<DirEntry[]>;
}

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_SCAN_FILES = 3000;
export const MAX_SCAN_DEPTH = 24;

export const DEFAULT_EXCLUDED_DIRECTORIES = new Set([
  'node_modules', '.git', '__MACOSX', '.expo', 'dist', 'build',
  '.next', 'coverage', '.gradle', '.dart_tool', 'Pods', '__pycache__', '.venv', 'venv'
]);

export const DEFAULT_EXCLUDED_FILES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

const SECRET_FILE_NAMES = new Set([
  'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519', 'credentials.json', 'secrets.json',
  'service-account.json', '.npmrc', '.netrc', '.pgpass'
]);

export function isLikelySecretFile(name: string): boolean {
  if (SECRET_FILE_NAMES.has(name)) return true;
  if (/^\.env(\..+)?$/i.test(name) && name !== '.env.example' && name !== '.env.sample') return true;
  return /\.(pem|key|p12|pfx|p8|jks|keystore|ppk|asc|gpg)$/i.test(name);
}

const MIME_TYPES: Record<string, string> = {
  ts: 'text/typescript', tsx: 'text/typescript', js: 'text/javascript', jsx: 'text/javascript',
  mjs: 'text/javascript', cjs: 'text/javascript', json: 'application/json', md: 'text/markdown',
  txt: 'text/plain', html: 'text/html', css: 'text/css', scss: 'text/x-scss', xml: 'application/xml',
  yml: 'text/yaml', yaml: 'text/yaml', py: 'text/x-python', java: 'text/x-java', kt: 'text/x-kotlin',
  gradle: 'text/plain', sh: 'text/x-shellscript', svg: 'image/svg+xml', png: 'image/png',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon',
  pdf: 'application/pdf', zip: 'application/zip', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff',
  woff2: 'font/woff2', mp3: 'audio/mpeg', mp4: 'video/mp4', lock: 'text/plain'
};

export function mimeTypeFor(fileName: string): string {
  return MIME_TYPES[extensionOf(fileName)] || 'application/octet-stream';
}

const TEXT_EXTENSIONS = new Set([
  'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'json', 'md', 'txt', 'html', 'css', 'scss', 'xml', 'yml',
  'yaml', 'py', 'java', 'kt', 'gradle', 'sh', 'env', 'properties', 'toml', 'ini', 'cfg', 'conf', 'rb',
  'go', 'rs', 'php', 'dart', 'swift', 'c', 'h', 'cpp', 'svg'
]);

export function isProbablyText(fileName: string): boolean {
  const ext = extensionOf(fileName);
  return ext === '' || TEXT_EXTENSIONS.has(ext);
}

/** Recursively scans a root folder through an adapter. */
export async function scanProject(
  adapter: FsAdapter,
  rootUri: string,
  rootName: string,
  options: { onProgress?: (filesFound: number) => void } = {}
): Promise<ProjectScanResult> {
  const files: ScannedFile[] = [];
  const excludedFolders: ExcludedFolder[] = [];
  const folders: string[] = [];
  const emptyFolders: string[] = [];
  const invalidPaths: string[] = [];
  let truncated = false;

  async function visit(directoryUri: string, parentPath: string, depth: number): Promise<void> {
    if (depth > MAX_SCAN_DEPTH) { truncated = true; return; }
    const children = await adapter.list(directoryUri);
    children.sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));

    for (const child of children) {
      if (files.length >= MAX_SCAN_FILES) { truncated = true; return; }
      const relativePath = joinPath(parentPath, child.name);
      const problem = child.name.includes('/') || child.name === '..' || child.name === '.'
        ? 'unsafe name'
        : getPathProblem(relativePath);

      if (child.isDirectory) {
        if (DEFAULT_EXCLUDED_DIRECTORIES.has(child.name)) {
          excludedFolders.push({ relativePath, name: child.name });
          continue;
        }
        if (problem) { invalidPaths.push(relativePath || child.name); continue; }
        folders.push(relativePath);
        const before = files.length;
        await visit(child.uri, relativePath, depth + 1);
        if (files.length === before) emptyFolders.push(relativePath);
        continue;
      }

      let excludedReason: ExclusionReason | undefined;
      let toggleable = true;
      if (problem) { excludedReason = 'invalid_path'; toggleable = false; invalidPaths.push(relativePath || child.name); }
      else if (child.size > MAX_FILE_BYTES) { excludedReason = 'too_large'; toggleable = false; }
      else if (DEFAULT_EXCLUDED_FILES.has(child.name)) excludedReason = 'default';
      else if (isLikelySecretFile(child.name)) excludedReason = 'secret';

      files.push({
        id: child.uri,
        absolutePath: child.uri,
        relativePath,
        fileName: child.name,
        fileSize: child.size,
        extension: extensionOf(child.name),
        mimeType: mimeTypeFor(child.name),
        source: adapter.kind,
        included: !excludedReason,
        excludedReason,
        toggleable
      });
      options.onProgress?.(files.length);
    }
  }

  await visit(rootUri, '', 0);
  return { rootUri, rootName, source: adapter.kind, files, excludedFolders, folders, emptyFolders, invalidPaths, truncated };
}

export type ScanSummary = {
  totalFiles: number;
  includedFiles: number;
  excludedFiles: number;
  secretFilesIncluded: number;
  totalBytes: number;
};

export function summarizeScan(files: ScannedFile[]): ScanSummary {
  const included = files.filter((file) => file.included);
  return {
    totalFiles: files.length,
    includedFiles: included.length,
    excludedFiles: files.length - included.length,
    secretFilesIncluded: included.filter((file) => isLikelySecretFile(file.fileName)).length,
    totalBytes: included.reduce((sum, file) => sum + file.fileSize, 0)
  };
}

/** Patterns that strongly suggest a credential inside a text file. */
const CREDENTIAL_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: 'private key', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: 'GitHub token', pattern: /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/ },
  { label: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'Stripe live key', pattern: /\bsk_live_[0-9a-zA-Z]{20,}\b/ },
  { label: 'Google API key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { label: 'Slack token', pattern: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ }
];

export function findCredentialInText(text: string): string | null {
  for (const { label, pattern } of CREDENTIAL_PATTERNS) {
    if (pattern.test(text)) return label;
  }
  return null;
}

/**
 * Reads small included text files and reports those containing obvious credentials.
 * `readText` is supplied by the caller so this module stays file-system independent.
 */
export async function findFilesWithCredentials(
  files: ScannedFile[],
  readText: (file: ScannedFile) => Promise<string>,
  limits = { maxFiles: 400, maxBytes: 200 * 1024 }
): Promise<Array<{ relativePath: string; kind: string }>> {
  const candidates = files
    .filter((file) => file.included && file.fileSize > 0 && file.fileSize <= limits.maxBytes && isProbablyText(file.fileName))
    .slice(0, limits.maxFiles);
  const hits: Array<{ relativePath: string; kind: string }> = [];
  for (const file of candidates) {
    try {
      const kind = findCredentialInText(await readText(file));
      if (kind) hits.push({ relativePath: file.relativePath, kind });
    } catch {
      // Unreadable files are reported later by the upload step.
    }
  }
  return hits;
}
