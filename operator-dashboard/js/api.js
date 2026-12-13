/**
 * BaaS Software — REST & WebSocket API Client
 */

const ACCESS_KEY = 'baas_op_access_token';
const REFRESH_KEY = 'baas_op_refresh_token';

function detectApiOrigin() {
  const { protocol, hostname, port, origin } = window.location;
  if (protocol.startsWith('http') && (port === '8000' || !port)) {
    return origin;
  }
  if (protocol === 'file:') {
    return 'http://127.0.0.1:8000';
  }
  return `${protocol}//${hostname}:8000`;
}

export const API_ORIGIN = detectApiOrigin();
const API_BASE = `${API_ORIGIN}/api/v1`;

export function getAccessToken() {
  return localStorage.getItem(ACCESS_KEY);
}

export function setTokens(access, refresh) {
  if (access) localStorage.setItem(ACCESS_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

async function refreshAccessToken() {
  const refresh = localStorage.getItem(REFRESH_KEY);
  if (!refresh) return false;
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    setTokens(data.access_token, data.refresh_token);
    return true;
  } catch {
    return false;
  }
}

async function request(path, options = {}, retry = true) {
  const token = getAccessToken();
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401 && retry) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return request(path, options, false);
    }
    clearTokens();
  }

  if (res.status === 204) return null;

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: text };
  }

  if (!res.ok) {
    const message =
      typeof data?.detail === 'string'
        ? data.detail
        : Array.isArray(data?.detail)
          ? data.detail.map((e) => e.msg).join(', ')
          : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data;
}

export const authApi = {
  stationOperators: () => request('/auth/station-operators', {}, false),
  stationLogin: async (stationId, password) => {
    const data = await request('/auth/station-login', {
      method: 'POST',
      body: JSON.stringify({ station_id: Number(stationId), password }),
    }, false);
    if (data?.access_token) {
      setTokens(data.access_token, data.refresh_token);
    }
    return data;
  },
  login: async (email, password) => {
    const data = await request('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }, false);
    if (data?.access_token) {
      setTokens(data.access_token, data.refresh_token);
    }
    return data;
  },
  me: () => request('/auth/me'),
  logout: async () => {
    const refresh = localStorage.getItem(REFRESH_KEY);
    if (refresh) {
      try {
        await request('/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refresh_token: refresh }),
        }, false);
      } catch {
        // ignore logout error
      }
    }
    clearTokens();
  },
};

export const operatorApi = {
  overview: (stationId) =>
    request(`/operator/overview${stationId ? `?station_id=${stationId}` : ''}`),
  stations: () => request('/operator/stations'),
  updateStationStatus: (stationId, status) =>
    request(`/operator/stations/${stationId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  stationRack: (stationId) => request(`/operator/stations/${stationId}/rack`),
  slotAction: (stationId, slotId, payload) =>
    request(`/operator/stations/${stationId}/slots/${slotId}/action`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reservations: (stationId, status) => {
    const params = new URLSearchParams();
    if (stationId) params.set('station_id', stationId);
    if (status) params.set('status', status);
    const qs = params.toString();
    return request(`/operator/reservations${qs ? `?${qs}` : ''}`);
  },
  createReservation: (payload) =>
    request('/operator/reservations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  checkInReservation: (id) =>
    request(`/operator/reservations/${id}/check-in`, { method: 'POST' }),
  completeSwap: (id, payload) =>
    request(`/operator/reservations/${id}/complete-swap`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cancelReservation: (id, reason) =>
    request(`/operator/reservations/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  walkInSwap: (payload) =>
    request('/operator/walk-in-swap', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  batteries: (filters = {}) => {
    const params = new URLSearchParams();
    if (filters.status) params.set('status', filters.status);
    if (filters.stationId) params.set('station_id', filters.stationId);
    if (filters.search) params.set('search', filters.search);
    const qs = params.toString();
    return request(`/operator/batteries${qs ? `?${qs}` : ''}`);
  },
  commissionBattery: (payload) =>
    request('/operator/batteries', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  batteryDetail: (id) => request(`/operator/batteries/${id}/detail`),
  updateBatteryStatus: (id, status) =>
    request(`/operator/batteries/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  alerts: (activeOnly = false, stationId = null) => {
    const params = new URLSearchParams();
    if (activeOnly) params.set('active_only', 'true');
    if (stationId) params.set('station_id', stationId);
    const qs = params.toString();
    return request(`/operator/alerts${qs ? `?${qs}` : ''}`);
  },
  resolveAlert: (id) =>
    request(`/operator/alerts/${id}/resolve`, { method: 'POST' }),
  simTick: () => request('/operator/simulator/tick', { method: 'POST' }),
  injectFault: (payload) =>
    request('/operator/simulator/inject-fault', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  swaps: (stationId) =>
    request(`/operator/swaps${stationId ? `?station_id=${stationId}` : ''}`),
  chargingSessions: (stationId, activeOnly = false) => {
    const params = new URLSearchParams();
    if (stationId) params.set('station_id', stationId);
    if (activeOnly) params.set('active_only', 'true');
    const qs = params.toString();
    return request(`/operator/charging-sessions${qs ? `?${qs}` : ''}`);
  },
  transactions: () => request('/operator/transactions'),
  customers: (search) =>
    request(`/operator/customers${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  serviceRequests: (stationId) =>
    request(`/operator/service-requests${stationId ? `?station_id=${stationId}` : ''}`),
  updateServiceRequestStatus: (id, status) =>
    request(`/operator/service-requests/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};

export function connectOperatorWebSocket({ onEvent, onStatusChange }) {
  let socket = null;
  let stopped = false;
  let reconnectTimer = null;

  function open() {
    if (stopped) return;
    const token = getAccessToken();
    if (!token) return;

    const wsOrigin = API_ORIGIN.replace(/^http/, 'ws');
    socket = new WebSocket(`${wsOrigin}/api/v1/realtime/ws?token=${encodeURIComponent(token)}`);

    socket.onopen = () => {
      onStatusChange(true);
      socket.send(JSON.stringify({ action: 'subscribe', channels: ['all', 'safety.alerts'] }));
    };

    socket.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        onEvent(msg);
      } catch {
        // ignore non-JSON messages
      }
    };

    socket.onclose = () => {
      onStatusChange(false);
      if (!stopped) {
        reconnectTimer = setTimeout(open, 4000);
      }
    };

    socket.onerror = () => {
      onStatusChange(false);
    };
  }

  open();

  return {
    subscribeStation(stationId) {
      if (socket && socket.readyState === WebSocket.OPEN && stationId) {
        socket.send(JSON.stringify({ action: 'subscribe', channels: [`station:${stationId}`] }));
      }
    },
    close() {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) socket.close();
    },
  };
}
