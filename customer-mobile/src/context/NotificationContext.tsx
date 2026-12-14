/**
 * BaaS Customer Mobile — Real-Time User Notification Provider
 * Subscribes to `user:{id}` over /api/v1/realtime/ws when authenticated,
 * refreshes relevant React Query caches on operator events, and displays
 * a clean, auto-dismissing top toast banner.
 */
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from './AuthContext';
import { getApiBaseUrl } from '../constants/config';
import { getAccessToken } from '../services/storage';

interface ToastBanner {
  id: number;
  title: string;
  body: string;
  tone: 'info' | 'success' | 'warning';
}

interface NotificationContextType {
  latestToast: ToastBanner | null;
  dismissToast: () => void;
}

const NotificationContext = createContext<NotificationContextType>({
  latestToast: null,
  dismissToast: () => {},
});

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user, isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const [latestToast, setLatestToast] = useState<ToastBanner | null>(null);
  const slideY = useRef(new Animated.Value(-120)).current;
  const hideTimerRef = useRef<any>(null);

  const dismissToast = () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    Animated.timing(slideY, {
      toValue: -120,
      duration: 180,
      useNativeDriver: true,
    }).start(() => setLatestToast(null));
  };

  const showToast = (title: string, body: string, tone: ToastBanner['tone']) => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    setLatestToast({ id: Date.now(), title, body, tone });
    slideY.setValue(-120);
    Animated.spring(slideY, {
      toValue: 0,
      damping: 20,
      stiffness: 220,
      useNativeDriver: true,
    }).start();
    hideTimerRef.current = setTimeout(dismissToast, 5000);
  };

  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;

    let socket: WebSocket | null = null;
    let pingTimer: any = null;
    let reconnectTimer: any = null;
    let disposed = false;

    const connect = async () => {
      try {
        const token = await getAccessToken();
        if (!token || disposed) return;
        const baseUrl = await getApiBaseUrl();
        const wsUrl = baseUrl.replace(/^http/, 'ws');
        socket = new WebSocket(`${wsUrl}/api/v1/realtime/ws?token=${token}`);

        socket.onopen = () => {
          if (!socket || disposed) return;
          socket.send(
            JSON.stringify({
              action: 'subscribe',
              channels: [`user:${user.id}`],
            })
          );
          if (pingTimer) clearInterval(pingTimer);
          pingTimer = setInterval(() => {
            if (socket?.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ action: 'ping' }));
            }
          }, 25000);
        };

        socket.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            const data = msg?.data || {};
            if (msg?.type === 'reservation.cancelled') {
              queryClient.invalidateQueries({ queryKey: ['myReservations'] });
              queryClient.invalidateQueries({ queryKey: ['myReservationsActivity'] });
              showToast(
                'Booking Cancelled',
                data.reason || 'Your station slot reservation was cancelled.',
                'warning'
              );
            } else if (msg?.type === 'swap.completed') {
              queryClient.invalidateQueries({ queryKey: ['myCurrentBattery'] });
              queryClient.invalidateQueries({ queryKey: ['myCurrentBatteryDetailed'] });
              queryClient.invalidateQueries({ queryKey: ['myReservations'] });
              queryClient.invalidateQueries({ queryKey: ['mySwapHistory'] });
              queryClient.invalidateQueries({ queryKey: ['mySwapHistoryActivity'] });
              showToast(
                'Battery Swap Completed',
                'Your new battery pack is active and synced.',
                'success'
              );
            } else if (msg?.type === 'delivery.status.changed') {
              queryClient.invalidateQueries({ queryKey: ['myServiceRequests'] });
              queryClient.invalidateQueries({ queryKey: ['myServiceRequestsActivity'] });
              if (data.status === 'DELIVERED') {
                queryClient.invalidateQueries({ queryKey: ['myCurrentBattery'] });
                queryClient.invalidateQueries({ queryKey: ['myCurrentBatteryDetailed'] });
                queryClient.invalidateQueries({ queryKey: ['batteryTelemetry'] });
                queryClient.invalidateQueries({ queryKey: ['mySwapHistory'] });
                queryClient.invalidateQueries({ queryKey: ['mySwapHistoryActivity'] });
                queryClient.invalidateQueries({ queryKey: ['stations'] });
                queryClient.invalidateQueries({ queryKey: ['stationsList'] });
              }
              showToast(
                'Delivery Update',
                data.status === 'DELIVERED'
                  ? 'New battery delivered and synced to your vehicle.'
                  : `Rescue dispatch status: ${data.status || 'Updated'}`,
                data.status === 'DELIVERED' ? 'success' : 'info'
              );
            }
          } catch {
            // Ignore malformed WS frames
          }
        };

        socket.onclose = () => {
          if (pingTimer) clearInterval(pingTimer);
          if (!disposed) {
            reconnectTimer = setTimeout(connect, 8000);
          }
        };
      } catch {
        // Ignore transient WS errors
      }
    };

    connect();

    return () => {
      disposed = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) socket.close();
    };
  }, [isAuthenticated, user?.id, queryClient]);

  return (
    <NotificationContext.Provider value={{ latestToast, dismissToast }}>
      {children}
      {latestToast && (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.toastWrap,
            {
              top: Math.max(insets.top, 12) + 6,
              transform: [{ translateY: slideY }],
            },
          ]}
        >
          <View
            style={[
              styles.toastCard,
              latestToast.tone === 'warning' && styles.toastWarning,
              latestToast.tone === 'success' && styles.toastSuccess,
            ]}
          >
            <Ionicons
              name={
                latestToast.tone === 'warning'
                  ? 'alert-circle'
                  : latestToast.tone === 'success'
                  ? 'checkmark-circle'
                  : 'flash'
              }
              size={20}
              color={
                latestToast.tone === 'warning'
                  ? '#D97706'
                  : latestToast.tone === 'success'
                  ? '#16A34A'
                  : '#2563EB'
              }
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.toastTitle}>{latestToast.title}</Text>
              <Text style={styles.toastBody} numberOfLines={2}>
                {latestToast.body}
              </Text>
            </View>
            <TouchableOpacity onPress={dismissToast} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={18} color="#64748B" />
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => useContext(NotificationContext);

const styles = StyleSheet.create({
  toastWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 200,
    elevation: 40,
  },
  toastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 10,
  },
  toastWarning: {
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
  },
  toastSuccess: {
    borderColor: '#BBF7D0',
    backgroundColor: '#F0FDF4',
  },
  toastTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  toastBody: {
    fontSize: 12,
    color: '#475569',
    marginTop: 1,
  },
});
