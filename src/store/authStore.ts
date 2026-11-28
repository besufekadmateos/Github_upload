import { create } from 'zustand';
import { deleteSession, readSession, saveSession, StoredSession, GitHubUser } from '../services/githubAuth';

type AuthState = {
  accessToken: string | null;
  user: GitHubUser | null;
  isHydrated: boolean;
  isConnected: boolean;
  hydrate: () => Promise<void>;
  connect: (session: StoredSession) => Promise<void>;
  disconnect: () => Promise<void>;
};

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  isHydrated: false,
  isConnected: false,
  hydrate: async () => {
    try {
      const session = await readSession();
      if (session) {
        set({ accessToken: session.accessToken, user: session.user, isConnected: true });
      }
    } catch (error) {
      console.warn('Unable to restore GitHub session:', error);
    } finally {
      set({ isHydrated: true });
    }
  },
  connect: async (session) => {
    await saveSession(session);
    set({ accessToken: session.accessToken, user: session.user, isConnected: true });
  },
  disconnect: async () => {
    await deleteSession();
    set({ accessToken: null, user: null, isConnected: false });
  }
}));
