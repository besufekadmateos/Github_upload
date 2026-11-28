/**
 * Repository management API (v0.7.0): branches, commits, file browsing,
 * README, issues, pull requests, repository settings, star/unstar and delete.
 * Tokens are only used in the Authorization header and never logged.
 */
const API_BASE = 'https://api.github.com';
const API_VERSION = '2022-11-28';

export type Branch = { name: string; protected: boolean; commit: { sha: string } };
export type CommitItem = {
  sha: string;
  html_url: string;
  commit: { message: string; author: { name: string; date: string } | null };
  author: { login: string; avatar_url: string } | null;
};
export type ContentEntry = {
  name: string;
  path: string;
  sha: string;
  size: number;
  type: 'file' | 'dir' | 'symlink' | 'submodule';
  html_url: string;
  download_url: string | null;
};
export type FileContent = ContentEntry & { content?: string; encoding?: string };
export type IssueItem = {
  number: number;
  title: string;
  state: 'open' | 'closed';
  html_url: string;
  body: string | null;
  comments: number;
  created_at: string;
  user: { login: string } | null;
  labels: Array<{ name: string; color: string } | string>;
  pull_request?: unknown;
};
export type PullItem = {
  number: number;
  title: string;
  state: 'open' | 'closed';
  merged_at: string | null;
  draft?: boolean;
  html_url: string;
  created_at: string;
  user: { login: string } | null;
  head: { ref: string };
  base: { ref: string };
};
export type UpdateRepositoryInput = {
  name?: string;
  description?: string;
  private?: boolean;
  default_branch?: string;
  archived?: boolean;
  has_issues?: boolean;
  has_wiki?: boolean;
  homepage?: string;
};

export class RepoApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'RepoApiError';
    this.status = status;
  }
}

async function call<T>(token: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<{ data: T; headers: Headers }> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: init.method || 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': API_VERSION,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {})
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined
    });
  } catch {
    throw new RepoApiError('Network request failed. Check your internet connection.', 0);
  }
  if (!response.ok) {
    let message = `GitHub request failed (${response.status}).`;
    try {
      const payload = await response.json() as { message?: string; errors?: Array<{ message?: string }> };
      if (payload.message) message = payload.message;
      if (payload.errors?.length) message += ` ${payload.errors.map((e) => e.message).filter(Boolean).join(' ')}`;
    } catch { /* non-JSON */ }
    if (response.status === 401) message = 'Your GitHub session is no longer valid. Reconnect in Settings.';
    if (response.status === 403 && !/limit|permission|scope/i.test(message)) message += ' You may lack permission for this action.';
    if (response.status === 404) message = 'Not found, or your account has no access (deleting needs the delete_repo scope).';
    throw new RepoApiError(message, response.status);
  }
  const data = (response.status === 204 ? undefined : await response.json()) as T;
  return { data, headers: response.headers };
}

const repoPath = (owner: string, name: string) => `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
const encodePath = (path: string) => path.split('/').filter(Boolean).map(encodeURIComponent).join('/');

export async function listBranches(token: string, owner: string, name: string): Promise<Branch[]> {
  const { data } = await call<Branch[]>(token, `${repoPath(owner, name)}/branches?per_page=100`);
  return data;
}

export async function listCommits(token: string, owner: string, name: string, branch: string, page = 1): Promise<{ items: CommitItem[]; hasNext: boolean }> {
  const { data, headers } = await call<CommitItem[]>(token, `${repoPath(owner, name)}/commits?sha=${encodeURIComponent(branch)}&per_page=25&page=${page}`);
  return { items: data, hasNext: /rel="next"/.test(headers.get('Link') || '') };
}

export async function getContents(token: string, owner: string, name: string, path: string, ref: string): Promise<ContentEntry[] | FileContent> {
  const p = encodePath(path);
  const { data } = await call<ContentEntry[] | FileContent>(token, `${repoPath(owner, name)}/contents${p ? `/${p}` : ''}?ref=${encodeURIComponent(ref)}`);
  return data;
}

/** Decode GitHub's Base64 content (UTF-8) into text. */
export function decodeBase64Text(content: string): string {
  const clean = content.replace(/\s/g, '');
  const binary = typeof atob === 'function' ? atob(clean) : '';
  try {
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return binary;
  }
}

export async function getReadme(token: string, owner: string, name: string, ref?: string): Promise<string | null> {
  try {
    const { data } = await call<{ content: string }>(token, `${repoPath(owner, name)}/readme${ref ? `?ref=${encodeURIComponent(ref)}` : ''}`);
    return decodeBase64Text(data.content);
  } catch (error) {
    if (error instanceof RepoApiError && error.status === 404) return null;
    throw error;
  }
}

export async function listIssues(token: string, owner: string, name: string, state: 'open' | 'closed' | 'all' = 'open'): Promise<IssueItem[]> {
  const { data } = await call<IssueItem[]>(token, `${repoPath(owner, name)}/issues?state=${state}&per_page=50&sort=updated`);
  return data.filter((item) => !item.pull_request);
}

export async function listPulls(token: string, owner: string, name: string, state: 'open' | 'closed' | 'all' = 'open'): Promise<PullItem[]> {
  const { data } = await call<PullItem[]>(token, `${repoPath(owner, name)}/pulls?state=${state}&per_page=50&sort=updated`);
  return data;
}

export async function createIssue(token: string, owner: string, name: string, title: string, body: string): Promise<IssueItem> {
  const { data } = await call<IssueItem>(token, `${repoPath(owner, name)}/issues`, { method: 'POST', body: { title: title.trim(), body: body.trim() || undefined } });
  return data;
}

export async function setIssueState(token: string, owner: string, name: string, number: number, state: 'open' | 'closed'): Promise<IssueItem> {
  const { data } = await call<IssueItem>(token, `${repoPath(owner, name)}/issues/${number}`, { method: 'PATCH', body: { state } });
  return data;
}

export async function createBranch(token: string, owner: string, name: string, newBranch: string, fromSha: string): Promise<void> {
  await call(token, `${repoPath(owner, name)}/git/refs`, { method: 'POST', body: { ref: `refs/heads/${newBranch.trim()}`, sha: fromSha } });
}

export async function deleteBranch(token: string, owner: string, name: string, branch: string): Promise<void> {
  await call(token, `${repoPath(owner, name)}/git/refs/heads/${encodePath(branch)}`, { method: 'DELETE' });
}

export async function updateRepository(token: string, owner: string, name: string, input: UpdateRepositoryInput) {
  const { data } = await call<import('./githubApi').GitHubRepository>(token, repoPath(owner, name), { method: 'PATCH', body: input });
  return data;
}

export async function deleteRepository(token: string, owner: string, name: string): Promise<void> {
  await call(token, repoPath(owner, name), { method: 'DELETE' });
}

export async function replaceTopics(token: string, owner: string, name: string, names: string[]): Promise<string[]> {
  const { data } = await call<{ names: string[] }>(token, `${repoPath(owner, name)}/topics`, { method: 'PUT', body: { names } });
  return data.names;
}

export async function isStarred(token: string, owner: string, name: string): Promise<boolean> {
  try {
    await call(token, `/user/starred/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`);
    return true;
  } catch (error) {
    if (error instanceof RepoApiError && error.status === 404) return false;
    throw error;
  }
}

export async function setStarred(token: string, owner: string, name: string, starred: boolean): Promise<void> {
  await call(token, `/user/starred/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`, { method: starred ? 'PUT' : 'DELETE' });
}

/** Delete a single file (needs its blob sha). */
export async function deleteFile(token: string, owner: string, name: string, path: string, sha: string, branch: string, message: string): Promise<void> {
  await call(token, `${repoPath(owner, name)}/contents/${encodePath(path)}`, { method: 'DELETE', body: { message, sha, branch } });
}

/** Create or update a text file with a single commit. */
export async function saveTextFile(token: string, owner: string, name: string, path: string, text: string, branch: string, message: string, sha?: string): Promise<void> {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  await call(token, `${repoPath(owner, name)}/contents/${encodePath(path)}`, { method: 'PUT', body: { message, content: btoa(binary), branch, sha } });
}

export async function getRateLimit(token: string): Promise<{ limit: number; remaining: number; reset: number }> {
  const { data } = await call<{ resources: { core: { limit: number; remaining: number; reset: number } } }>(token, '/rate_limit');
  return data.resources.core;
}

export function firstLine(message: string): string {
  return message.split('\n')[0];
}

// ---------- v0.8.0: commit details & pull request actions ----------
export type ChangedFile = { filename: string; status: string; additions: number; deletions: number; changes: number; patch?: string };
export type CommitDetail = CommitItem & { stats?: { additions: number; deletions: number; total: number }; files?: ChangedFile[] };
export type PullDetail = PullItem & {
  body: string | null; merged: boolean; mergeable: boolean | null; mergeable_state: string;
  additions: number; deletions: number; changed_files: number; commits: number;
};

export async function getCommit(token: string, owner: string, name: string, sha: string): Promise<CommitDetail> {
  const { data } = await call<CommitDetail>(token, `${repoPath(owner, name)}/commits/${encodeURIComponent(sha)}`);
  return data;
}

export async function getPull(token: string, owner: string, name: string, number: number): Promise<PullDetail> {
  const { data } = await call<PullDetail>(token, `${repoPath(owner, name)}/pulls/${number}`);
  return data;
}

export async function listPullFiles(token: string, owner: string, name: string, number: number): Promise<ChangedFile[]> {
  const { data } = await call<ChangedFile[]>(token, `${repoPath(owner, name)}/pulls/${number}/files?per_page=100`);
  return data;
}

export async function mergePull(token: string, owner: string, name: string, number: number, method: 'merge' | 'squash' | 'rebase'): Promise<void> {
  await call(token, `${repoPath(owner, name)}/pulls/${number}/merge`, { method: 'PUT', body: { merge_method: method } });
}

export async function setPullState(token: string, owner: string, name: string, number: number, state: 'open' | 'closed'): Promise<void> {
  await call(token, `${repoPath(owner, name)}/pulls/${number}`, { method: 'PATCH', body: { state } });
}

export async function commentOnIssue(token: string, owner: string, name: string, number: number, body: string): Promise<void> {
  await call(token, `${repoPath(owner, name)}/issues/${number}/comments`, { method: 'POST', body: { body: body.trim() } });
}

// ---------- v0.9.0: single file upload ----------
export const SINGLE_FILE_MAX_BYTES = 25 * 1024 * 1024;

/** Look up a path: returns the file sha when it is a file, 'dir' for a folder, null when missing. */
export async function getPathInfo(token: string, owner: string, name: string, path: string, ref: string): Promise<{ type: 'file'; sha: string; size: number } | { type: 'dir' } | null> {
  try {
    const { data } = await call<ContentEntry[] | FileContent>(token, `${repoPath(owner, name)}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`);
    if (Array.isArray(data)) return { type: 'dir' };
    return { type: 'file', sha: data.sha, size: data.size };
  } catch (error) {
    if (error instanceof RepoApiError && error.status === 404) return null;
    throw error;
  }
}

/** Create or replace one file from Base64 content with a single commit. Returns the commit URL. */
export async function putFileBase64(token: string, owner: string, name: string, path: string, base64: string, branch: string, message: string, sha?: string): Promise<{ commitUrl: string | null; htmlUrl: string | null }> {
  const send = (existingSha?: string) => call<{ commit?: { html_url?: string }; content?: { html_url?: string } }>(
    token, `${repoPath(owner, name)}/contents/${encodePath(path)}`,
    { method: 'PUT', body: { message, content: base64, branch, ...(existingSha ? { sha: existingSha } : {}) } }
  );
  try {
    const { data } = await send(sha);
    return { commitUrl: data.commit?.html_url ?? null, htmlUrl: data.content?.html_url ?? null };
  } catch (error) {
    // The file changed (or appeared) since we looked: fetch the current sha once and retry.
    if (error instanceof RepoApiError && (error.status === 409 || error.status === 422)) {
      const info = await getPathInfo(token, owner, name, path, branch);
      if (info?.type === 'file' && info.sha !== sha) {
        const { data } = await send(info.sha);
        return { commitUrl: data.commit?.html_url ?? null, htmlUrl: data.content?.html_url ?? null };
      }
    }
    throw error;
  }
}
