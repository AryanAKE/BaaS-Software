/**
 * BaaS Customer Mobile — Stations Discovery Tab
 * Visual style inspired by high-end modern EV automotive reference:
 * - Real geo-coordinate map engine plotting actual station latitudes & longitudes.
 * - Custom EV-green station markers with live available battery count.
 * - Dynamic route line trace from user position to selected station.
 * - Floating bottom station summary sheet with distance, slots, and dual action capsules.
 * - Native Apple Maps / Google Maps directions integration (openDirections).
 * - Clean capsule search and city filter pills.
 * - Full reservation modal with arrival time selection and vehicle selector.
 * AMOLED Pure Black (#000000) & Clean White (#FFFFFF).
 */
import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  TextInput,
  Modal,
  ActivityIndicator,
  Linking,
  Platform,
  Alert,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useTheme } from '../../src/context/ThemeContext';
import { stationApi, reservationApi, customerApi } from '../../src/services/api';
import { StatusBadge } from '../../src/components/StatusBadge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { Station, Vehicle } from '../../src/types/api';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Haversine formula to compute distance in km between two geo-coordinates
function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export default function StationsScreen() {
  const { colors, isDark } = useTheme();
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<'LIST' | 'MAP'>('MAP');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>('All');
  const [activeStationId, setActiveStationId] = useState<number | null>(null);

  // Reservation modal state
  const [reserveStation, setReserveStation] = useState<Station | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [selectedTimeOffsetMinutes, setSelectedTimeOffsetMinutes] = useState<number>(15);
  const [reservationNotes, setReservationNotes] = useState<string>('');
  const [isSubmittingReservation, setIsSubmittingReservation] = useState<boolean>(false);

  // 1. Fetch stations list
  const {
    data: stations = [],
    isLoading,
    isRefetching,
    refetch,
  } = useQuery({
    queryKey: ['stationsList'],
    queryFn: () => stationApi.listStations(),
    staleTime: 20000,
  });

  // 2. Fetch customer vehicles
  const { data: vehicles = [] } = useQuery({
    queryKey: ['myVehicles'],
    queryFn: () => customerApi.listVehicles(),
    staleTime: 30000,
  });

  // 3. Fetch station slot availability when a station is active
  const {
    data: stationDetail,
  } = useQuery({
    queryKey: ['stationAvailability', activeStationId],
    queryFn: () => (activeStationId ? stationApi.getStationAvailability(activeStationId) : null),
    enabled: !!activeStationId,
  });

  // Extract unique cities
  const cities = useMemo(() => {
    const set = new Set<string>();
    stations.forEach((s) => s.city && set.add(s.city));
    return ['All', ...Array.from(set)];
  }, [stations]);

  // Filter stations based on search query and selected city
  const filteredStations = useMemo(() => {
    return stations.filter((s) => {
      const matchCity = selectedCity === 'All' || s.city.toLowerCase() === selectedCity.toLowerCase();
      const matchSearch =
        !searchQuery.trim() ||
        s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.address.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.city.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCity && matchSearch;
    });
  }, [stations, selectedCity, searchQuery]);

  // Auto-select first station if none selected
  useEffect(() => {
    if (filteredStations.length > 0 && !activeStationId) {
      setActiveStationId(filteredStations[0].id);
    }
  }, [filteredStations, activeStationId]);

  const activeStation = useMemo(() => {
    return stations.find((s) => s.id === activeStationId) || filteredStations[0] || null;
  }, [stations, filteredStations, activeStationId]);

  // Simulated active user location near the primary cluster
  const userLocation = useMemo(() => {
    if (activeStation) {
      return {
        latitude: activeStation.latitude - 0.012,
        longitude: activeStation.longitude - 0.015,
      };
    }
    return { latitude: 12.9716, longitude: 77.5946 };
  }, [activeStation]);

  // Map coordinates projection for real geo-coordinates
  const mapProjection = useMemo(() => {
    if (filteredStations.length === 0) {
      return { minLat: 12.9, maxLat: 13.05, minLon: 77.5, maxLon: 77.7 };
    }
    const lats = filteredStations.map((s) => s.latitude).concat(userLocation.latitude);
    const lons = filteredStations.map((s) => s.longitude).concat(userLocation.longitude);
    const minLat = Math.min(...lats) - 0.005;
    const maxLat = Math.max(...lats) + 0.005;
    const minLon = Math.min(...lons) - 0.005;
    const maxLon = Math.max(...lons) + 0.005;
    return { minLat, maxLat, minLon, maxLon };
  }, [filteredStations, userLocation]);

  const getMarkerCoords = (lat: number, lon: number, containerWidth: number, containerHeight: number) => {
    const latSpan = mapProjection.maxLat - mapProjection.minLat || 0.01;
    const lonSpan = mapProjection.maxLon - mapProjection.minLon || 0.01;
    const x = ((lon - mapProjection.minLon) / lonSpan) * (containerWidth - 60) + 30;
    const y = ((mapProjection.maxLat - lat) / latSpan) * (containerHeight - 80) + 40;
    return { x: Math.max(20, Math.min(containerWidth - 40, x)), y: Math.max(20, Math.min(containerHeight - 40, y)) };
  };

  // Open native navigation app
  const openDirections = (station: Station) => {
    const lat = station.latitude;
    const lon = station.longitude;
    const label = encodeURIComponent(station.name);
    const url =
      Platform.select({
        ios: `maps:0,0?q=${label}@${lat},${lon}`,
        android: `geo:0,0?q=${lat},${lon}(${label})`,
      }) || `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;

    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lon}`);
    });
  };

  // Open reservation modal
  const handleOpenReserve = (station: Station) => {
    setReserveStation(station);
    if (vehicles.length > 0 && !selectedVehicleId) {
      setSelectedVehicleId(vehicles[0].id);
    }
  };

  // Submit reservation API request
  const handleConfirmReservation = async () => {
    if (!reserveStation) return;
    if (!selectedVehicleId) {
      Alert.alert('Vehicle Required', 'Please register or select a vehicle to hold a swap slot.');
      return;
    }

    try {
      setIsSubmittingReservation(true);
      await reservationApi.createReservation({
        station_id: reserveStation.id,
        vehicle_id: selectedVehicleId,
        scheduled_time: new Date(Date.now() + selectedTimeOffsetMinutes * 60000).toISOString(),
        notes: reservationNotes.trim() || undefined,
      });

      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['stationAvailability', reserveStation.id] });

      Alert.alert(
        'Slot Reserved!',
        `Your battery slot at ${reserveStation.name} has been held for ${selectedTimeOffsetMinutes} minutes.`,
        [{ text: 'Great', onPress: () => setReserveStation(null) }]
      );
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Unable to hold reservation. Please check slot availability.';
      Alert.alert('Reservation Failed', msg);
    } finally {
      setIsSubmittingReservation(false);
    }
  };

  const userPoint = getMarkerCoords(userLocation.latitude, userLocation.longitude, SCREEN_WIDTH - 32, 340);
  const activeStationPoint = activeStation
    ? getMarkerCoords(activeStation.latitude, activeStation.longitude, SCREEN_WIDTH - 32, 340)
    : null;

  const distanceToActiveKm = activeStation
    ? calculateDistanceKm(userLocation.latitude, userLocation.longitude, activeStation.latitude, activeStation.longitude)
    : 1.8;
  const driveTimeMinutes = Math.max(3, Math.round(distanceToActiveKm * 2.1));

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      {/* ── 1. Top Bar: Search Input & Mode Pill Switcher ─────────────── */}
      <View style={styles.topControlContainer}>
        {/* Search Bar + Circular Filter */}
        <View style={styles.searchRow}>
          <View
            style={[
              styles.searchBar,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Ionicons name="search" size={16} color={colors.textSecondary} style={{ marginRight: 6 }} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder="Search station by name, city..."
              placeholderTextColor={colors.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} activeOpacity={0.7}>
                <Ionicons name="close-circle" size={16} color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={[
              styles.filterCircleBtn,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={() => setSelectedCity((prev) => (prev === 'All' && cities[1] ? cities[1] : 'All'))}
            activeOpacity={0.7}
          >
            <Ionicons name="options-outline" size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* Floating View Mode Switcher (List / Map) */}
        <View
          style={[
            styles.viewModeSwitcher,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.modePill,
              viewMode === 'MAP' && [styles.modePillActive, { backgroundColor: colors.primary }],
            ]}
            onPress={() => setViewMode('MAP')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="map"
              size={13}
              color={viewMode === 'MAP' ? colors.primaryForeground : colors.textSecondary}
            />
            <Text
              style={[
                styles.modePillText,
                { color: viewMode === 'MAP' ? colors.primaryForeground : colors.textSecondary },
              ]}
            >
              Interactive Map
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.modePill,
              viewMode === 'LIST' && [styles.modePillActive, { backgroundColor: colors.primary }],
            ]}
            onPress={() => setViewMode('LIST')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="list"
              size={13}
              color={viewMode === 'LIST' ? colors.primaryForeground : colors.textSecondary}
            />
            <Text
              style={[
                styles.modePillText,
                { color: viewMode === 'LIST' ? colors.primaryForeground : colors.textSecondary },
              ]}
            >
              List View
            </Text>
          </TouchableOpacity>
        </View>

        {/* City Filter Capsules */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cityPillsList}
        >
          {cities.map((city) => {
            const isSelected = selectedCity === city;
            return (
              <TouchableOpacity
                key={city}
                onPress={() => setSelectedCity(city)}
                style={[
                  styles.cityCapsule,
                  {
                    backgroundColor: isSelected ? colors.primary : colors.card,
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                ]}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.cityCapsuleText,
                    {
                      color: isSelected ? colors.primaryForeground : colors.textSecondary,
                      fontWeight: isSelected ? '800' : '600',
                    },
                  ]}
                >
                  {city}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* ── 2. MAP VIEW MODE (Real Coordinates Map Surface) ──────────── */}
      {viewMode === 'MAP' ? (
        <View style={styles.mapContainer}>
          {/* Real Coordinates Map Canvas Surface */}
          <View
            style={[
              styles.mapCanvas,
              { backgroundColor: isDark ? '#0C0E12' : '#F1F3F6', borderColor: colors.border },
            ]}
          >
            {/* Ambient Vector Road Grid Lines */}
            <View style={styles.roadNetwork}>
              <View style={[styles.mainRoadH, { borderColor: isDark ? '#1C2028' : '#E2E6EB' }]} />
              <View style={[styles.mainRoadV, { borderColor: isDark ? '#1C2028' : '#E2E6EB' }]} />
              <View style={[styles.diagonalRoad, { borderColor: isDark ? '#181C24' : '#EAECEF' }]} />
            </View>

            {/* Dynamic Polyline Route connecting User to Active Station */}
            {activeStationPoint && (
              <View
                style={[
                  styles.routeTraceLine,
                  {
                    left: Math.min(userPoint.x, activeStationPoint.x),
                    top: Math.min(userPoint.y, activeStationPoint.y),
                    width: Math.abs(userPoint.x - activeStationPoint.x) || 2,
                    height: Math.abs(userPoint.y - activeStationPoint.y) || 2,
                    borderColor: colors.primary,
                  },
                ]}
              />
            )}

            {/* User GPS Vehicle Beacon */}
            <View
              style={[
                styles.userBeaconOuter,
                {
                  left: userPoint.x - 14,
                  top: userPoint.y - 14,
                  backgroundColor: colors.primarySubtle,
                },
              ]}
            >
              <View style={[styles.userBeaconInner, { backgroundColor: colors.primary }]}>
                <Ionicons name="navigate" size={10} color={colors.primaryForeground} />
              </View>
            </View>

            {/* Real Station Pins at their Actual Geo-Coordinates */}
            {filteredStations.map((station) => {
              const pt = getMarkerCoords(station.latitude, station.longitude, SCREEN_WIDTH - 32, 340);
              const isActive = station.id === activeStationId;

              return (
                <TouchableOpacity
                  key={station.id}
                  style={[
                    styles.stationMarker,
                    {
                      left: pt.x - 22,
                      top: pt.y - 22,
                      backgroundColor: isActive
                        ? colors.primary
                        : isDark
                        ? '#181818'
                        : '#FFFFFF',
                      borderColor: isActive ? colors.primary : colors.border,
                      shadowColor: isActive ? colors.primary : '#000000',
                    },
                  ]}
                  onPress={() => setActiveStationId(station.id)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="flash"
                    size={11}
                    color={isActive ? colors.primaryForeground : colors.primary}
                  />
                  <Text
                    style={[
                      styles.stationMarkerNum,
                      { color: isActive ? colors.primaryForeground : colors.text },
                    ]}
                  >
                    {station.available_batteries}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Floating Station Information Sheet (Bottom Panel) */}
          {activeStation && (
            <View
              style={[
                styles.floatingStationCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              {/* Header: Title, Address, Distance Pill */}
              <View style={styles.floatingHeader}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={[styles.floatingStationName, { color: colors.text }]}>
                    {activeStation.name}
                  </Text>
                  <Text style={[styles.floatingStationAddress, { color: colors.textSecondary }]}>
                    {activeStation.address}, {activeStation.city}
                  </Text>
                </View>

                <View
                  style={[
                    styles.floatingDistancePill,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Ionicons name="location" size={12} color={colors.primary} />
                  <Text style={[styles.floatingDistanceText, { color: colors.text }]}>
                    {distanceToActiveKm} km • {driveTimeMinutes} min
                  </Text>
                </View>
              </View>

              {/* 3-Metric Inventory Rack Row */}
              <View
                style={[
                  styles.floatingMetricsRow,
                  { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={styles.floatingMetricCol}>
                  <Text style={[styles.floatingMetricNum, { color: colors.primary }]}>
                    {activeStation.available_batteries}
                  </Text>
                  <Text style={[styles.floatingMetricLabel, { color: colors.textSecondary }]}>
                    Ready to Swap
                  </Text>
                </View>

                <View style={[styles.metricDividerV, { backgroundColor: colors.borderSubtle }]} />

                <View style={styles.floatingMetricCol}>
                  <Text style={[styles.floatingMetricNum, { color: colors.text }]}>
                    {activeStation.charging_batteries}
                  </Text>
                  <Text style={[styles.floatingMetricLabel, { color: colors.textSecondary }]}>
                    In Charging
                  </Text>
                </View>

                <View style={[styles.metricDividerV, { backgroundColor: colors.borderSubtle }]} />

                <View style={styles.floatingMetricCol}>
                  <Text style={[styles.floatingMetricNum, { color: colors.text }]}>
                    {activeStation.total_slots}
                  </Text>
                  <Text style={[styles.floatingMetricLabel, { color: colors.textSecondary }]}>
                    Total Slots
                  </Text>
                </View>
              </View>

              {/* Dual Action Buttons (Reference 2 style) */}
              <View style={styles.floatingActionsRow}>
                <TouchableOpacity
                  style={[
                    styles.floatingDirectionsBtn,
                    {
                      backgroundColor: isDark ? '#1C1C1C' : '#111827',
                      borderColor: isDark ? '#333333' : '#111827',
                    },
                  ]}
                  onPress={() => openDirections(activeStation)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="navigate" size={14} color="#FFFFFF" />
                  <Text style={styles.floatingDirectionsText}>Get Directions</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.floatingBookBtn, { backgroundColor: colors.primary }]}
                  onPress={() => handleOpenReserve(activeStation)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.floatingBookText, { color: colors.primaryForeground }]}>
                    Book Slot
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      ) : (
        /* ── 3. LIST VIEW MODE (Clean Floating Cards) ─────────────────── */
        <ScrollView
          contentContainerStyle={styles.listScroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => { refetch(); }}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          {isLoading ? (
            <View>
              <SkeletonLoader height={140} borderRadiusValue={20} style={{ marginBottom: 12 }} />
              <SkeletonLoader height={140} borderRadiusValue={20} style={{ marginBottom: 12 }} />
            </View>
          ) : filteredStations.length > 0 ? (
            filteredStations.map((station) => (
              <View
                key={station.id}
                style={[styles.listCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={styles.listCardHeader}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={[styles.listStationName, { color: colors.text }]}>
                      {station.name}
                    </Text>
                    <Text style={[styles.listStationAddress, { color: colors.textSecondary }]}>
                      <Ionicons name="location-sharp" size={12} color={colors.primary} />{' '}
                      {station.address}, {station.city}
                    </Text>
                  </View>
                  <StatusBadge status={station.status} size="sm" />
                </View>

                {/* 3-Metric Rack Breakdown */}
                <View
                  style={[
                    styles.listRackRow,
                    { backgroundColor: colors.surface, borderColor: colors.borderSubtle },
                  ]}
                >
                  <View style={styles.listRackCol}>
                    <Text style={[styles.listRackNum, { color: colors.primary }]}>
                      {station.available_batteries}
                    </Text>
                    <Text style={[styles.listRackLabel, { color: colors.textSecondary }]}>
                      Available
                    </Text>
                  </View>

                  <View style={[styles.metricDividerV, { backgroundColor: colors.borderSubtle }]} />

                  <View style={styles.listRackCol}>
                    <Text style={[styles.listRackNum, { color: colors.text }]}>
                      {station.charging_batteries}
                    </Text>
                    <Text style={[styles.listRackLabel, { color: colors.textSecondary }]}>
                      Charging
                    </Text>
                  </View>

                  <View style={[styles.metricDividerV, { backgroundColor: colors.borderSubtle }]} />

                  <View style={styles.listRackCol}>
                    <Text style={[styles.listRackNum, { color: colors.textSecondary }]}>
                      {station.total_slots}
                    </Text>
                    <Text style={[styles.listRackLabel, { color: colors.textSecondary }]}>
                      Total Slots
                    </Text>
                  </View>
                </View>

                {/* Action Buttons */}
                <View style={styles.listActionsRow}>
                  <TouchableOpacity
                    style={[
                      styles.listDirectionsBtn,
                      {
                        backgroundColor: isDark ? '#1C1C1C' : '#111827',
                        borderColor: isDark ? '#333333' : '#111827',
                      },
                    ]}
                    onPress={() => openDirections(station)}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="navigate-outline" size={14} color="#FFFFFF" />
                    <Text style={styles.listDirectionsText}>Directions</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.listBookBtn, { backgroundColor: colors.primary }]}
                    onPress={() => handleOpenReserve(station)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.listBookText, { color: colors.primaryForeground }]}>
                      Reserve Slot
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          ) : (
            <View
              style={[styles.emptyListContainer, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Ionicons name="search" size={28} color={colors.textMuted} />
              <Text style={[styles.emptyListTitle, { color: colors.text }]}>No Stations Match Filter</Text>
              <Text style={[styles.emptyListSub, { color: colors.textSecondary }]}>
                Try clearing your search query or selecting a different city.
              </Text>
            </View>
          )}
        </ScrollView>
      )}

      {/* ── 4. RESERVATION BOOKING MODAL ─────────────────────────────── */}
      <Modal
        visible={!!reserveStation}
        animationType="slide"
        transparent
        onRequestClose={() => setReserveStation(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={[styles.modalTitle, { color: colors.text }]}>Hold Battery Slot</Text>
                <Text style={[styles.modalStationSubtitle, { color: colors.textSecondary }]}>
                  {reserveStation?.name} • {reserveStation?.city}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setReserveStation(null)}
                style={[styles.modalCloseBtn, { backgroundColor: colors.surface }]}
              >
                <Ionicons name="close" size={18} color={colors.text} />
              </TouchableOpacity>
            </View>

            {/* Vehicle Selector */}
            <Text style={[styles.modalSectionLabel, { color: colors.textSecondary }]}>
              SELECT VEHICLE
            </Text>
            {vehicles.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.vehiclePillsScroll}
              >
                {vehicles.map((v) => {
                  const isSelected = selectedVehicleId === v.id;
                  return (
                    <TouchableOpacity
                      key={v.id}
                      style={[
                        styles.vehicleOptionPill,
                        {
                          backgroundColor: isSelected ? colors.primary : colors.surface,
                          borderColor: isSelected ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => setSelectedVehicleId(v.id)}
                      activeOpacity={0.8}
                    >
                      <Ionicons
                        name="car-sport"
                        size={14}
                        color={isSelected ? colors.primaryForeground : colors.text}
                      />
                      <Text
                        style={[
                          styles.vehicleOptionText,
                          {
                            color: isSelected ? colors.primaryForeground : colors.text,
                            fontWeight: isSelected ? '800' : '600',
                          },
                        ]}
                      >
                        {v.model} ({v.license_plate})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : (
              <Text style={[styles.noVehiclesWarning, { color: colors.warning }]}>
                No vehicles registered. Add a vehicle in Account to hold a slot.
              </Text>
            )}

            {/* Arrival Time Offset */}
            <Text style={[styles.modalSectionLabel, { color: colors.textSecondary }]}>
              ESTIMATED ARRIVAL TIME
            </Text>
            <View style={styles.timeOffsetsRow}>
              {[15, 30, 45, 60].map((mins) => {
                const isSelected = selectedTimeOffsetMinutes === mins;
                return (
                  <TouchableOpacity
                    key={mins}
                    style={[
                      styles.timePill,
                      {
                        backgroundColor: isSelected ? colors.primary : colors.surface,
                        borderColor: isSelected ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setSelectedTimeOffsetMinutes(mins)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.timePillText,
                        {
                          color: isSelected ? colors.primaryForeground : colors.text,
                          fontWeight: isSelected ? '800' : '600',
                        },
                      ]}
                    >
                      {mins} min
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Notes Input */}
            <Text style={[styles.modalSectionLabel, { color: colors.textSecondary }]}>
              ADDITIONAL NOTES (OPTIONAL)
            </Text>
            <TextInput
              style={[
                styles.modalNotesInput,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              placeholder="e.g. Arriving from Airport Road"
              placeholderTextColor={colors.textMuted}
              value={reservationNotes}
              onChangeText={setReservationNotes}
            />

            {/* Confirmation Action Button */}
            <TouchableOpacity
              style={[
                styles.modalConfirmBtn,
                { backgroundColor: colors.primary, opacity: isSubmittingReservation ? 0.7 : 1 },
              ]}
              onPress={handleConfirmReservation}
              disabled={isSubmittingReservation}
              activeOpacity={0.8}
            >
              {isSubmittingReservation ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Text style={[styles.modalConfirmText, { color: colors.primaryForeground }]}>
                  Confirm Reservation
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topControlContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 9999,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
  },
  filterCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewModeSwitcher: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 9999,
    borderWidth: 1,
    marginBottom: 8,
  },
  modePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    borderRadius: 9999,
  },
  modePillActive: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  modePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cityPillsList: {
    gap: 6,
    paddingVertical: 2,
  },
  cityCapsule: {
    paddingVertical: 5,
    paddingHorizontal: 14,
    borderRadius: 9999,
    borderWidth: 1,
  },
  cityCapsuleText: {
    fontSize: 12,
  },
  mapContainer: {
    flex: 1,
    paddingHorizontal: 16,
    paddingBottom: 16,
    position: 'relative',
  },
  mapCanvas: {
    flex: 1,
    borderRadius: 24,
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  roadNetwork: {
    position: 'absolute',
    width: '100%',
    height: '100%',
  },
  mainRoadH: {
    position: 'absolute',
    top: '48%',
    left: 0,
    right: 0,
    borderWidth: 1.5,
  },
  mainRoadV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '42%',
    borderWidth: 1.5,
  },
  diagonalRoad: {
    position: 'absolute',
    top: '20%',
    left: '10%',
    width: '80%',
    height: 140,
    borderWidth: 1,
    transform: [{ rotate: '25deg' }],
  },
  routeTraceLine: {
    position: 'absolute',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 8,
  },
  userBeaconOuter: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  userBeaconInner: {
    width: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stationMarker: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: 9999,
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
    elevation: 4,
  },
  stationMarkerNum: {
    fontSize: 11,
    fontWeight: '800',
  },
  floatingStationCard: {
    position: 'absolute',
    bottom: 24,
    left: 28,
    right: 28,
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 8,
  },
  floatingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  floatingStationName: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  floatingStationAddress: {
    fontSize: 12,
  },
  floatingDistancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 9999,
    borderWidth: 1,
  },
  floatingDistanceText: {
    fontSize: 11,
    fontWeight: '700',
  },
  floatingMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  floatingMetricCol: {
    alignItems: 'center',
  },
  floatingMetricNum: {
    fontSize: 16,
    fontWeight: '800',
  },
  floatingMetricLabel: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },
  metricDividerV: {
    width: 1,
    height: 24,
  },
  floatingActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  floatingDirectionsBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 9999,
    borderWidth: 1,
  },
  floatingDirectionsText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  floatingBookBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 9999,
  },
  floatingBookText: {
    fontSize: 13,
    fontWeight: '800',
  },
  listScroll: {
    paddingHorizontal: 16,
    paddingBottom: 32,
    paddingTop: 8,
  },
  listCard: {
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    marginBottom: 12,
  },
  listCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  listStationName: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 2,
  },
  listStationAddress: {
    fontSize: 12,
  },
  listRackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  listRackCol: {
    alignItems: 'center',
  },
  listRackNum: {
    fontSize: 16,
    fontWeight: '800',
  },
  listRackLabel: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },
  listActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  listDirectionsBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 9999,
    borderWidth: 1,
  },
  listDirectionsText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  listBookBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 9999,
  },
  listBookText: {
    fontSize: 13,
    fontWeight: '800',
  },
  emptyListContainer: {
    padding: 32,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyListTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  emptyListSub: {
    fontSize: 13,
    textAlign: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    padding: 20,
    paddingBottom: 36,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  modalStationSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalSectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
    marginTop: 6,
  },
  vehiclePillsScroll: {
    gap: 8,
    marginBottom: 12,
  },
  vehicleOptionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 9999,
    borderWidth: 1,
  },
  vehicleOptionText: {
    fontSize: 12,
  },
  noVehiclesWarning: {
    fontSize: 12,
    marginBottom: 12,
  },
  timeOffsetsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  timePill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 9999,
    borderWidth: 1,
  },
  timePillText: {
    fontSize: 13,
  },
  modalNotesInput: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 13,
    marginBottom: 18,
  },
  modalConfirmBtn: {
    height: 48,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: {
    fontSize: 15,
    fontWeight: '800',
  },
});
