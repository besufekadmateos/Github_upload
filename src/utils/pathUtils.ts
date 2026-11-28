/**
 * Path helpers for project uploads.
 *
 * Every path that reaches GitHub is a POSIX-style relative path such as
 * `src/components/Button.tsx`. These helpers normalize, validate, and prefix
 * those paths, and never touch the file system themselves.
 */

export class InvalidPathError extends Error {
  readonly path: string;
  constructor(path: string, reason: string) {
    super(`Invalid path "${path}": ${reason}`);
    this.name = 'InvalidPathError';
    this.path = path;
  }
}

/** Characters GitHub or common file systems reject inside a path segment. */
const FORBIDDEN_SEGMENT = /[\u0000-\u001f\\:*?"<>|]/;
const MAX_PATH_LENGTH = 1024;

/** Converts backslashes, collapses duplicate slashes, trims leading `./` and slashes. */
export function normalizePath(input: string): string {
  return input
    .replace(/\\/g, '/')
    .replace(/\/{2,}/g, '/')
    .replace(/^(\.\/)+/, '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');
}

/** Splits a normalized path into its segments. */
export function splitPath(input: string): string[] {
  const normalized = normalizePath(input);
  return normalized ? normalized.split('/') : [];
}

/** Joins segments into one normalized relative path. Empty segments are ignored. */
export function joinPath(...parts: Array<string | null | undefined>): string {
  return normalizePath(parts.filter((part): part is string => Boolean(part && part.trim())).join('/'));
}

/** Returns the reason a path is unsafe or invalid, or null when it is fine. */
export function getPathProblem(input: string): string | null {
  if (!input || !input.trim()) return 'path is empty';
  if (/^[a-zA-Z]:/.test(input) || input.startsWith('/') || input.startsWith('\\')) return 'absolute paths are not allowed';
  const normalized = normalizePath(input);
  if (!normalized) return 'path is empty';
  if (normalized.length > MAX_PATH_LENGTH) return 'path is too long';
  for (const segment of normalized.split('/')) {
    if (segment === '..') return 'parent-directory segments (..) are not allowed';
    if (segment === '.') return 'current-directory segments (.) are not allowed';
    if (segment === '.git') return 'files inside .git cannot be uploaded';
    if (FORBIDDEN_SEGMENT.test(segment)) return `segment "${segment}" contains a forbidden character`;
    if (segment.trim() !== segment) return `segment "${segment}" starts or ends with whitespace`;
  }
  return null;
}

export function isSafeRelativePath(input: string): boolean {
  return getPathProblem(input) === null;
}

/** Normalizes and validates a relative path, throwing InvalidPathError when unsafe. */
export function assertSafeRelativePath(input: string): string {
  const problem = getPathProblem(input);
  if (problem) throw new InvalidPathError(input, problem);
  return normalizePath(input);
}

/**
 * Validates an optional target folder prefix (for example `apps/mobile`).
 * Returns the normalized prefix, or an empty string when no prefix is given.
 */
export function normalizeTargetPrefix(prefix: string | null | undefined): string {
  if (!prefix || !prefix.trim()) return '';
  return assertSafeRelativePath(prefix.trim());
}

/** Prepends the target prefix: (`apps/mobile`, `src/App.tsx`) → `apps/mobile/src/App.tsx`. */
export function applyTargetPrefix(prefix: string | null | undefined, relativePath: string): string {
  const safePath = assertSafeRelativePath(relativePath);
  const safePrefix = normalizeTargetPrefix(prefix);
  return safePrefix ? `${safePrefix}/${safePath}` : safePath;
}

/** True when `child` is the root itself or lives below it. */
export function isWithinRoot(rootPath: string, childPath: string): boolean {
  const root = normalizePath(rootPath);
  const child = normalizePath(childPath);
  if (!root) return true;
  return child === root || child.startsWith(`${root}/`);
}

/** Returns `childPath` relative to `rootPath`, throwing if it escapes the root. */
export function relativeTo(rootPath: string, childPath: string): string {
  const root = normalizePath(rootPath);
  const child = normalizePath(childPath);
  if (!isWithinRoot(root, child)) throw new InvalidPathError(childPath, 'path escapes the selected root folder');
  const relative = root ? child.slice(root.length).replace(/^\//, '') : child;
  return assertSafeRelativePath(relative);
}

/** Entries that archive tools add but that are never part of the project. */
export const ARCHIVE_NOISE = new Set(['__MACOSX', '.DS_Store', 'Thumbs.db', 'desktop.ini']);

/**
 * Detects a single top-level wrapper folder (for example `my-repo-main/`).
 * `rootEntries` are the names directly inside the extraction directory, and
 * `isDirectory` says whether a given name is a folder.
 * Returns the wrapper folder name, or null when the root holds several entries.
 */
export function detectWrapperFolder(
  rootEntries: Array<{ name: string; isDirectory: boolean }>
): string | null {
  const meaningful = rootEntries.filter((entry) => !ARCHIVE_NOISE.has(entry.name));
  if (meaningful.length !== 1) return null;
  const [only] = meaningful;
  return only.isDirectory ? only.name : null;
}

/** Removes a known wrapper folder from the start of a path: `repo-main/src/a.ts` → `src/a.ts`. */
export function stripWrapperFolder(path: string, wrapper: string | null): string {
  const normalized = normalizePath(path);
  if (!wrapper) return normalized;
  if (normalized === wrapper) return '';
  return normalized.startsWith(`${wrapper}/`) ? normalized.slice(wrapper.length + 1) : normalized;
}

/** Encodes each segment for use in a GitHub REST URL (`/contents/{path}`). */
export function encodeGitHubPath(path: string): string {
  return splitPath(path).map(encodeURIComponent).join('/');
}

/** Last segment of a path. */
export function baseName(path: string): string {
  const segments = splitPath(path);
  return segments[segments.length - 1] || '';
}

/** Lower-case extension without the dot, or '' for files such as `Makefile`. */
export function extensionOf(fileName: string): string {
  const name = baseName(fileName);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** Finds paths that would collide on GitHub (exact duplicates or case-only differences). */
export function findPathConflicts(paths: string[]): string[] {
  const seen = new Map<string, string>();
  const conflicts = new Set<string>();
  for (const path of paths) {
    const key = path.toLowerCase();
    const previous = seen.get(key);
    if (previous !== undefined) {
      conflicts.add(previous);
      conflicts.add(path);
    } else {
      seen.set(key, path);
    }
  }
  // A file path that is also used as a folder (`src` and `src/a.ts`) is a conflict too.
  const all = new Set(paths);
  for (const path of paths) {
    const segments = splitPath(path);
    for (let i = 1; i < segments.length; i += 1) {
      const folder = segments.slice(0, i).join('/');
      if (all.has(folder)) { conflicts.add(folder); conflicts.add(path); }
    }
  }
  return [...conflicts];
}
