import { create } from 'zustand';
import * as FileSystem from 'expo-file-system/legacy';

export type RepoSort = 'updated' | 'name' | 'stars';

export type UploadHistoryItem = {
  id: string;
  at: number;
  repo: string;          // owner/name
  branch: string;
  message: string;
  uploaded: number;
  failed: number;
  commitUrl: string | null;
  repositoryUrl: string;
};

type PersistedPrefs = {
  favorites: string[];
  history: UploadHistoryItem[];
  recentRepos: string[];
  sort: RepoSort;
  defaultCommitMessage: string;
  confirmDestructive: boolean;
  downloadFolder: { uri: string; name: string } | null;
  offlineCache: boolean;
};

type PrefsState = PersistedPrefs & {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  toggleFavorite: (fullName: string) => void;
  addHistory: (item: Omit<UploadHistoryItem, 'id' | 'at'>) => void;
  clearHistory: () => void;
  touchRecent: (fullName: string) => void;
  setSort: (sort: RepoSort) => void;
  setDefaultCommitMessage: (value: string) => void;
  setConfirmDestructive: (value: boolean) => void;
  setDownloadFolder: (folder: { uri: string; name: string } | null) => void;
  setOfflineCache: (value: boolean) => void;
  resetAll: () => void;
};

const FILE = `${FileSystem.documentDirectory ?? ''}github-manager-prefs.json`;

const DEFAULTS: PersistedPrefs = {
  favorites: [],
  history: [],
  recentRepos: [],
  sort: 'updated',
  defaultCommitMessage: 'Update project files',
  confirmDestructive: true,
  downloadFolder: null,
  offlineCache: true
};

async function persist(state: PersistedPrefs) {
  if (!FileSystem.documentDirectory) return;
  try {
    await FileSystem.writeAsStringAsync(FILE, JSON.stringify(state));
  } catch (error) {
    console.warn('Unable to save preferences:', error);
  }
}

function pick(state: PrefsState): PersistedPrefs {
  return {
    favorites: state.favorites,
    history: state.history,
    recentRepos: state.recentRepos,
    sort: state.sort,
    defaultCommitMessage: state.defaultCommitMessage,
    confirmDestructive: state.confirmDestructive,
    downloadFolder: state.downloadFolder,
    offlineCache: state.offlineCache
  };
}

export const usePrefsStore = create<PrefsState>((set, get) => {
  const update = (patch: Partial<PersistedPrefs>) => {
    set(patch);
    void persist(pick(get()));
  };
  return {
    ...DEFAULTS,
    hydrated: false,
    hydrate: async () => {
      try {
        if (FileSystem.documentDirectory) {
          const info = await FileSystem.getInfoAsync(FILE);
          if (info.exists) {
            const parsed = JSON.parse(await FileSystem.readAsStringAsync(FILE)) as Partial<PersistedPrefs>;
            set({ ...DEFAULTS, ...parsed });
          }
        }
      } catch (error) {
        console.warn('Unable to restore preferences:', error);
      } finally {
        set({ hydrated: true });
      }
    },
    toggleFavorite: (fullName) => {
      const current = get().favorites;
      update({ favorites: current.includes(fullName) ? current.filter((item) => item !== fullName) : [fullName, ...current] });
    },
    addHistory: (item) => {
      const entry: UploadHistoryItem = { ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now() };
      update({ history: [entry, ...get().history].slice(0, 50) });
    },
    clearHistory: () => update({ history: [] }),
    touchRecent: (fullName) => update({ recentRepos: [fullName, ...get().recentRepos.filter((item) => item !== fullName)].slice(0, 8) }),
    setSort: (sort) => update({ sort }),
    setDefaultCommitMessage: (value) => update({ defaultCommitMessage: value }),
    setConfirmDestructive: (value) => update({ confirmDestructive: value }),
    setDownloadFolder: (folder) => update({ downloadFolder: folder }),
    setOfflineCache: (value) => update({ offlineCache: value }),
    resetAll: () => update({ ...DEFAULTS })
  };
});
