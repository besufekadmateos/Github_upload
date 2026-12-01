import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

const TOKEN_KEY = 'github-manager.auth.v1';
const API_BASE = 'https://api.github.com';
const DEVICE_CODE_URL = 'https://github.com/login/device/code';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';

export type GitHubUser = {
  id: number;
  login: string;
  name: string | null;
  avatar_url: string;
  html_url: string;
  bio: string | null;
  public_repos: number;
  followers: number;
};

export type StoredSession = {
  accessToken: string;
  user: GitHubUser;
  savedAt: number;
};

export type DeviceAuthorization = {
  device_code: string;
  user_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
};

type OAuthError = {
  error?: string;
  error_description?: string;
  access_token?: string;
};

function ensureNativeSecureStorage() {
  if (Platform.OS === 'web') {
    throw new Error('Secure token storage is available in the Android and iOS app, not the web preview.');
  }
}

function formBody(values: Record<string, string>): string {
  return Object.entries(values)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

async function readOAuthError(response: Response): Promise<OAuthError> {
  try {
    return await response.json() as OAuthError;
  } catch {
    return {};
  }
}

export async function requestDeviceAuthorization(clientId: string, scopes: string[]): Promise<DeviceAuthorization> {
  const response = await fetch(DEVICE_CODE_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: formBody({ client_id: clientId, scope: scopes.join(' ') })
  });

  const payload = await response.json() as DeviceAuthorization & OAuthError;
  if (!response.ok || !payload.device_code || !payload.user_code || !payload.verification_uri) {
    const error = payload.error;
    if (error === 'device_flow_disabled') {
      throw new Error('Device Flow is not enabled for this GitHub OAuth App. Open its settings and enable “Device Flow”.');
    }
    throw new Error(payload.error_description || error || `GitHub could not start device authorization (${response.status}).`);
  }

  return {
    device_code: payload.device_code,
    user_code: payload.user_code,
    verification_uri: payload.verification_uri,
    expires_in: payload.expires_in || 900,
    interval: payload.interval || 5
  };
}

const wait = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export async function pollForDeviceAccessToken(
  clientId: string,
  authorization: DeviceAuthorization,
  isCancelled: () => boolean,
  onStatus?: (message: string) => void
): Promise<string> {
  const expiresAt = Date.now() + authorization.expires_in * 1000;
  let intervalSeconds = Math.max(authorization.interval, 5);

  while (Date.now() < expiresAt) {
    await wait(intervalSeconds * 1000);
    if (isCancelled()) throw new Error('Sign-in cancelled.');

    const response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: formBody({
        client_id: clientId,
        device_code: authorization.device_code,
        grant_type: DEVICE_GRANT
      })
    });

    const payload = await readOAuthError(response);
    if (payload.access_token) return payload.access_token;

    switch (payload.error) {
      case 'authorization_pending':
        onStatus?.('Waiting for you to approve the request on GitHub…');
        break;
      case 'slow_down':
        intervalSeconds = Math.max(intervalSeconds + 5, Number((payload as OAuthError & { interval?: number }).interval) || 0);
        onStatus?.('GitHub asked us to slow down. Still waiting for approval…');
        break;
      case 'expired_token':
      case 'token_expired':
        throw new Error('This verification code expired. Start the connection again to get a new code.');
      case 'access_denied':
        throw new Error('Authorization was declined on GitHub. You can try again whenever you are ready.');
      case 'device_flow_disabled':
        throw new Error('Device Flow is disabled for this GitHub OAuth App. Enable it in the app settings and try again.');
      case 'incorrect_client_credentials':
        throw new Error('GitHub did not accept the Client ID. Check EXPO_PUBLIC_GITHUB_CLIENT_ID in your .env file.');
      case 'incorrect_device_code':
        throw new Error('GitHub rejected the temporary device code. Please start sign-in again.');
      default:
        if (payload.error) throw new Error(payload.error_description || `GitHub authorization failed: ${payload.error}`);
        if (!response.ok) throw new Error(`GitHub authorization request failed (${response.status}).`);
        throw new Error('GitHub returned an unexpected authorization response. Please try again.');
    }
  }

  throw new Error('The verification code expired after 15 minutes. Start the connection again to get a new code.');
}

export async function getGitHubUser(accessToken: string): Promise<GitHubUser> {
  const response = await fetch(`${API_BASE}/user`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${accessToken}`,
      'X-GitHub-Api-Version': '2022-11-28'
    }
  });

  if (!response.ok) {
    if (response.status === 401) throw new Error('GitHub rejected this token. Please connect again.');
    throw new Error(`GitHub profile request failed (${response.status}). Please try again.`);
  }

  return response.json() as Promise<GitHubUser>;
}

export type StorageMode = 'secure' | 'private-file';
export type SessionReadResult = { session: StoredSession | null; mode: StorageMode | null; error: string | null };

export const FALLBACK_NOTICE = 'Secure storage is not working on this device, so your sign-in is kept in the app\'s private storage instead. It is still protected by Android\'s app sandbox.';
const FALLBACK_FILE = `${FileSystem.documentDirectory ?? ''}github-manager-session.json`;

/** Keep the stored session small (SecureStore is meant for values under ~2 KB). */
function slimSession(session: StoredSession): StoredSession {
  const u = session.user;
  return {
    accessToken: session.accessToken,
    savedAt: session.savedAt,
    user: {
      id: u.id, login: u.login, name: u.name ?? null, avatar_url: u.avatar_url, html_url: u.html_url,
      bio: u.bio ? u.bio.slice(0, 160) : null, public_repos: u.public_repos ?? 0, followers: u.followers ?? 0
    }
  };
}

function parseSession(raw: string | null): StoredSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredSession;
    return parsed.accessToken && parsed.user?.login ? parsed : null;
  } catch {
    return null;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Android Keystore can be briefly unavailable right after a cold start, so retry a few times. */
async function withRetry<T>(job: () => Promise<T>, delays = [0, 400, 1200]): Promise<T> {
  let lastError: unknown;
  for (const delay of delays) {
    if (delay) await sleep(delay);
    try { return await job(); } catch (error) { lastError = error; }
  }
  throw lastError;
}

async function removeFallbackFile() {
  if (FileSystem.documentDirectory) await FileSystem.deleteAsync(FALLBACK_FILE, { idempotent: true }).catch(() => undefined);
}

/**
 * Saves the session and verifies it by reading it back. Prefers Android secure storage; if that
 * does not work on this device it falls back to the app's private storage so the user stays signed in.
 */
export async function saveSession(session: StoredSession): Promise<{ mode: StorageMode }> {
  ensureNativeSecureStorage();
  const payload = JSON.stringify(slimSession(session));

  try {
    await withRetry(() => SecureStore.setItemAsync(TOKEN_KEY, payload));
    const back = await withRetry(() => SecureStore.getItemAsync(TOKEN_KEY));
    if (back === payload) {
      await removeFallbackFile();
      return { mode: 'secure' };
    }
  } catch (error) {
    console.warn('Secure storage failed, using private storage fallback:', error);
  }

  if (FileSystem.documentDirectory) {
    try {
      await FileSystem.writeAsStringAsync(FALLBACK_FILE, payload);
      const back = await FileSystem.readAsStringAsync(FALLBACK_FILE);
      if (back === payload) return { mode: 'private-file' };
    } catch (error) {
      console.warn('Private storage fallback failed:', error);
    }
  }
  throw new Error('This device could not save your GitHub sign-in, so you will need to connect again next time you open the app.');
}

export async function readSession(): Promise<SessionReadResult> {
  ensureNativeSecureStorage();
  let secureProblem = false;

  try {
    const raw = await withRetry(() => SecureStore.getItemAsync(TOKEN_KEY));
    if (raw) {
      const parsed = parseSession(raw);
      if (parsed) return { session: parsed, mode: 'secure', error: null };
      await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined); // corrupt entry
    }
  } catch (error) {
    secureProblem = true;
    console.warn('Unable to read secure storage:', error);
  }

  if (FileSystem.documentDirectory) {
    try {
      const info = await FileSystem.getInfoAsync(FALLBACK_FILE);
      if (info.exists) {
        const parsed = parseSession(await FileSystem.readAsStringAsync(FALLBACK_FILE));
        if (parsed) return { session: parsed, mode: 'private-file', error: null };
      }
    } catch (error) {
      console.warn('Unable to read private storage:', error);
    }
  }

  return {
    session: null,
    mode: null,
    error: secureProblem ? 'Your saved GitHub sign-in could not be read from secure storage. Tap "Try again", or connect again.' : null
  };
}

export async function deleteSession(): Promise<void> {
  ensureNativeSecureStorage();
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined);
  await removeFallbackFile();
}

/** Checks a saved token without throwing on network trouble (offline must not log you out). */
export async function checkToken(accessToken: string): Promise<{ state: 'valid'; user: GitHubUser } | { state: 'invalid' } | { state: 'unknown' }> {
  try {
    const response = await fetch(`${API_BASE}/user`, {
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${accessToken}`, 'X-GitHub-Api-Version': '2022-11-28' }
    });
    if (response.status === 401) return { state: 'invalid' };
    if (!response.ok) return { state: 'unknown' };
    return { state: 'valid', user: await response.json() as GitHubUser };
  } catch {
    return { state: 'unknown' };
  }
}
