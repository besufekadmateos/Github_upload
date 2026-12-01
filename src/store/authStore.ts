import { create } from 'zustand';
import { FALLBACK_NOTICE, GitHubUser, StorageMode, StoredSession, checkToken, deleteSession, readSession, saveSession } from '../services/githubAuth';

type AuthState = {
  accessToken: string | null;
  user: GitHubUser | null;
  isHydrated: boolean;
  isConnected: boolean;
  storageMode: StorageMode | null;
  /** Something the user should know about their saved sign-in (shown in Settings). */
  sessionNotice: string | null;
  hydrate: () => Promise<void>;
  connect: (session: StoredSession) => Promise<void>;
  disconnect: () => Promise<void>;
};

const READ_TIMEOUT_MS = 10000;

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(fallback); });
  });
}

export const useAuthStore = create<AuthState>((set, get) => ({
  accessToken: null,
  user: null,
  isHydrated: false,
  isConnected: false,
  storageMode: null,
  sessionNotice: null,

  hydrate: async () => {
    const result = await withTimeout(readSession(), READ_TIMEOUT_MS, { session: null, mode: null, error: 'Reading your saved GitHub sign-in took too long. Tap "Try again", or connect again.' });
    if (result.session) {
      // Restore instantly (works offline); verify the token quietly in the background.
      set({
        accessToken: result.session.accessToken, user: result.session.user, isConnected: true, isHydrated: true,
        storageMode: result.mode, sessionNotice: result.mode === 'private-file' ? FALLBACK_NOTICE : null
      });
      const token = result.session.accessToken;
      void checkToken(token).then(async (check) => {
        if (get().accessToken !== token) return;
        if (check.state === 'invalid') {
          await deleteSession().catch(() => undefined);
          set({ accessToken: null, user: null, isConnected: false, storageMode: null, sessionNotice: 'GitHub no longer accepts your saved sign-in (it may have been revoked). Please connect again.' });
        } else if (check.state === 'valid') {
          set({ user: { ...result.session!.user, ...check.user } });
        }
      });
      return;
    }
    set({ isHydrated: true, sessionNotice: result.error });
  },

  connect: async (session) => {
    let mode: StorageMode | null = null;
    let notice: string | null = null;
    try {
      mode = (await saveSession(session)).mode;
      if (mode === 'private-file') notice = FALLBACK_NOTICE;
    } catch (error) {
      notice = error instanceof Error ? error.message : 'Your sign-in could not be saved on this device.';
    }
    // Stay signed in for this run even if saving failed, but tell the user.
    set({ accessToken: session.accessToken, user: session.user, isConnected: true, storageMode: mode, sessionNotice: notice });
  },

  disconnect: async () => {
    await deleteSession();
    set({ accessToken: null, user: null, isConnected: false, storageMode: null, sessionNotice: null });
  }
}));
