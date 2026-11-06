/**
 * BaaS Customer Mobile — App & Network Configuration
 * Configurable API Base URL that seamlessly supports:
 * 1. Physical iPhone / Android over Wi-Fi LAN
 * 2. EXPO_PUBLIC_API_URL environment variable
 * 3. Auto-detected Expo debugger host (Constants.expoConfig.hostUri)
 * 4. Runtime user-configurable base URL via settings modal
 */
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const STORAGE_KEY_API_URL = 'baas_custom_api_url';

/**
 * Automatically determine best default host for physical devices and simulators.
 */
function resolveDefaultHost(): string {
  // 1. Explicit env var
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  // 2. Auto-detect from Expo packager / debugger host (e.g., "10.89.0.70:8081")
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const ip = hostUri.split(':')[0];
    if (ip && ip !== 'localhost' && ip !== '127.0.0.1') {
      return `http://${ip}:8000`;
    }
  }

  // 3. Fallback to developer laptop Wi-Fi LAN IP detected during environment inspection
  return 'http://10.89.0.70:8000';
}

export const DEFAULT_API_BASE_URL = resolveDefaultHost();

let cachedApiUrl: string | null = null;

export async function getApiBaseUrl(): Promise<string> {
  if (cachedApiUrl) return cachedApiUrl;
  try {
    const custom = await SecureStore.getItemAsync(STORAGE_KEY_API_URL);
    if (custom && custom.startsWith('http')) {
      cachedApiUrl = custom;
      return custom;
    }
  } catch {
    // Fallback if SecureStore unavailable
  }
  cachedApiUrl = DEFAULT_API_BASE_URL;
  return cachedApiUrl;
}

export async function setApiBaseUrl(newUrl: string): Promise<void> {
  let cleaned = newUrl.trim();
  if (cleaned.endsWith('/')) {
    cleaned = cleaned.slice(0, -1);
  }
  cachedApiUrl = cleaned;
  try {
    await SecureStore.setItemAsync(STORAGE_KEY_API_URL, cleaned);
  } catch (err) {
    console.warn('Failed to persist custom API URL to SecureStore:', err);
  }
}

export async function resetApiBaseUrl(): Promise<string> {
  cachedApiUrl = DEFAULT_API_BASE_URL;
  try {
    await SecureStore.deleteItemAsync(STORAGE_KEY_API_URL);
  } catch {
    // Ignore error
  }
  return DEFAULT_API_BASE_URL;
}
