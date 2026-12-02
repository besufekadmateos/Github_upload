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
    if (/workflow/i.test(message) && /(scope|refusing)/i.test(message)) message = 'GitHub blocked changes to .github/workflows/ because this sign-in lacks the "workflow" permission. In Settings, disconnect and connect GitHub again to approve it.';
    if (response.status === 401) message = 'Your GitHub session is no longer valid. Reconnect in Settings.';
    if (response.status === 403 && !/limit|permission|scope/i.test(message)) message += ' You may lack permission for this action.';
    if (response.status === 404) message = 'Not found, or your account has no access (deleting needs the delete_repo scope).';
    throw new RepoApiError(message, response.status);
  }
  // 204 has no body; 202 (statistics still being computed) can be empty too.
  const raw = response.status === 204 ? '' : await response.text();
  const data = (raw ? JSON.parse(raw) : undefined) as T;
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

// ---------- v1.0.0: comments ----------
export type CommentItem = { id: number; body: string; created_at: string; html_url: string; user: { login: string; avatar_url: string } | null };

export async function listIssueComments(token: string, owner: string, name: string, number: number): Promise<CommentItem[]> {
  const { data } = await call<CommentItem[]>(token, `${repoPath(owner, name)}/issues/${number}/comments?per_page=100`);
  return data;
}

export async function getIssue(token: string, owner: string, name: string, number: number): Promise<IssueItem> {
  const { data } = await call<IssueItem>(token, `${repoPath(owner, name)}/issues/${number}`);
  return data;
}

export async function deleteIssueComment(token: string, owner: string, name: string, commentId: number): Promise<void> {
  await call(token, `${repoPath(owner, name)}/issues/comments/${commentId}`, { method: 'DELETE' });
}

// ---------- v0.11.0: code search, releases and tags ----------
export type CodeSearchItem = { name: string; path: string; sha: string; html_url: string };
export type ReleaseItem = {
  id: number; tag_name: string; name: string | null; body: string | null; draft: boolean; prerelease: boolean;
  html_url: string; created_at: string; published_at: string | null; target_commitish: string;
  assets: Array<{ id: number; name: string; size: number; browser_download_url: string; download_count: number }>;
};
export type TagItem = { name: string; commit: { sha: string } };

/** Code search covers the default branch only (GitHub limitation) and needs a non-empty query. */
export async function searchCode(token: string, owner: string, name: string, query: string): Promise<{ total: number; items: CodeSearchItem[] }> {
  const q = encodeURIComponent(`${query.trim()} repo:${owner}/${name}`);
  const { data } = await call<{ total_count: number; items: CodeSearchItem[] }>(token, `/search/code?q=${q}&per_page=50`);
  return { total: data.total_count, items: data.items };
}

export async function listReleases(token: string, owner: string, name: string): Promise<ReleaseItem[]> {
  const { data } = await call<ReleaseItem[]>(token, `${repoPath(owner, name)}/releases?per_page=30`);
  return data;
}

export async function createRelease(token: string, owner: string, name: string, input: { tag_name: string; target_commitish?: string; name?: string; body?: string; draft?: boolean; prerelease?: boolean }): Promise<ReleaseItem> {
  const { data } = await call<ReleaseItem>(token, `${repoPath(owner, name)}/releases`, { method: 'POST', body: { ...input, generate_release_notes: !input.body?.trim() } });
  return data;
}

export async function deleteRelease(token: string, owner: string, name: string, id: number): Promise<void> {
  await call(token, `${repoPath(owner, name)}/releases/${id}`, { method: 'DELETE' });
}

export async function listTags(token: string, owner: string, name: string): Promise<TagItem[]> {
  const { data } = await call<TagItem[]>(token, `${repoPath(owner, name)}/tags?per_page=50`);
  return data;
}

// ---------- v0.12.0: move/rename, notifications, starred ----------
type GitRef = { object: { sha: string } };
type GitCommitObj = { sha: string; tree: { sha: string } };
type GitTree = { sha: string; truncated?: boolean; tree: Array<{ path: string; mode: string; type: string; sha: string }> };

/**
 * Rename or move a file or a whole folder in ONE commit using the Git Data API.
 * Blobs are reused (no download/upload), so it works for binary and large files too.
 */
export async function movePath(token: string, owner: string, name: string, branch: string, from: string, to: string, message: string): Promise<{ moved: number; commitUrl: string | null }> {
  const src = from.replace(/^\/+|\/+$/g, '');
  const dst = to.replace(/^\/+|\/+$/g, '');
  if (!src || !dst) throw new Error('Both the current and the new path are required.');
  if (src === dst) throw new Error('The new path is the same as the current path.');
  if (dst.startsWith(`${src}/`)) throw new Error('A folder cannot be moved into itself.');

  const r = repoPath(owner, name);
  const { data: ref } = await call<GitRef>(token, `${r}/git/ref/heads/${encodePath(branch)}`);
  const { data: head } = await call<GitCommitObj>(token, `${r}/git/commits/${ref.object.sha}`);
  const { data: full } = await call<GitTree>(token, `${r}/git/trees/${head.tree.sha}?recursive=1`);
  if (full.truncated) throw new Error('This repository is too large to move files here safely. Use GitHub on the web.');

  const blobs = full.tree.filter((entry) => entry.type === 'blob');
  const sources = blobs.filter((entry) => entry.path === src || entry.path.startsWith(`${src}/`));
  if (sources.length === 0) throw new Error('Nothing found at that path on this branch.');
  const targetExists = blobs.some((entry) => entry.path === dst || entry.path.startsWith(`${dst}/`));
  if (targetExists) throw new Error(`“${dst}” already exists. Choose a different new path.`);

  const entries = sources.flatMap((entry) => {
    const newPath = entry.path === src ? dst : `${dst}${entry.path.slice(src.length)}`;
    return [
      { path: newPath, mode: entry.mode, type: 'blob', sha: entry.sha },
      { path: entry.path, mode: entry.mode, type: 'blob', sha: null as string | null }
    ];
  });
  if (entries.length > 1000) throw new Error('That folder has too many files to move in one step (limit 500).');

  const { data: tree } = await call<{ sha: string }>(token, `${r}/git/trees`, { method: 'POST', body: { base_tree: head.tree.sha, tree: entries } });
  const { data: commit } = await call<{ sha: string; html_url: string }>(token, `${r}/git/commits`, { method: 'POST', body: { message, tree: tree.sha, parents: [head.sha] } });
  await call(token, `${r}/git/refs/heads/${encodePath(branch)}`, { method: 'PATCH', body: { sha: commit.sha } });
  return { moved: sources.length, commitUrl: commit.html_url ?? null };
}

export type NotificationItem = {
  id: string; unread: boolean; reason: string; updated_at: string;
  subject: { title: string; type: string; url: string | null };
  repository: { full_name: string; html_url: string };
};

export async function listNotifications(token: string, all = false): Promise<NotificationItem[]> {
  const { data } = await call<NotificationItem[]>(token, `/notifications?all=${all}&per_page=50`);
  return data;
}

export async function markNotificationRead(token: string, id: string): Promise<void> {
  await call(token, `/notifications/threads/${encodeURIComponent(id)}`, { method: 'PATCH' });
}

export async function markAllNotificationsRead(token: string): Promise<void> {
  await call(token, '/notifications', { method: 'PUT', body: {} });
}

export async function listStarred(token: string): Promise<import('./githubApi').GitHubRepository[]> {
  const { data } = await call<import('./githubApi').GitHubRepository[]>(token, '/user/starred?per_page=100&sort=updated');
  return data;
}

// ---------- v0.13.0: compare, create pull request, fork, contributors, activity ----------
export type CompareResult = {
  status: 'ahead' | 'behind' | 'identical' | 'diverged'; ahead_by: number; behind_by: number; total_commits: number;
  html_url: string; commits: CommitItem[]; files?: ChangedFile[];
};
export type Contributor = { login: string; avatar_url: string; contributions: number; html_url: string };

export async function compareBranches(token: string, owner: string, name: string, base: string, head: string): Promise<CompareResult> {
  const { data } = await call<CompareResult>(token, `${repoPath(owner, name)}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`);
  return data;
}

export async function createPull(token: string, owner: string, name: string, input: { title: string; head: string; base: string; body?: string; draft?: boolean }): Promise<PullItem> {
  const { data } = await call<PullItem>(token, `${repoPath(owner, name)}/pulls`, { method: 'POST', body: { ...input, body: input.body?.trim() || undefined } });
  return data;
}

export async function forkRepository(token: string, owner: string, name: string): Promise<{ name: string; owner: { login: string } }> {
  const { data } = await call<{ name: string; owner: { login: string } }>(token, `${repoPath(owner, name)}/forks`, { method: 'POST', body: {} });
  return data;
}

export async function listContributors(token: string, owner: string, name: string): Promise<Contributor[]> {
  try {
    const { data } = await call<Contributor[] | undefined>(token, `${repoPath(owner, name)}/contributors?per_page=10`);
    return data ?? [];
  } catch (error) {
    if (error instanceof RepoApiError && error.status === 204) return [];
    throw error;
  }
}

/** Weekly commit counts for the last 52 weeks, or null while GitHub is still computing them. */
export async function getCommitActivity(token: string, owner: string, name: string): Promise<number[] | null> {
  const { data } = await call<{ all: number[] } | undefined>(token, `${repoPath(owner, name)}/stats/participation`);
  return data?.all ?? null;
}

// ---------- v0.14.0: GitHub Actions ----------
export type WorkflowRun = {
  id: number; name: string | null; display_title: string; status: string | null; conclusion: string | null;
  head_branch: string | null; event: string; run_number: number; html_url: string;
  created_at: string; run_started_at?: string; updated_at: string; actor?: { login: string } | null;
};
export type WorkflowJob = {
  id: number; name: string; status: string; conclusion: string | null; started_at: string | null; completed_at: string | null;
  steps?: Array<{ name: string; status: string; conclusion: string | null; number: number }>;
};
export type RunArtifact = { id: number; name: string; size_in_bytes: number; expired: boolean };
export type WorkflowDef = { id: number; name: string; path: string; state: string };

export async function listWorkflowRuns(token: string, owner: string, name: string): Promise<WorkflowRun[]> {
  const { data } = await call<{ workflow_runs: WorkflowRun[] }>(token, `${repoPath(owner, name)}/actions/runs?per_page=30`);
  return data.workflow_runs;
}
export async function listRunJobs(token: string, owner: string, name: string, runId: number): Promise<WorkflowJob[]> {
  const { data } = await call<{ jobs: WorkflowJob[] }>(token, `${repoPath(owner, name)}/actions/runs/${runId}/jobs?per_page=30`);
  return data.jobs;
}
export async function listRunArtifacts(token: string, owner: string, name: string, runId: number): Promise<RunArtifact[]> {
  const { data } = await call<{ artifacts: RunArtifact[] }>(token, `${repoPath(owner, name)}/actions/runs/${runId}/artifacts`);
  return data.artifacts;
}
export async function rerunWorkflow(token: string, owner: string, name: string, runId: number, failedOnly = false): Promise<void> {
  await call(token, `${repoPath(owner, name)}/actions/runs/${runId}/${failedOnly ? 'rerun-failed-jobs' : 'rerun'}`, { method: 'POST', body: {} });
}
export async function cancelWorkflowRun(token: string, owner: string, name: string, runId: number): Promise<void> {
  await call(token, `${repoPath(owner, name)}/actions/runs/${runId}/cancel`, { method: 'POST', body: {} });
}
export async function listWorkflows(token: string, owner: string, name: string): Promise<WorkflowDef[]> {
  const { data } = await call<{ workflows: WorkflowDef[] }>(token, `${repoPath(owner, name)}/actions/workflows?per_page=50`);
  return data.workflows.filter((w) => w.state === 'active');
}
export async function dispatchWorkflow(token: string, owner: string, name: string, workflowId: number, ref: string): Promise<void> {
  await call(token, `${repoPath(owner, name)}/actions/workflows/${workflowId}/dispatches`, { method: 'POST', body: { ref } });
}

// ---------- v0.16.0: repository creation wizard ----------
export type LicenseTemplate = { key: string; name: string; spdx_id: string | null };
export type Organization = { login: string; avatar_url: string };

export async function listGitignoreTemplates(token: string): Promise<string[]> {
  const { data } = await call<string[]>(token, '/gitignore/templates');
  return data;
}
export async function listLicenseTemplates(token: string): Promise<LicenseTemplate[]> {
  const { data } = await call<LicenseTemplate[]>(token, '/licenses?featured=true&per_page=30');
  return data;
}
/** Organizations the user can see; returns [] when the token cannot list them. */
export async function listOrganizations(token: string): Promise<Organization[]> {
  try {
    const { data } = await call<Organization[]>(token, '/user/orgs?per_page=50');
    return data;
  } catch {
    return [];
  }
}

export type CreateRepoInput = {
  owner?: string;                 // organization login; omit for the personal account
  name: string; description?: string; homepage?: string; private: boolean;
  auto_init: boolean; gitignore_template?: string; license_template?: string;
  topics?: string[];
};

export async function createRepo(token: string, input: CreateRepoInput): Promise<import('./githubApi').GitHubRepository> {
  const { owner, topics, ...rest } = input;
  const body = {
    name: rest.name.trim(),
    description: rest.description?.trim() || undefined,
    homepage: rest.homepage?.trim() || undefined,
    private: rest.private,
    auto_init: rest.auto_init || Boolean(rest.gitignore_template) || Boolean(rest.license_template),
    gitignore_template: rest.gitignore_template || undefined,
    license_template: rest.license_template || undefined,
    has_issues: true, has_projects: true, has_wiki: true
  };
  const { data } = await call<import('./githubApi').GitHubRepository>(token, owner ? `/orgs/${encodeURIComponent(owner)}/repos` : '/user/repos', { method: 'POST', body });
  if (topics?.length) {
    try { await replaceTopics(token, data.owner.login, data.name, topics); } catch { /* topics are optional */ }
  }
  return data;
}

/** Creates a lightweight tag pointing at a commit. */
export async function createTagRef(token: string, owner: string, name: string, tag: string, sha: string): Promise<void> {
  await call(token, `${repoPath(owner, name)}/git/refs`, { method: 'POST', body: { ref: `refs/tags/${tag}`, sha } });
}

// ---------- v0.18.0: collaborators and gists ----------
export type Collaborator = {
  login: string; avatar_url: string; html_url: string; role_name?: string;
  permissions?: { admin: boolean; maintain?: boolean; push: boolean; triage?: boolean; pull: boolean };
};
export type Invitation = { id: number; invitee: { login: string } | null; permissions: string; created_at: string };
export type RepoRole = 'pull' | 'triage' | 'push' | 'maintain' | 'admin';

export async function listCollaborators(token: string, owner: string, name: string): Promise<Collaborator[]> {
  const { data } = await call<Collaborator[]>(token, `${repoPath(owner, name)}/collaborators?per_page=100`);
  return data;
}
export async function listInvitations(token: string, owner: string, name: string): Promise<Invitation[]> {
  const { data } = await call<Invitation[]>(token, `${repoPath(owner, name)}/invitations?per_page=100`);
  return data;
}
/** Adds a collaborator (sends an invitation) or changes the role of an existing one. */
export async function setCollaborator(token: string, owner: string, name: string, username: string, permission: RepoRole): Promise<void> {
  await call(token, `${repoPath(owner, name)}/collaborators/${encodeURIComponent(username.trim())}`, { method: 'PUT', body: { permission } });
}
export async function removeCollaborator(token: string, owner: string, name: string, username: string): Promise<void> {
  await call(token, `${repoPath(owner, name)}/collaborators/${encodeURIComponent(username)}`, { method: 'DELETE' });
}
export async function cancelInvitation(token: string, owner: string, name: string, id: number): Promise<void> {
  await call(token, `${repoPath(owner, name)}/invitations/${id}`, { method: 'DELETE' });
}

export type GistFile = { filename: string; size: number; language: string | null; raw_url: string; content?: string; truncated?: boolean };
export type GistItem = { id: string; description: string | null; public: boolean; html_url: string; created_at: string; updated_at: string; files: Record<string, GistFile> };

export async function listGists(token: string): Promise<GistItem[]> {
  const { data } = await call<GistItem[]>(token, '/gists?per_page=50');
  return data;
}
export async function getGist(token: string, id: string): Promise<GistItem> {
  const { data } = await call<GistItem>(token, `/gists/${encodeURIComponent(id)}`);
  return data;
}
export async function createGist(token: string, input: { description: string; public: boolean; filename: string; content: string }): Promise<GistItem> {
  const { data } = await call<GistItem>(token, '/gists', { method: 'POST', body: { description: input.description.trim(), public: input.public, files: { [input.filename.trim()]: { content: input.content } } } });
  return data;
}
/** files: { name: { content } } edits/adds, { name: null } deletes, { name: { filename: 'new' } } renames. */
export async function updateGist(token: string, id: string, input: { description?: string; files?: Record<string, { content?: string; filename?: string } | null> }): Promise<GistItem> {
  const { data } = await call<GistItem>(token, `/gists/${encodeURIComponent(id)}`, { method: 'PATCH', body: input });
  return data;
}
export async function deleteGist(token: string, id: string): Promise<void> {
  await call(token, `/gists/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
