/**
 * BaaS Customer Mobile — Secure Token & State Storage
 * Uses Expo SecureStore for encrypted, keychain-backed persistence.
 */
import * as SecureStore from 'expo-secure-store';
import { User } from '../types/api';

const KEY_ACCESS_TOKEN = 'baas_access_token';
const KEY_REFRESH_TOKEN = 'baas_refresh_token';
const KEY_USER_PROFILE = 'baas_user_profile';

export async function saveTokens(accessToken: string, refreshToken: string): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(KEY_ACCESS_TOKEN, accessToken),
    SecureStore.setItemAsync(KEY_REFRESH_TOKEN, refreshToken),
  ]);
}

export async function getAccessToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(KEY_ACCESS_TOKEN);
  } catch {
    return null;
  }
}

export async function getRefreshToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(KEY_REFRESH_TOKEN);
  } catch {
    return null;
  }
}

export async function clearTokens(): Promise<void> {
  await Promise.allSettled([
    SecureStore.deleteItemAsync(KEY_ACCESS_TOKEN),
    SecureStore.deleteItemAsync(KEY_REFRESH_TOKEN),
    SecureStore.deleteItemAsync(KEY_USER_PROFILE),
  ]);
}

export async function saveUserProfile(user: User): Promise<void> {
  await SecureStore.setItemAsync(KEY_USER_PROFILE, JSON.stringify(user));
}

export async function getUserProfile(): Promise<User | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEY_USER_PROFILE);
    if (!raw) return null;
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}
