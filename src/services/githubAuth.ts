import * as SecureStore from 'expo-secure-store';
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

export async function saveSession(session: StoredSession): Promise<void> {
  ensureNativeSecureStorage();
  await SecureStore.setItemAsync(TOKEN_KEY, JSON.stringify(session), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
  });
}

export async function readSession(): Promise<StoredSession | null> {
  ensureNativeSecureStorage();
  const raw = await SecureStore.getItemAsync(TOKEN_KEY);
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed.accessToken || !parsed.user?.login) return null;
    return parsed;
  } catch {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    return null;
  }
}

export async function deleteSession(): Promise<void> {
  ensureNativeSecureStorage();
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}
