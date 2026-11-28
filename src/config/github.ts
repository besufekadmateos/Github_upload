import Constants from 'expo-constants';

export const GITHUB_CLIENT_ID = (Constants.expoConfig?.extra?.githubClientId as string | undefined) || '';
export const GITHUB_SCOPES = ['read:user', 'repo'];
export const GITHUB_DEVICE_VERIFICATION_URL = 'https://github.com/login/device';
