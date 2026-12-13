/**
 * BaaS Customer Mobile — Dashboard Data Queries (TanStack Query)
 * Fetches real database-driven customer telemetry, subscriptions, stations, and activity.
 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  batteryApi,
  subscriptionApi,
  stationApi,
  reservationApi,
} from '../services/api';

export function useCurrentBattery() {
  return useQuery({
    queryKey: ['myCurrentBattery'],
    queryFn: () => batteryApi.getMyCurrentBattery(),
    staleTime: 15000,
    refetchInterval: 20000, // Periodically poll for live SOC updates from simulator
  });
}

export function useMySubscription() {
  return useQuery({
    queryKey: ['mySubscription'],
    queryFn: () => subscriptionApi.getMySubscription(),
    staleTime: 60000,
  });
}

export function useStations() {
  return useQuery({
    queryKey: ['stations'],
    queryFn: () => stationApi.listStations(),
    staleTime: 20000,
    refetchInterval: 15000,
  });
}

export function useRecentReservations() {
  return useQuery({
    queryKey: ['myReservations'],
    queryFn: () => reservationApi.listMyReservations(),
    staleTime: 10000,
    refetchInterval: 8000, // Auto-sync bookings created by operator or user
  });
}

export function useSwapHistory() {
  return useQuery({
    queryKey: ['mySwapHistory'],
    queryFn: () => reservationApi.listMySwapHistory(),
    staleTime: 15000,
    refetchInterval: 12000,
  });
}

export function useDashboardData() {
  const queryClient = useQueryClient();
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const batteryQuery = useCurrentBattery();
  const subQuery = useMySubscription();
  const stationsQuery = useStations();
  const reservationsQuery = useRecentReservations();
  const swapsQuery = useSwapHistory();

  const isInitialLoading =
    batteryQuery.isLoading &&
    subQuery.isLoading &&
    stationsQuery.isLoading;

  const refetchAll = async () => {
    setIsManualRefreshing(true);
    try {
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['myCurrentBattery'] }),
        queryClient.invalidateQueries({ queryKey: ['mySubscription'] }),
        queryClient.invalidateQueries({ queryKey: ['stations'] }),
        queryClient.invalidateQueries({ queryKey: ['myReservations'] }),
        queryClient.invalidateQueries({ queryKey: ['mySwapHistory'] }),
      ]);
    } finally {
      setIsManualRefreshing(false);
    }
  };

  return {
    battery: batteryQuery.data,
    batteryLoading: batteryQuery.isLoading,
    batteryError: batteryQuery.error,

    subscription: subQuery.data,
    subscriptionLoading: subQuery.isLoading,
    subscriptionError: subQuery.error,

    stations: stationsQuery.data ?? [],
    stationsLoading: stationsQuery.isLoading,
    stationsError: stationsQuery.error,

    reservations: reservationsQuery.data ?? [],
    reservationsLoading: reservationsQuery.isLoading,

    swaps: swapsQuery.data ?? [],
    swapsLoading: swapsQuery.isLoading,

    isInitialLoading,
    isRefreshing: isManualRefreshing,
    refetchAll,
  };
}
