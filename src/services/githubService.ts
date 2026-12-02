/**
 * GitHub upload service: repository/branch lookup and project upload through
 * either the Contents API (small uploads, one commit per file) or the Git Data
 * API (one commit for the whole project).
 *
 * The access token is only ever placed in the Authorization header. It is never
 * logged, stored, or included in error messages.
 */
import type { GitHubRepository } from './githubApi';
import { applyTargetPrefix, encodeGitHubPath, findPathConflicts, getPathProblem, normalizeTargetPrefix } from '../utils/pathUtils';

const API_BASE = 'https://api.github.com';
const API_VERSION = '2022-11-28';

export type GitHubErrorKind =
  | 'auth' | 'permission' | 'rate_limit' | 'repo_not_found' | 'branch_not_found' | 'not_found'
  | 'empty_repo' | 'too_large' | 'conflict' | 'invalid_path' | 'validation' | 'network'
  | 'read_failed' | 'cancelled' | 'unknown';

export class GitHubError extends Error {
  readonly kind: GitHubErrorKind;
  readonly status?: number;
  constructor(kind: GitHubErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'GitHubError';
    this.kind = kind;
    this.status = status;
  }
}

export function describeError(error: unknown): { kind: GitHubErrorKind; message: string } {
  if (error instanceof GitHubError) return { kind: error.kind, message: error.message };
  if (error instanceof Error) return { kind: 'unknown', message: error.message };
  return { kind: 'unknown', message: 'Unknown error.' };
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH';
  body?: unknown;
  signal?: AbortSignal;
  /** Which error kind a 404 means for this request. */
  notFound?: GitHubErrorKind;
  /** Return null instead of throwing on 404. */
  allow404?: boolean;
};

async function request<T>(token: string, path: string, options: RequestOptions = {}): Promise<{ data: T; status: number } | null> {
  if (options.signal?.aborted) throw new GitHubError('cancelled', 'Upload cancelled.');
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method || 'GET',
      signal: options.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': API_VERSION,
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {})
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    });
  } catch (error) {
    if (options.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw new GitHubError('cancelled', 'Upload cancelled.');
    }
    throw new GitHubError('network', 'Network request failed. Check your internet connection and try again.');
  }

  if (response.status === 404 && options.allow404) return null;
  if (!response.ok) throw await toGitHubError(response, options.notFound);
  const data = response.status === 204 ? (undefined as T) : (await response.json() as T);
  return { data, status: response.status };
}

async function toGitHubError(response: Response, notFound: GitHubErrorKind = 'not_found'): Promise<GitHubError> {
  let apiMessage = '';
  try {
    const payload = await response.json() as { message?: string };
    apiMessage = payload.message || '';
  } catch { /* non-JSON body */ }
  const status = response.status;
  const lower = apiMessage.toLowerCase();

  // GitHub refuses changes under .github/workflows/ unless the token has the "workflow" scope.
  if (lower.includes('workflow') && (lower.includes('scope') || lower.includes('refusing'))) {
    return new GitHubError('permission', 'GitHub blocked files in .github/workflows/ because this sign-in lacks the "workflow" permission. Open Settings, disconnect, connect GitHub again and approve the new permission, then retry.', status);
  }

  if (status === 401) return new GitHubError('auth', 'Your GitHub token is invalid or expired. Disconnect and connect again in Settings.', status);
  if (status === 403 || status === 429) {
    if (response.headers.get('x-ratelimit-remaining') === '0' || lower.includes('rate limit')) {
      return new GitHubError('rate_limit', 'GitHub API rate limit reached. Wait a few minutes, then retry the failed files.', status);
    }
    return new GitHubError('permission', 'Your account does not have write permission for this repository, or the token lacks the "repo" scope.', status);
  }
  if (status === 404) {
    const messages: Partial<Record<GitHubErrorKind, string>> = {
      repo_not_found: 'Repository not found, or your account cannot access it.',
      branch_not_found: 'Branch not found. Choose an existing branch.'
    };
    return new GitHubError(notFound, messages[notFound] || 'GitHub could not find the requested resource.', status);
  }
  if (status === 409) {
    if (lower.includes('empty')) return new GitHubError('empty_repo', 'This repository is empty.', status);
    return new GitHubError('conflict', `The branch changed while uploading (${apiMessage || 'conflict'}). Retry the failed files.`, status);
  }
  if (status === 413 || lower.includes('too large')) return new GitHubError('too_large', 'File too large for the GitHub API.', status);
  if (status === 422) {
    if (lower.includes('fast forward') || lower.includes('fast-forward')) {
      return new GitHubError('conflict', 'The branch received new commits during the upload. Retry to upload on top of them.', status);
    }
    if (lower.includes('path') || lower.includes('invalid')) return new GitHubError('invalid_path', `GitHub rejected the path: ${apiMessage}`, status);
    return new GitHubError('validation', apiMessage || 'GitHub rejected the request.', status);
  }
  if (status >= 500) return new GitHubError('network', 'GitHub is temporarily unavailable. Retry in a moment.', status);
  return new GitHubError('unknown', apiMessage || `GitHub request failed (${status}).`, status);
}

function repoPath(owner: string, repo: string): string {
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

// ---------------------------------------------------------------------------
// Repository and branch lookup
// ---------------------------------------------------------------------------

export async function listUploadableRepositories(token: string, maxPages = 5): Promise<GitHubRepository[]> {
  const all: GitHubRepository[] = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await request<GitHubRepository[]>(token,
      `/user/repos?affiliation=owner%2Ccollaborator%2Corganization_member&sort=updated&per_page=100&page=${page}`);
    const items = result?.data || [];
    all.push(...items);
    if (items.length < 100) break;
  }
  return all;
}

export async function getRepositoryInfo(token: string, owner: string, repo: string): Promise<GitHubRepository & { permissions?: { push?: boolean } }> {
  const result = await request<GitHubRepository & { permissions?: { push?: boolean } }>(token, repoPath(owner, repo), { notFound: 'repo_not_found' });
  return result!.data;
}

export async function listBranches(token: string, owner: string, repo: string): Promise<string[]> {
  const names: string[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const result = await request<Array<{ name: string }>>(token, `${repoPath(owner, repo)}/branches?per_page=100&page=${page}`, { notFound: 'repo_not_found' });
    const items = result?.data || [];
    names.push(...items.map((branch) => branch.name));
    if (items.length < 100) break;
  }
  return names;
}

/** Returns the commit SHA a branch points to. Throws empty_repo / branch_not_found. */
export async function getBranchHead(token: string, owner: string, repo: string, branch: string, signal?: AbortSignal): Promise<string> {
  const result = await request<{ object: { sha: string } }>(token,
    `${repoPath(owner, repo)}/git/ref/heads/${encodeGitHubPath(branch)}`, { notFound: 'branch_not_found', signal });
  return result!.data.object.sha;
}

// ---------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------

export type UploadStrategy = 'auto' | 'contents' | 'gitdata';

export type UploadItem = { relativePath: string; absolutePath: string; fileSize: number };

export type UploadFailure = { relativePath: string; targetPath: string; kind: GitHubErrorKind; message: string };

export type UploadProgress = {
  phase: 'preparing' | 'uploading' | 'committing' | 'done';
  currentFile: string | null;
  completed: number;
  failed: number;
  total: number;
  percent: number;
};

export type UploadResult = {
  strategy: Exclude<UploadStrategy, 'auto'>;
  uploaded: string[];          // relative paths uploaded successfully
  failures: UploadFailure[];
  commitUrl: string | null;
  commitSha: string | null;
  repositoryUrl: string;
  cancelled: boolean;
  /** Files removed because they are not part of the uploaded set (replace mode only). */
  deleted?: number;
};

export type UploadOptions = {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  message: string;
  targetPrefix?: string;
  files: UploadItem[];
  strategy: UploadStrategy;
  readBase64: (file: UploadItem) => Promise<string>;
  /**
   * Mirror mode: after the commit, the branch (inside targetPrefix, or the whole repository when there is
   * no prefix) contains exactly the uploaded files. Files that are not in the upload are removed in the
   * same commit. Needs the Git Data API, so it is not used for empty repositories.
   */
  replaceMode?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgress) => void;
};

/** Auto strategy: Contents API for small uploads, Git Data API otherwise. */
export const SMALL_UPLOAD_MAX_FILES = 15;
export const SMALL_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;

export function chooseStrategy(files: UploadItem[], requested: UploadStrategy, repoIsEmpty: boolean): Exclude<UploadStrategy, 'auto'> {
  if (repoIsEmpty) return 'contents'; // The Git Data API cannot write to a repository with no commits.
  if (requested !== 'auto') return requested;
  const bytes = files.reduce((sum, file) => sum + file.fileSize, 0);
  return files.length <= SMALL_UPLOAD_MAX_FILES && bytes <= SMALL_UPLOAD_MAX_BYTES ? 'contents' : 'gitdata';
}

export async function uploadProject(options: UploadOptions): Promise<UploadResult> {
  const { token, owner, repo, branch, files, signal } = options;
  const message = options.message.trim();
  if (!message) throw new GitHubError('validation', 'Enter a commit message.');
  if (!files.length) throw new GitHubError('validation', 'There are no files selected for upload.');

  const total = files.length;
  let completed = 0;
  const uploaded: string[] = [];
  const failures: UploadFailure[] = [];
  const emit = (phase: UploadProgress['phase'], currentFile: string | null) => {
    const done = completed + failures.length;
    const scale = phase === 'done' ? 100 : 95;
    options.onProgress?.({ phase, currentFile, completed, failed: failures.length, total, percent: Math.min(100, Math.round((done / total) * scale)) });
  };
  emit('preparing', null);

  // Repository + branch checks (gives clear errors before any upload work).
  const repository = await getRepositoryInfo(token, owner, repo);
  if (repository.permissions && repository.permissions.push === false) {
    throw new GitHubError('permission', `You do not have write access to ${repository.full_name}.`);
  }
  let headSha: string | null = null;
  let repoIsEmpty = false;
  try {
    headSha = await getBranchHead(token, owner, repo, branch, signal);
  } catch (error) {
    if (error instanceof GitHubError && (error.kind === 'empty_repo' || (error.kind === 'branch_not_found' && repository.size === 0))) {
      repoIsEmpty = true;
    } else {
      throw error;
    }
  }

  // Resolve and validate target paths.
  const planned: Array<{ item: UploadItem; targetPath: string }> = [];
  for (const item of files) {
    try {
      const targetPath = applyTargetPrefix(options.targetPrefix, item.relativePath);
      const problem = getPathProblem(targetPath);
      if (problem) throw new Error(problem);
      planned.push({ item, targetPath });
    } catch (error) {
      failures.push({ relativePath: item.relativePath, targetPath: item.relativePath, kind: 'invalid_path', message: error instanceof Error ? error.message : 'Invalid path.' });
    }
  }
  const conflicts = new Set(findPathConflicts(planned.map((entry) => entry.targetPath)));
  const uploadable = planned.filter((entry) => {
    if (!conflicts.has(entry.targetPath)) return true;
    failures.push({ relativePath: entry.item.relativePath, targetPath: entry.targetPath, kind: 'conflict', message: 'Another selected file uses the same path (paths on GitHub are case-sensitive but many tools are not).' });
    return false;
  });

  const strategy = options.replaceMode && !repoIsEmpty ? 'gitdata' : chooseStrategy(uploadable.map((entry) => entry.item), options.strategy, repoIsEmpty);
  const base: Omit<UploadResult, 'cancelled' | 'commitUrl' | 'commitSha'> = { strategy, uploaded, failures, repositoryUrl: repository.html_url };

  const readContent = async (item: UploadItem): Promise<string> => {
    try {
      return await options.readBase64(item);
    } catch {
      throw new GitHubError('read_failed', 'Could not read this file from the device. It may have been moved or access was revoked.');
    }
  };

  // ---------------- Contents API: one request (and commit) per file ----------------
  if (strategy === 'contents') {
    let lastCommit: { sha: string; html_url: string } | null = null;
    for (const { item, targetPath } of uploadable) {
      if (signal?.aborted) return { ...base, commitUrl: lastCommit?.html_url || null, commitSha: lastCommit?.sha || null, cancelled: true };
      emit('uploading', item.relativePath);
      try {
        const content = await readContent(item);
        lastCommit = await putContentsFile(token, owner, repo, repoIsEmpty ? null : branch, targetPath, content, message, signal);
        repoIsEmpty = false; // The first successful write creates the branch.
        uploaded.push(item.relativePath);
        completed += 1;
      } catch (error) {
        if (error instanceof GitHubError && error.kind === 'cancelled') {
          return { ...base, commitUrl: lastCommit?.html_url || null, commitSha: lastCommit?.sha || null, cancelled: true };
        }
        if (error instanceof GitHubError && (error.kind === 'auth' || error.kind === 'permission')) throw error;
        const described = describeError(error);
        failures.push({ relativePath: item.relativePath, targetPath, ...described });
      }
      emit('uploading', item.relativePath);
    }
    emit('done', null);
    return { ...base, commitUrl: lastCommit?.html_url || null, commitSha: lastCommit?.sha || null, cancelled: false };
  }

  // ---------------- Git Data API: blobs → tree → one commit → move ref ----------------
  const commitInfo = await request<{ tree: { sha: string } }>(token, `${repoPath(owner, repo)}/git/commits/${headSha}`, { signal });
  const baseTreeSha = commitInfo!.data.tree.sha;
  const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string | null }> = [];
  const succeeded: string[] = [];

  let cursor = 0;
  let cancelled = false;
  const worker = async () => {
    while (cursor < uploadable.length && !cancelled) {
      const { item, targetPath } = uploadable[cursor];
      cursor += 1;
      emit('uploading', item.relativePath);
      try {
        const content = await readContent(item);
        const blobSha = await withRetry(() => createBlob(token, owner, repo, content, signal));
        treeEntries.push({ path: targetPath, mode: '100644', type: 'blob', sha: blobSha });
        succeeded.push(item.relativePath);
        completed += 1;
      } catch (error) {
        if (error instanceof GitHubError && error.kind === 'cancelled') { cancelled = true; return; }
        if (error instanceof GitHubError && (error.kind === 'auth' || error.kind === 'permission' || error.kind === 'rate_limit')) {
          cancelled = true;
          throw error;
        }
        failures.push({ relativePath: item.relativePath, targetPath, ...describeError(error) });
      }
      emit('uploading', item.relativePath);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);

  if (cancelled || signal?.aborted) {
    // No commit was created, so nothing changed in the repository.
    return { ...base, uploaded: [], commitUrl: null, commitSha: null, cancelled: true };
  }
  if (!treeEntries.length) {
    emit('done', null);
    return { ...base, commitUrl: null, commitSha: null, cancelled: false };
  }

  // Mirror mode: remove files that exist in the branch (inside the target folder) but not in this upload.
  // Files that failed to upload are kept, so a read error can never delete the previous copy.
  let deleted = 0;
  if (options.replaceMode) {
    const scope = normalizeTargetPrefix(options.targetPrefix);
    const listing = await request<{ truncated?: boolean; tree: Array<{ path: string; type: string }> }>(token, `${repoPath(owner, repo)}/git/trees/${baseTreeSha}?recursive=1`, { signal });
    if (listing!.data.truncated) throw new GitHubError('validation', 'This repository is too large to replace safely in one step. Use "Add on top" or "Separate folders" instead.');
    const keep = new Set<string>([...treeEntries.map((entry) => entry.path), ...failures.map((failure) => failure.targetPath)]);
    for (const entry of listing!.data.tree) {
      if (entry.type !== 'blob' || keep.has(entry.path)) continue;
      if (scope && !entry.path.startsWith(`${scope}/`)) continue;
      treeEntries.push({ path: entry.path, mode: '100644', type: 'blob', sha: null });
      deleted += 1;
    }
  }

  emit('committing', null);
  treeEntries.sort((a, b) => a.path.localeCompare(b.path));
  const tree = await request<{ sha: string }>(token, `${repoPath(owner, repo)}/git/trees`, {
    method: 'POST', signal, body: { base_tree: baseTreeSha, tree: treeEntries }
  });
  const commit = await request<{ sha: string; html_url: string }>(token, `${repoPath(owner, repo)}/git/commits`, {
    method: 'POST', signal, body: { message, tree: tree!.data.sha, parents: [headSha] }
  });
  await request(token, `${repoPath(owner, repo)}/git/refs/heads/${encodeGitHubPath(branch)}`, {
    method: 'PATCH', signal, notFound: 'branch_not_found', body: { sha: commit!.data.sha, force: false }
  });
  uploaded.push(...succeeded);
  emit('done', null);
  return { ...base, deleted, commitUrl: commit!.data.html_url, commitSha: commit!.data.sha, cancelled: false };
}

/** Creates or updates one file with the Contents API, fetching the existing SHA first. */
async function putContentsFile(
  token: string, owner: string, repo: string, branch: string | null,
  targetPath: string, base64Content: string, message: string, signal?: AbortSignal
): Promise<{ sha: string; html_url: string }> {
  const url = `${repoPath(owner, repo)}/contents/${encodeGitHubPath(targetPath)}`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let sha: string | undefined;
    if (branch) {
      const existing = await request<{ sha: string; type?: string } | unknown[]>(token, `${url}?ref=${encodeURIComponent(branch)}`, { allow404: true, signal });
      if (existing) {
        if (Array.isArray(existing.data)) throw new GitHubError('conflict', `"${targetPath}" is a folder in the repository, so a file cannot be written there.`);
        sha = (existing.data as { sha: string }).sha;
      }
    }
    try {
      const result = await request<{ commit: { sha: string; html_url: string } }>(token, url, {
        method: 'PUT', signal, notFound: branch ? 'branch_not_found' : 'repo_not_found',
        body: { message, content: base64Content, ...(branch ? { branch } : {}), ...(sha ? { sha } : {}) }
      });
      return result!.data.commit;
    } catch (error) {
      // 409/422 "sha does not match": the file changed between GET and PUT — refetch once.
      const retryable = error instanceof GitHubError && (error.kind === 'conflict' || (error.kind === 'validation' && /sha/i.test(error.message)));
      if (!retryable || attempt === 1) throw error;
    }
  }
  throw new GitHubError('unknown', 'Upload failed.');
}

async function createBlob(token: string, owner: string, repo: string, base64Content: string, signal?: AbortSignal): Promise<string> {
  const result = await request<{ sha: string }>(token, `${repoPath(owner, repo)}/git/blobs`, {
    method: 'POST', signal, notFound: 'repo_not_found', body: { content: base64Content, encoding: 'base64' }
  });
  return result!.data.sha;
}

async function withRetry<T>(task: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (!(error instanceof GitHubError) || error.kind !== 'network') throw error;
      await new Promise((resolve) => setTimeout(resolve, 800 * (i + 1)));
    }
  }
  throw lastError;
}

/**
 * Scopes granted to an OAuth token (from the X-OAuth-Scopes header), or null when GitHub does not
 * report them (fine-grained tokens) or the request fails.
 */
export async function getTokenScopes(token: string): Promise<string[] | null> {
  try {
    const response = await fetch(`${API_BASE}/user`, {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': API_VERSION }
    });
    if (!response.ok) return null;
    const header = response.headers.get('x-oauth-scopes');
    if (header === null) return null;
    return header.split(',').map((item) => item.trim()).filter(Boolean);
  } catch {
    return null;
  }
}
