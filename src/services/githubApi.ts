const API_BASE = 'https://api.github.com';
const API_VERSION = '2022-11-28';

export type GitHubRepository = {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  private: boolean;
  fork: boolean;
  html_url: string;
  clone_url: string;
  ssh_url: string;
  language: string | null;
  stargazers_count: number;
  watchers_count: number;
  forks_count: number;
  open_issues_count: number;
  default_branch: string;
  visibility: 'public' | 'private' | 'internal';
  created_at: string;
  updated_at: string;
  pushed_at: string | null;
  size: number;
  topics?: string[];
  archived?: boolean;
  homepage?: string | null;
  license?: { name: string } | null;
  permissions?: { admin: boolean; push: boolean; pull: boolean };
  owner: { login: string; avatar_url: string; html_url: string };
};

export type RepositoryPage = {
  items: GitHubRepository[];
  hasNextPage: boolean;
};

export type CreateRepositoryInput = {
  name: string;
  description?: string;
  private: boolean;
  auto_init: boolean;
};

function apiHeaders(token: string, json = false): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': API_VERSION,
    ...(json ? { 'Content-Type': 'application/json' } : {})
  };
}

async function parseError(response: Response): Promise<Error> {
  let message = `GitHub API request failed (${response.status}).`;
  try {
    const payload = await response.json() as { message?: string; errors?: Array<{ message?: string }> };
    if (payload.message) message = payload.message;
    if (payload.errors?.length) {
      message += ` ${payload.errors.map((item) => item.message).filter(Boolean).join(' ')}`;
    }
  } catch {
    // Keep the status-based message when GitHub does not return JSON.
  }

  if (response.status === 401) return new Error('Your GitHub session is no longer valid. Disconnect and connect again in Settings.');
  if (response.status === 403) return new Error(`${message} You may have reached an API limit or lack the required permission.`);
  if (response.status === 404) return new Error('GitHub could not find this repository. It may have been renamed or deleted, or your account may not have access.');
  if (response.status === 422) return new Error(`${message} Check the repository name and try again.`);
  return new Error(message);
}

async function apiRequest<T>(token: string, path: string, init?: RequestInit): Promise<{ data: T; response: Response }> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...apiHeaders(token, Boolean(init?.body)), ...((init?.headers || {}) as Record<string, string>) }
  });
  if (!response.ok) throw await parseError(response);
  return { data: await response.json() as T, response };
}

function hasNextPage(linkHeader: string | null): boolean {
  return Boolean(linkHeader && /rel="next"/.test(linkHeader));
}

export async function getAuthenticatedRepositories(
  token: string,
  page = 1,
  perPage = 30
): Promise<RepositoryPage> {
  const { data, response } = await apiRequest<GitHubRepository[]>(
    token,
    `/user/repos?visibility=all&affiliation=owner%2Ccollaborator%2Corganization_member&sort=updated&direction=desc&per_page=${perPage}&page=${page}`
  );
  return { items: data, hasNextPage: hasNextPage(response.headers.get('Link')) };
}

export async function getRepository(token: string, owner: string, name: string): Promise<GitHubRepository> {
  const { data } = await apiRequest<GitHubRepository>(token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`);
  return data;
}

export async function getRepositoryLanguages(token: string, owner: string, name: string): Promise<Record<string, number>> {
  const { data } = await apiRequest<Record<string, number>>(token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/languages`);
  return data;
}

export async function createRepository(token: string, input: CreateRepositoryInput): Promise<GitHubRepository> {
  const { data } = await apiRequest<GitHubRepository>(token, '/user/repos', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name.trim(),
      description: input.description?.trim() || undefined,
      private: input.private,
      auto_init: input.auto_init,
      has_issues: true,
      has_projects: true,
      has_wiki: true
    })
  });
  return data;
}

export function formatRelativeDate(value: string | null | undefined): string {
  if (!value) return 'Not available';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not available';
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days} days ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  return `${Math.floor(days / 365)} years ago`;
}

export function formatBytesFromKb(kb: number): string {
  if (kb < 1024) return `${kb} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
