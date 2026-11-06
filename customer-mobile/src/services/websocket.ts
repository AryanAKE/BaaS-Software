/**
 * BaaS Customer Mobile — Real-Time WebSocket Hook
 * Connects to FastAPI backend WebSocket (/api/v1/realtime/ws?token=...)
 * Subscribes to battery telemetry, status transitions, and safety alert events.
 */
import { useEffect, useRef, useState, useCallback } from 'react';
import { getApiBaseUrl } from '../constants/config';
import { getAccessToken } from './storage';
import { TelemetryRecord, SafetyAlert } from '../types/api';

interface UseBatteryWebSocketReturn {
  isConnected: boolean;
  isConnecting: boolean;
  liveTelemetry: TelemetryRecord | null;
  liveAlerts: SafetyAlert[];
  liveStatus: string | null;
  lastEventTime: Date | null;
  reconnect: () => void;
}

export function useBatteryWebSocket(batteryUid?: string | null): UseBatteryWebSocketReturn {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [liveTelemetry, setLiveTelemetry] = useState<TelemetryRecord | null>(null);
  const [liveAlerts, setLiveAlerts] = useState<SafetyAlert[]>([]);
  const [liveStatus, setLiveStatus] = useState<string | null>(null);
  const [lastEventTime, setLastEventTime] = useState<Date | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pingIntervalRef = useRef<any>(null);
  const reconnectTimeoutRef = useRef<any>(null);

  const connect = useCallback(async () => {
    if (!batteryUid) return;

    try {
      setIsConnecting(true);
      const token = await getAccessToken();
      if (!token) {
        setIsConnecting(false);
        return;
      }

      const baseUrl = await getApiBaseUrl();
      // Replace http:// or https:// with ws:// or wss://
      const wsUrl = baseUrl.replace(/^http/, 'ws');
      const socket = new WebSocket(`${wsUrl}/api/v1/realtime/ws?token=${token}`);

      socket.onopen = () => {
        setIsConnected(true);
        setIsConnecting(false);

        // Subscribe to battery channel and safety alerts
        const channels = [`battery:${batteryUid}`, 'safety.alerts'];
        socket.send(
          JSON.stringify({
            action: 'subscribe',
            channels,
          })
        );

        // Periodic ping heartbeat keepalive (every 25 seconds)
        if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ action: 'ping' }));
          }
        }, 25000);
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'battery.telemetry.updated') {
            const data = msg.data;
            setLiveTelemetry({
              id: Date.now(),
              recorded_at: new Date().toISOString(),
              soc: data.soc ?? data.new_soc,
              soh: data.soh ?? data.new_soh,
              voltage: data.voltage,
              current: data.current,
              temperature: data.temperature,
              power_kw: data.power_kw ?? 0,
              is_charging: !!data.is_charging,
            });
            setLastEventTime(new Date());
          } else if (msg.type === 'battery.status.changed') {
            setLiveStatus(msg.data.status);
            setLastEventTime(new Date());
          } else if (msg.type === 'safety.alert.created') {
            const alertData: SafetyAlert = {
              id: msg.data.alert_id ?? Date.now(),
              battery_id: msg.data.battery_id,
              alert_type: msg.data.alert_type,
              severity: msg.data.severity,
              message: msg.data.message,
              triggered_value: msg.data.triggered_value,
              threshold_value: msg.data.threshold_value,
              is_resolved: false,
              created_at: msg.data.created_at || new Date().toISOString(),
            };
            setLiveAlerts((prev) => [alertData, ...prev]);
            setLastEventTime(new Date());
          }
        } catch {
          // Ignore invalid parse
        }
      };

      socket.onerror = () => {
        setIsConnected(false);
        setIsConnecting(false);
      };

      socket.onclose = () => {
        setIsConnected(false);
        setIsConnecting(false);
        if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);

        // Auto-reconnect after 5 seconds if batteryUid still mounted
        if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = setTimeout(() => {
          connect();
        }, 5000);
      };

      wsRef.current = socket;
    } catch {
      setIsConnected(false);
      setIsConnecting(false);
    }
  }, [batteryUid]);

  useEffect(() => {
    connect();

    return () => {
      if (pingIntervalRef.current) clearInterval(pingIntervalRef.current);
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, [connect]);

  const reconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
    }
    connect();
  }, [connect]);

  return {
    isConnected,
    isConnecting,
    liveTelemetry,
    liveAlerts,
    liveStatus,
    lastEventTime,
    reconnect,
  };
}
