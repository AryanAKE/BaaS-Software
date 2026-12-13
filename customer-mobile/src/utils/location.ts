/**
 * Shared GPS location detection and Haversine distance utilities
 * Ensures Home and Stations always compute identical distances and nearest hubs.
 */
import { useCallback, useEffect, useState } from 'react';
import { Station } from '../types/api';

export const DEFAULT_USER_LOCATION = {
  latitude: 26.6528,
  longitude: 92.7926,
};

export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return Math.round(R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))) * 10) / 10;
}

export function sortStationsByDistance(
  stations: Station[],
  userLocation: { latitude: number; longitude: number }
): Array<{ station: Station; distanceKm: number }> {
  return stations
    .map((station) => ({
      station,
      distanceKm: calculateDistanceKm(
        userLocation.latitude,
        userLocation.longitude,
        station.latitude,
        station.longitude
      ),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

export function useUserLocation() {
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number }>(
    DEFAULT_USER_LOCATION
  );
  const [locationMode, setLocationMode] = useState<'gps' | 'default'>('default');

  const detectUserLocation = useCallback(() => {
    const geo = (globalThis as any)?.navigator?.geolocation;
    if (!geo || typeof geo.getCurrentPosition !== 'function') {
      return;
    }
    geo.getCurrentPosition(
      (pos: any) => {
        const lat = pos?.coords?.latitude;
        const lon = pos?.coords?.longitude;
        if (typeof lat === 'number' && typeof lon === 'number') {
          setUserLocation({ latitude: lat, longitude: lon });
          setLocationMode('gps');
        }
      },
      () => {
        setLocationMode('default');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
    );
  }, []);

  useEffect(() => {
    detectUserLocation();
  }, [detectUserLocation]);

  return { userLocation, locationMode, detectUserLocation };
}
