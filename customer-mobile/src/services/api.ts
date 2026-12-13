/**
 * BaaS Customer Mobile — Unified Axios API Client
 * Features:
 * - Dynamic base URL resolution (LAN IP / Config)
 * - Automatic Bearer token injection
 * - Transparent 401 token refresh rotation
 * - Full CRUD client methods for all 5 tabs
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
  UpdateProfilePayload,
  BatteryPassport,
  TelemetryRecord,
  SafetyAlert,
  Subscription,
  Plan,
  SubscribePayload,
  Transaction,
  ServiceRequest,
  CreateServiceRequestPayload,
  Station,
  StationAvailability,
  Reservation,
  CreateReservationPayload,
  SwapHistory,
  Vehicle,
  CreateVehiclePayload,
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
    if (!config.baseURL) {
      config.baseURL = await getApiBaseUrl();
    }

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

  updateProfile: async (payload: UpdateProfilePayload): Promise<User> => {
    const res = await apiClient.patch<User>('/api/v1/customers/me', payload);
    return res.data;
  },

  listVehicles: async (): Promise<Vehicle[]> => {
    const res = await apiClient.get<Vehicle[]>('/api/v1/customers/me/vehicles');
    return res.data;
  },

  addVehicle: async (payload: CreateVehiclePayload): Promise<Vehicle> => {
    const res = await apiClient.post<Vehicle>('/api/v1/customers/me/vehicles', payload);
    return res.data;
  },

  setPrimaryVehicle: async (vehicleId: number): Promise<Vehicle> => {
    const res = await apiClient.patch<Vehicle>(`/api/v1/customers/me/vehicles/${vehicleId}`, {
      is_primary: true,
    });
    return res.data;
  },

  deleteVehicle: async (vehicleId: number): Promise<void> => {
    await apiClient.delete(`/api/v1/customers/me/vehicles/${vehicleId}`);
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
        return null;
      }
      throw err;
    }
  },

  getBatteryPassport: async (identifier: string): Promise<BatteryPassport> => {
    const res = await apiClient.get<BatteryPassport>(`/api/v1/batteries/${identifier}`);
    return res.data;
  },

  getBatteryTelemetry: async (identifier: string, limit: number = 30): Promise<TelemetryRecord[]> => {
    const res = await apiClient.get<TelemetryRecord[]>(`/api/v1/batteries/${identifier}/telemetry?limit=${limit}`);
    return res.data;
  },

  getBatteryAlerts: async (identifier: string): Promise<SafetyAlert[]> => {
    const res = await apiClient.get<SafetyAlert[]>(`/api/v1/batteries/${identifier}/alerts`);
    return res.data;
  },
};

export const subscriptionApi = {
  getMySubscription: async (): Promise<Subscription | null> => {
    const res = await apiClient.get<Subscription | null>('/api/v1/subscriptions/my');
    return res.data;
  },

  listPlans: async (): Promise<Plan[]> => {
    const res = await apiClient.get<Plan[]>('/api/v1/subscriptions/plans');
    return res.data;
  },

  subscribe: async (payload: SubscribePayload): Promise<Transaction> => {
    const res = await apiClient.post<Transaction>('/api/v1/subscriptions/subscribe', payload);
    return res.data;
  },

  listTransactions: async (): Promise<Transaction[]> => {
    const res = await apiClient.get<Transaction[]>('/api/v1/subscriptions/transactions');
    return res.data;
  },

  payPerSwap: async (reservationId: number): Promise<Transaction> => {
    const res = await apiClient.post<Transaction>('/api/v1/subscriptions/pay-per-swap', {
      reservation_id: reservationId,
    });
    return res.data;
  },
};

export const serviceRequestApi = {
  create: async (payload: CreateServiceRequestPayload): Promise<ServiceRequest> => {
    const res = await apiClient.post<ServiceRequest>('/api/v1/service-requests', payload);
    return res.data;
  },

  listMy: async (): Promise<ServiceRequest[]> => {
    const res = await apiClient.get<ServiceRequest[]>('/api/v1/service-requests/my');
    return res.data;
  },

  cancel: async (requestId: number): Promise<ServiceRequest> => {
    const res = await apiClient.post<ServiceRequest>(`/api/v1/service-requests/${requestId}/cancel`);
    return res.data;
  },
};

export const stationApi = {
  listStations: async (): Promise<Station[]> => {
    const res = await apiClient.get<Station[]>('/api/v1/stations');
    return res.data;
  },

  getStationAvailability: async (stationId: number): Promise<StationAvailability> => {
    const res = await apiClient.get<StationAvailability>(`/api/v1/stations/${stationId}/availability`);
    return res.data;
  },
};

export const reservationApi = {
  listMyReservations: async (): Promise<Reservation[]> => {
    const res = await apiClient.get<Reservation[]>('/api/v1/reservations');
    return res.data;
  },

  createReservation: async (payload: CreateReservationPayload): Promise<Reservation> => {
    const res = await apiClient.post<Reservation>('/api/v1/reservations', payload);
    return res.data;
  },

  cancelReservation: async (reservationId: number): Promise<Reservation> => {
    const res = await apiClient.post<Reservation>(`/api/v1/reservations/${reservationId}/cancel`);
    return res.data;
  },

  listMySwapHistory: async (): Promise<SwapHistory[]> => {
    const res = await apiClient.get<SwapHistory[]>('/api/v1/reservations/history/all');
    return res.data;
  },
};
