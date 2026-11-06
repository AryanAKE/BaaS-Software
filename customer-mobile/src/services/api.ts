/**
 * BaaS Customer Mobile — Unified Axios API Client
 * Features:
 * - Dynamic base URL resolution (LAN IP / Config)
 * - Automatic Bearer token injection
 * - Transparent 401 token refresh rotation
 * - Clean typed API service methods
 */
import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { getApiBaseUrl } from '../constants/config';
import {
  getAccessToken,
  getRefreshToken,
  saveTokens,
  clearTokens,
} from './storage';
import {
  TokenResponse,
  User,
  LoginPayload,
  RegisterPayload,
  BatteryPassport,
  Subscription,
  Station,
  Reservation,
  SwapHistory,
} from '../types/api';

// Create base axios instance
export const apiClient = axios.create({
  timeout: 12000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

// Auth expiration callback subscriber
let authExpiredCallback: (() => void) | null = null;

export function setAuthExpiredHandler(handler: () => void) {
  authExpiredCallback = handler;
}

// ── Request Interceptor: Attach dynamic Base URL & Bearer Token ──────────────
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    // Dynamically resolve base URL if not already an absolute URL
    if (!config.baseURL) {
      config.baseURL = await getApiBaseUrl();
    }

    // Attach JWT access token if available
    const token = await getAccessToken();
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// ── Response Interceptor: 401 Refresh Token Rotation ─────────────────────────
let isRefreshing = false;
let failedQueue: Array<{
  resolve: (value?: unknown) => void;
  reject: (reason?: unknown) => void;
}> = [];

const processQueue = (error: Error | null, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    // If 401 and not already retried
    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/auth/login') &&
      !originalRequest.url?.includes('/auth/register') &&
      !originalRequest.url?.includes('/auth/refresh')
    ) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return apiClient(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const refreshToken = await getRefreshToken();
        if (!refreshToken) {
          throw new Error('No refresh token available');
        }

        const baseUrl = await getApiBaseUrl();
        const refreshResponse = await axios.post<TokenResponse>(
          `${baseUrl}/api/v1/auth/refresh`,
          { refresh_token: refreshToken }
        );

        const { access_token, refresh_token } = refreshResponse.data;
        await saveTokens(access_token, refresh_token);

        processQueue(null, access_token);
        originalRequest.headers.Authorization = `Bearer ${access_token}`;
        return apiClient(originalRequest);
      } catch (refreshErr) {
        processQueue(refreshErr as Error, null);
        await clearTokens();
        if (authExpiredCallback) {
          authExpiredCallback();
        }
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

// ── Typed API Endpoints ──────────────────────────────────────────────────────

export const authApi = {
  login: async (payload: LoginPayload): Promise<TokenResponse> => {
    const res = await apiClient.post<TokenResponse>('/api/v1/auth/login', payload);
    return res.data;
  },

  register: async (payload: RegisterPayload): Promise<TokenResponse> => {
    const res = await apiClient.post<TokenResponse>('/api/v1/auth/register', payload);
    return res.data;
  },

  logout: async (): Promise<void> => {
    try {
      const refreshToken = await getRefreshToken();
      if (refreshToken) {
        await apiClient.post('/api/v1/auth/logout', { refresh_token: refreshToken });
      }
    } catch {
      // Ignore server logout errors on client teardown
    } finally {
      await clearTokens();
    }
  },

  getMe: async (): Promise<User> => {
    const res = await apiClient.get<User>('/api/v1/auth/me');
    return res.data;
  },
};

export const customerApi = {
  getProfile: async (): Promise<User> => {
    const res = await apiClient.get<User>('/api/v1/customers/me');
    return res.data;
  },
};

export const batteryApi = {
  getMyCurrentBattery: async (): Promise<BatteryPassport | null> => {
    try {
      const res = await apiClient.get<BatteryPassport>('/api/v1/batteries/my/current');
      return res.data;
    } catch (err: unknown) {
      const error = err as AxiosError;
      if (error.response?.status === 404) {
        return null; // Customer does not have an active swapped battery yet
      }
      throw err;
    }
  },
};

export const subscriptionApi = {
  getMySubscription: async (): Promise<Subscription | null> => {
    const res = await apiClient.get<Subscription | null>('/api/v1/subscriptions/my');
    return res.data;
  },
};

export const stationApi = {
  listStations: async (): Promise<Station[]> => {
    const res = await apiClient.get<Station[]>('/api/v1/stations');
    return res.data;
  },
};

export const reservationApi = {
  listMyReservations: async (): Promise<Reservation[]> => {
    const res = await apiClient.get<Reservation[]>('/api/v1/reservations');
    return res.data;
  },

  listMySwapHistory: async (): Promise<SwapHistory[]> => {
    const res = await apiClient.get<SwapHistory[]>('/api/v1/reservations/history/all');
    return res.data;
  },
};
