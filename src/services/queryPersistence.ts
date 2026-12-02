/**
 * Offline cache: saves selected read-only query results (repository lists, details, issues, notifications…)
 * to the app's private storage so they appear instantly on launch and stay visible without a connection.
 *
 * Safety rules:
 * - the access token is never written (keys containing it are masked, and the file is refused if it would
 *   contain the token anywhere),
 * - the cache belongs to one account and is discarded for another,
 * - file contents and other large data are not cached,
 * - everything is deleted on disconnect or when the user switches the cache off.
 */
import * as FileSystem from 'expo-file-system/legacy';
import type { QueryClient } from '@tanstack/react-query';

const FILE = `${FileSystem.documentDirectory ?? ''}github-manager-query-cache.json`;
const VERSION = 1;
const TOKEN_PLACEHOLDER = '\u0000token';
const MAX_ENTRY_CHARS = 150_000;
const MAX_TOTAL_CHARS = 2_000_000;
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const SAVE_DELAY_MS = 3000;

const CACHEABLE = new Set([
  'github-repositories', 'github-dashboard-repositories', 'github-repository', 'github-repository-languages',
  'repo-branches', 'repo-tags', 'repo-issues', 'repo-pulls', 'repo-releases', 'repo-runs', 'repo-commits',
  'repo-contents', 'repo-readme', 'repo-contributors', 'repo-activity', 'repo-starred', 'repo-collaborators',
  'starred', 'gists', 'notifications'
]);

type Entry = { key: unknown[]; data: unknown; updatedAt: number };
type CacheFile = { version: number; login: string; savedAt: number; entries: Entry[] };

const mask = (key: readonly unknown[], token: string) => key.map((part) => (part === token ? TOKEN_PLACEHOLDER : part));
const unmask = (key: unknown[], token: string) => key.map((part) => (part === TOKEN_PLACEHOLDER ? token : part));
const cacheable = (key: readonly unknown[]) => typeof key[0] === 'string' && CACHEABLE.has(key[0] as string);

export async function clearQueryCache(): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  await FileSystem.deleteAsync(FILE, { idempotent: true }).catch(() => undefined);
}

/** Puts saved results back into the query client. Returns how many were restored. */
export async function restoreQueryCache(client: QueryClient, token: string, login: string): Promise<number> {
  if (!FileSystem.documentDirectory) return 0;
  try {
    const info = await FileSystem.getInfoAsync(FILE);
    if (!info.exists) return 0;
    const parsed = JSON.parse(await FileSystem.readAsStringAsync(FILE)) as CacheFile;
    if (parsed.version !== VERSION || parsed.login !== login) { await clearQueryCache(); return 0; }
    let restored = 0;
    for (const entry of parsed.entries) {
      if (!Array.isArray(entry.key) || !cacheable(entry.key)) continue;
      if (Date.now() - entry.updatedAt > MAX_AGE_MS) continue;
      const key = unmask(entry.key, token);
      if (client.getQueryData(key) !== undefined) continue;          // never overwrite fresher data
      client.setQueryData(key, entry.data, { updatedAt: entry.updatedAt });
      restored += 1;
    }
    return restored;
  } catch (error) {
    console.warn('Unable to restore the offline cache:', error);
    await clearQueryCache();
    return 0;
  }
}

async function save(client: QueryClient, token: string, login: string) {
  if (!FileSystem.documentDirectory) return;
  const entries: Entry[] = [];
  for (const query of client.getQueryCache().getAll()) {
    if (query.state.status !== 'success' || query.state.data === undefined || !cacheable(query.queryKey)) continue;
    entries.push({ key: mask(query.queryKey, token), data: query.state.data, updatedAt: query.state.dataUpdatedAt });
  }
  entries.sort((a, b) => b.updatedAt - a.updatedAt);

  const kept: Entry[] = [];
  let total = 0;
  for (const entry of entries) {
    let size = 0;
    try { size = JSON.stringify(entry).length; } catch { continue; }
    if (size > MAX_ENTRY_CHARS || total + size > MAX_TOTAL_CHARS) continue;
    total += size;
    kept.push(entry);
  }

  const payload: CacheFile = { version: VERSION, login, savedAt: Date.now(), entries: kept };
  const json = JSON.stringify(payload);
  if (token && json.includes(token)) { console.warn('Offline cache not saved: it would contain the access token.'); return; }
  await FileSystem.writeAsStringAsync(FILE, json);
}

/** Saves the cache a few seconds after the last change. Returns a function that stops saving. */
export function startQueryPersistence(client: QueryClient, token: string, login: string): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void save(client, token, login).catch((e) => console.warn('Offline cache save failed:', e)); }, SAVE_DELAY_MS);
  };
  const unsubscribe = client.getQueryCache().subscribe(schedule);
  return () => { unsubscribe(); if (timer) clearTimeout(timer); };
}
