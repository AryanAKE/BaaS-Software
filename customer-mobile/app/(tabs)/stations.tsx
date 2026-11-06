/**
 * BaaS Customer Mobile — Stations Tab
 * Station discovery, map & list views, live slot availability, directions, and slot reservation.
 * Modern Organic EV design (AMOLED Pure Black & Clean Light Mode).
 */
import React, { useState, useMemo } from 'react';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useTheme } from '../../src/context/ThemeContext';
import { stationApi, reservationApi, customerApi } from '../../src/services/api';
import { StatusBadge } from '../../src/components/StatusBadge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { Button } from '../../src/components/Button';
import { Station, Vehicle } from '../../src/types/api';
import { spacing, borderRadius } from '../../src/constants/theme';

export default function StationsScreen() {
  const { colors } = useTheme();
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<'LIST' | 'MAP'>('LIST');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>('All');
  const [activeStationId, setActiveStationId] = useState<number | null>(null);

  // Reservation modal state
  const [reserveStation, setReserveStation] = useState<Station | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [selectedTimeOffsetMinutes, setSelectedTimeOffsetMinutes] = useState<number>(15);
  const [reservationNotes, setReservationNotes] = useState<string>('');
  const [isSubmittingReservation, setIsSubmittingReservation] = useState<boolean>(false);

  // 1. Fetch all stations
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

  // 2. Fetch customer vehicles for reservation
  const { data: vehicles = [] } = useQuery({
    queryKey: ['myVehicles'],
    queryFn: () => customerApi.listVehicles(),
    staleTime: 30000,
  });

  // 3. Fetch station slot details when a station is tapped
  const {
    data: stationDetail,
    isLoading: detailLoading,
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

  // Filter stations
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

  // Open native maps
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
      const primary = vehicles.find((v) => v.is_primary) || vehicles[0];
      setSelectedVehicleId(primary.id);
    }
  };

  // Submit reservation
  const handleConfirmReservation = async () => {
    if (!reserveStation) return;
    if (!selectedVehicleId) {
      Alert.alert('Vehicle Required', 'Please register or select a vehicle before reserving a swap slot.');
      return;
    }

    try {
      setIsSubmittingReservation(true);
      const scheduledTime = new Date(Date.now() + selectedTimeOffsetMinutes * 60 * 1000).toISOString();
      await reservationApi.createReservation({
        station_id: reserveStation.id,
        vehicle_id: selectedVehicleId,
        scheduled_time: scheduledTime,
        notes: reservationNotes.trim() || undefined,
      });

      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['stationsList'] }),
        queryClient.invalidateQueries({ queryKey: ['myReservations'] }),
        queryClient.invalidateQueries({ queryKey: ['myReservationsActivity'] }),
        queryClient.invalidateQueries({ queryKey: ['stationAvailability'] }),
      ]);

      setReserveStation(null);
      setReservationNotes('');
      Alert.alert(
        'Slot Reserved!',
        `Your battery slot at ${reserveStation.name} has been held for ${selectedTimeOffsetMinutes} minutes. Safe ride!`
      );
    } catch (err: any) {
      const msg = err.response?.data?.detail || err.message || 'Could not complete reservation.';
      Alert.alert('Reservation Failed', msg);
    } finally {
      setIsSubmittingReservation(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Top Header with Segmented View Toggle */}
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: colors.text }]}>Swap Stations</Text>
            <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
              Verified battery hubs with real-time slot inventory
            </Text>
          </View>

          {/* Map / List View Toggle */}
          <View style={[styles.viewTogglePill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <TouchableOpacity
              style={[
                styles.toggleSegment,
                viewMode === 'LIST' && [styles.toggleSegmentActive, { backgroundColor: colors.card }],
              ]}
              onPress={() => setViewMode('LIST')}
              activeOpacity={0.7}
            >
              <Ionicons
                name="list"
                size={14}
                color={viewMode === 'LIST' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.toggleSegmentText,
                  { color: viewMode === 'LIST' ? colors.primary : colors.textSecondary },
                ]}
              >
                List
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.toggleSegment,
                viewMode === 'MAP' && [styles.toggleSegmentActive, { backgroundColor: colors.card }],
              ]}
              onPress={() => setViewMode('MAP')}
              activeOpacity={0.7}
            >
              <Ionicons
                name="map"
                size={14}
                color={viewMode === 'MAP' ? colors.primary : colors.textSecondary}
              />
              <Text
                style={[
                  styles.toggleSegmentText,
                  { color: viewMode === 'MAP' ? colors.primary : colors.textSecondary },
                ]}
              >
                Map
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Search Input */}
      <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
        <TextInput
          placeholder="Search by hub name, area or city..."
          placeholderTextColor={colors.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={[styles.searchInput, { color: colors.text }]}
          autoCapitalize="none"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')} activeOpacity={0.7}>
            <Ionicons name="close-circle" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* City Filter Pills */}
      <View style={styles.cityScrollContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cityPillsList}>
          {cities.map((city) => {
            const isSelected = selectedCity === city;
            return (
              <TouchableOpacity
                key={city}
                onPress={() => setSelectedCity(city)}
                style={[
                  styles.cityPill,
                  {
                    backgroundColor: isSelected ? colors.primary : colors.surface,
                    borderColor: isSelected ? colors.primary : colors.border,
                  },
                ]}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.cityPillText,
                    {
                      color: isSelected ? colors.primaryForeground : colors.textSecondary,
                      fontWeight: isSelected ? '700' : '500',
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

      {/* ── MAP VIEW MODE ────────────────────────────────────────────────────── */}
      {viewMode === 'MAP' ? (
        <ScrollView
          contentContainerStyle={styles.mapContainerScroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} tintColor={colors.primary} />
          }
        >
          {/* Stylized Modern Map Surface */}
          <View style={[styles.mapSurfaceCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.mapGridLines}>
              <View style={[styles.gridLineHorizontal, { borderColor: colors.borderSubtle }]} />
              <View style={[styles.gridLineHorizontal, { borderColor: colors.borderSubtle, top: '40%' }]} />
              <View style={[styles.gridLineHorizontal, { borderColor: colors.borderSubtle, top: '70%' }]} />
              <View style={[styles.gridLineVertical, { borderColor: colors.borderSubtle }]} />
              <View style={[styles.gridLineVertical, { borderColor: colors.borderSubtle, left: '45%' }]} />
              <View style={[styles.gridLineVertical, { borderColor: colors.borderSubtle, left: '75%' }]} />
            </View>

            {/* Radar Circle */}
            <View style={[styles.radarCircleOuter, { borderColor: colors.primarySubtle }]}>
              <View style={[styles.radarCircleInner, { borderColor: colors.primary }]}>
                <View style={[styles.userLocationPulse, { backgroundColor: colors.primary }]} />
              </View>
            </View>

            {/* Map Station Markers Preview */}
            <View style={styles.mapPinsOverlay}>
              {filteredStations.slice(0, 4).map((st, index) => (
                <TouchableOpacity
                  key={st.id}
                  style={[
                    styles.mapPinBubble,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.primary,
                      transform: [
                        { translateX: (index % 2 === 0 ? -1 : 1) * (40 + index * 20) },
                        { translateY: (index < 2 ? -1 : 1) * (30 + index * 15) },
                      ],
                    },
                  ]}
                  onPress={() => setActiveStationId(st.id)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="flash" size={11} color={colors.primary} />
                  <Text style={[styles.mapPinText, { color: colors.text }]}>{st.available_batteries}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={[styles.mapLegendBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Ionicons name="information-circle-outline" size={14} color={colors.primary} />
              <Text style={[styles.mapLegendText, { color: colors.textSecondary }]}>
                Interactive Leaflet/Mapbox maps integration prepared for Phase 2.
              </Text>
            </View>
          </View>

          {/* Quick Hub Selector in Map View */}
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>
            SELECT STATION ON ROUTE ({filteredStations.length})
          </Text>

          {filteredStations.map((station) => (
            <View
              key={station.id}
              style={[styles.mapStationRowCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.mapRowInfo}>
                <Text style={[styles.stationName, { color: colors.text }]}>{station.name}</Text>
                <Text style={[styles.stationAddress, { color: colors.textSecondary }]}>
                  {station.address}, {station.city}
                </Text>
                <Text style={[styles.mapAvailablePill, { color: colors.primary }]}>
                  ⚡ {station.available_batteries} Batteries Ready • {station.charging_batteries} Charging
                </Text>
              </View>

              <View style={styles.mapRowActions}>
                <TouchableOpacity
                  style={[styles.iconActionBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  onPress={() => openDirections(station)}
                  activeOpacity={0.7}
                >
                  <Ionicons name="navigate-outline" size={16} color={colors.primary} />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.iconActionBtnPrimary, { backgroundColor: colors.primary }]}
                  onPress={() => handleOpenReserve(station)}
                  activeOpacity={0.7}
                >
                  <Ionicons name="calendar" size={16} color={colors.primaryForeground} />
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </ScrollView>
      ) : (
        /* ── LIST VIEW MODE ───────────────────────────────────────────────────── */
        <ScrollView
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                refetch();
              }}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          {isLoading ? (
            <View>
              <SkeletonLoader height={110} borderRadiusValue={borderRadius.lg} style={{ marginBottom: 12 }} />
              <SkeletonLoader height={110} borderRadiusValue={borderRadius.lg} style={{ marginBottom: 12 }} />
              <SkeletonLoader height={110} borderRadiusValue={borderRadius.lg} />
            </View>
          ) : filteredStations.length > 0 ? (
            filteredStations.map((station) => (
              <View
                key={station.id}
                style={[styles.stationCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <TouchableOpacity
                  onPress={() => setActiveStationId(station.id)}
                  activeOpacity={0.8}
                >
                  <View style={styles.stationTop}>
                    <View style={styles.stationTitleArea}>
                      <Text style={[styles.stationName, { color: colors.text }]}>{station.name}</Text>
                      <Text style={[styles.stationAddress, { color: colors.textSecondary }]}>
                        <Ionicons name="location-sharp" size={12} color={colors.primary} /> {station.address}, {station.city}
                      </Text>
                    </View>
                    <StatusBadge status={station.status} size="sm" />
                  </View>

                  {/* Supported Batteries */}
                  {station.supported_battery_types && station.supported_battery_types.length > 0 && (
                    <View style={styles.typesRow}>
                      {station.supported_battery_types.map((type) => (
                        <View key={type} style={[styles.typeChip, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                          <Text style={[styles.typeChipText, { color: colors.textMuted }]}>{type}</Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Metrics Row */}
                  <View style={[styles.stationMetricsRow, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                    <View style={styles.stationMetric}>
                      <Text style={[styles.metricNumber, { color: colors.primary }]}>
                        {station.available_batteries}
                      </Text>
                      <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Ready to Swap</Text>
                    </View>

                    <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />

                    <View style={styles.stationMetric}>
                      <Text style={[styles.metricNumber, { color: colors.text }]}>
                        {station.charging_batteries}
                      </Text>
                      <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Charging</Text>
                    </View>

                    <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />

                    <View style={styles.stationMetric}>
                      <Text style={[styles.metricNumber, { color: colors.text }]}>
                        {station.total_slots}
                      </Text>
                      <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Total Slots</Text>
                    </View>
                  </View>
                </TouchableOpacity>

                {/* Card Action Buttons: Directions, Reserve, Inspect Slots */}
                <View style={[styles.cardActionRow, { borderTopColor: colors.borderSubtle }]}>
                  <TouchableOpacity
                    style={[styles.cardBtnSecondary, { backgroundColor: colors.surface, borderColor: colors.border }]}
                    onPress={() => openDirections(station)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="navigate-outline" size={14} color={colors.primary} />
                    <Text style={[styles.cardBtnTextSecondary, { color: colors.text }]}>Directions</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.cardBtnSecondary, { backgroundColor: colors.surface, borderColor: colors.border }]}
                    onPress={() => setActiveStationId(station.id)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="grid-outline" size={14} color={colors.textSecondary} />
                    <Text style={[styles.cardBtnTextSecondary, { color: colors.text }]}>Slots</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.cardBtnPrimary, { backgroundColor: colors.primary }]}
                    onPress={() => handleOpenReserve(station)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="calendar-outline" size={14} color={colors.primaryForeground} />
                    <Text style={[styles.cardBtnTextPrimary, { color: colors.primaryForeground }]}>Reserve</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          ) : (
            <View style={[styles.emptyContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Ionicons name="compass-outline" size={36} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No Stations Found</Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                Try adjusting your search query or city filter.
              </Text>
            </View>
          )}
        </ScrollView>
      )}

      {/* Station Rack Slot Breakdown Modal */}
      <Modal
        visible={!!activeStationId}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setActiveStationId(null)}
      >
        <View style={[styles.modalCanvas, { backgroundColor: colors.background }]}>
          {/* Sheet Header */}
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                {stationDetail?.station_name || 'Station Slot Live Matrix'}
              </Text>
              <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
                {stationDetail?.total_slots ?? 0} Automated Swap Slots
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setActiveStationId(null)}
              style={[styles.closeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          {detailLoading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
                Polling rack slots...
              </Text>
            </View>
          ) : stationDetail ? (
            <ScrollView contentContainerStyle={styles.modalScroll}>
              {/* Summary Banner */}
              <View style={[styles.summaryBanner, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.bannerCol}>
                  <Text style={[styles.bannerNum, { color: colors.primary }]}>
                    {stationDetail.available_batteries}
                  </Text>
                  <Text style={[styles.bannerLabel, { color: colors.textSecondary }]}>Available</Text>
                </View>
                <View style={styles.bannerCol}>
                  <Text style={[styles.bannerNum, { color: colors.info }]}>
                    {stationDetail.charging_batteries}
                  </Text>
                  <Text style={[styles.bannerLabel, { color: colors.textSecondary }]}>Charging</Text>
                </View>
                <View style={styles.bannerCol}>
                  <Text style={[styles.bannerNum, { color: colors.warning }]}>
                    {stationDetail.reserved_slots}
                  </Text>
                  <Text style={[styles.bannerLabel, { color: colors.textSecondary }]}>Reserved</Text>
                </View>
                <View style={styles.bannerCol}>
                  <Text style={[styles.bannerNum, { color: colors.textMuted }]}>
                    {stationDetail.empty_slots}
                  </Text>
                  <Text style={[styles.bannerLabel, { color: colors.textSecondary }]}>Empty</Text>
                </View>
              </View>

              {/* Quick Actions in Detail Modal */}
              <View style={styles.modalActionsRow}>
                {stations.find((s) => s.id === activeStationId) && (
                  <TouchableOpacity
                    style={[styles.modalActionBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                    onPress={() => {
                      const st = stations.find((s) => s.id === activeStationId);
                      if (st) openDirections(st);
                    }}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="navigate-outline" size={16} color={colors.primary} />
                    <Text style={[styles.modalActionBtnText, { color: colors.text }]}>Directions</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={[styles.modalActionBtnPrimary, { backgroundColor: colors.primary }]}
                  onPress={() => {
                    const st = stations.find((s) => s.id === activeStationId);
                    if (st) {
                      setActiveStationId(null);
                      handleOpenReserve(st);
                    }
                  }}
                  activeOpacity={0.7}
                >
                  <Ionicons name="calendar" size={16} color={colors.primaryForeground} />
                  <Text style={[styles.modalActionBtnTextPrimary, { color: colors.primaryForeground }]}>
                    Reserve Slot Here
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Slot Grid */}
              <Text style={[styles.slotSectionTitle, { color: colors.textSecondary }]}>
                RACK SLOTS STATUS
              </Text>

              <View style={styles.slotGrid}>
                {stationDetail.slots.map((slot) => {
                  let slotColor = colors.textMuted;
                  let slotBg = colors.surface;
                  if (slot.status === 'AVAILABLE') {
                    slotColor = colors.primary;
                    slotBg = colors.primarySubtle;
                  } else if (slot.status === 'CHARGING') {
                    slotColor = colors.info;
                    slotBg = colors.infoSubtle;
                  } else if (slot.status === 'RESERVED') {
                    slotColor = colors.warning;
                    slotBg = colors.warningSubtle;
                  } else if (slot.status === 'FAULT') {
                    slotColor = colors.danger;
                    slotBg = colors.dangerSubtle;
                  }

                  return (
                    <View
                      key={slot.id}
                      style={[
                        styles.slotCard,
                        {
                          backgroundColor: colors.card,
                          borderColor: colors.border,
                        },
                      ]}
                    >
                      <View style={styles.slotHeader}>
                        <Text style={[styles.slotNumber, { color: colors.text }]}>Slot #{slot.slot_number}</Text>
                        <View style={[styles.slotDot, { backgroundColor: slotColor }]} />
                      </View>

                      <View style={[styles.slotStatusPill, { backgroundColor: slotBg }]}>
                        <Text style={[styles.slotStatusText, { color: slotColor }]}>
                          {slot.status}
                        </Text>
                      </View>

                      {slot.battery_soc !== null && slot.battery_soc !== undefined ? (
                        <View style={styles.slotSocRow}>
                          <Ionicons name="flash" size={12} color={slotColor} />
                          <Text style={[styles.slotSocText, { color: colors.text }]}>
                            {slot.battery_soc.toFixed(0)}% SOC
                          </Text>
                        </View>
                      ) : (
                        <Text style={[styles.slotEmptyText, { color: colors.textMuted }]}>No Battery</Text>
                      )}
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          ) : null}
        </View>
      </Modal>

      {/* Reservation Booking Modal */}
      <Modal
        visible={!!reserveStation}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setReserveStation(null)}
      >
        <View style={[styles.modalCanvas, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Reserve Battery Slot</Text>
              <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
                {reserveStation?.name} • {reserveStation?.city}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setReserveStation(null)}
              style={[styles.closeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.reserveScroll}>
            {/* Step 1: Select EV Vehicle */}
            <Text style={[styles.reserveSectionTitle, { color: colors.textSecondary }]}>
              SELECT REGISTERED VEHICLE
            </Text>

            {vehicles.length > 0 ? (
              <View style={styles.vehiclePickList}>
                {vehicles.map((v) => {
                  const isSelected = selectedVehicleId === v.id;
                  return (
                    <TouchableOpacity
                      key={v.id}
                      style={[
                        styles.vehicleOptionCard,
                        {
                          backgroundColor: colors.card,
                          borderColor: isSelected ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => setSelectedVehicleId(v.id)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.vehicleOptionLeft}>
                        <View
                          style={[
                            styles.radioCircle,
                            { borderColor: isSelected ? colors.primary : colors.textMuted },
                          ]}
                        >
                          {isSelected && <View style={[styles.radioDot, { backgroundColor: colors.primary }]} />}
                        </View>
                        <View style={{ marginLeft: spacing.sm }}>
                          <Text style={[styles.vehicleOptionName, { color: colors.text }]}>
                            {v.make} {v.model}
                          </Text>
                          <Text style={[styles.vehicleOptionPlate, { color: colors.textSecondary }]}>
                            {v.license_plate} • {v.battery_type}
                          </Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              <View style={[styles.noVehicleAlert, { backgroundColor: colors.card, borderColor: colors.warning }]}>
                <Ionicons name="warning-outline" size={20} color={colors.warning} />
                <View style={{ marginLeft: spacing.sm, flex: 1 }}>
                  <Text style={[styles.noVehicleText, { color: colors.text }]}>No Vehicle Registered</Text>
                  <Text style={[styles.noVehicleSub, { color: colors.textSecondary }]}>
                    Please add your EV vehicle in the Account tab first.
                  </Text>
                </View>
              </View>
            )}

            {/* Step 2: Time Slot */}
            <Text style={[styles.reserveSectionTitle, { color: colors.textSecondary, marginTop: spacing.lg }]}>
              EXPECTED ARRIVAL TIME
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
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.timePillText,
                        {
                          color: isSelected ? colors.primaryForeground : colors.text,
                          fontWeight: isSelected ? '700' : '500',
                        },
                      ]}
                    >
                      {mins} mins
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Step 3: Reservation Notes */}
            <Text style={[styles.reserveSectionTitle, { color: colors.textSecondary, marginTop: spacing.lg }]}>
              NOTES (OPTIONAL)
            </Text>

            <TextInput
              placeholder="e.g. Arriving on highway route with low charge"
              placeholderTextColor={colors.textMuted}
              value={reservationNotes}
              onChangeText={setReservationNotes}
              style={[
                styles.notesInput,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
              multiline
            />

            {/* Reservation Summary */}
            <View style={[styles.reserveSummaryCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.reserveSummaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>Hub Capacity</Text>
                <Text style={[styles.summaryVal, { color: colors.primary }]}>
                  {reserveStation?.available_batteries ?? 0} Available
                </Text>
              </View>
              <View style={styles.reserveSummaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>Holding Window</Text>
                <Text style={[styles.summaryVal, { color: colors.text }]}>
                  {selectedTimeOffsetMinutes} minutes
                </Text>
              </View>
              <View style={styles.reserveSummaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>Estimated Charge</Text>
                <Text style={[styles.summaryVal, { color: colors.text }]}>
                  ₹80.00 (or Subscription credit)
                </Text>
              </View>
            </View>

            {/* Confirm Button */}
            <View style={{ marginTop: spacing.xl }}>
              <Button
                title={isSubmittingReservation ? 'Holding Slot...' : 'Confirm & Reserve Slot'}
                variant="primary"
                size="lg"
                loading={isSubmittingReservation}
                disabled={vehicles.length === 0}
                icon={<Ionicons name="checkmark-circle-outline" size={18} color={colors.primaryForeground} />}
                onPress={handleConfirmReservation}
              />
            </View>
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    marginBottom: spacing.md,
  },
  headerTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  headerSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  viewTogglePill: {
    flexDirection: 'row',
    borderRadius: borderRadius.round,
    padding: 3,
    borderWidth: 1,
  },
  toggleSegment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 5,
    borderRadius: borderRadius.round,
  },
  toggleSegmentActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  toggleSegmentText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.lg,
    paddingHorizontal: spacing.md,
    height: 44,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    marginLeft: spacing.sm,
    height: '100%',
  },
  cityScrollContainer: {
    marginBottom: spacing.sm,
  },
  cityPillsList: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  cityPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: borderRadius.round,
    borderWidth: 1,
  },
  cityPillText: {
    fontSize: 12,
  },
  listContent: {
    padding: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xxxl + 20,
  },
  stationCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  stationTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
  },
  stationTitleArea: {
    flex: 1,
    marginRight: spacing.sm,
  },
  stationName: {
    fontSize: 16,
    fontWeight: '700',
  },
  stationAddress: {
    fontSize: 12,
    marginTop: 3,
  },
  typesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginVertical: spacing.sm,
  },
  typeChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
  },
  typeChipText: {
    fontSize: 10,
    fontWeight: '600',
  },
  stationMetricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    marginTop: spacing.xs,
  },
  stationMetric: {
    flex: 1,
    alignItems: 'center',
  },
  metricNumber: {
    fontSize: 18,
    fontWeight: '800',
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 2,
  },
  metricDivider: {
    width: 1,
    height: 20,
  },
  cardActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: 1,
    marginTop: spacing.md,
    paddingTop: spacing.sm + 2,
  },
  cardBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  cardBtnTextSecondary: {
    fontSize: 12,
    fontWeight: '600',
  },
  cardBtnPrimary: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: borderRadius.md,
  },
  cardBtnTextPrimary: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyContainer: {
    borderRadius: borderRadius.lg,
    padding: spacing.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginVertical: spacing.lg,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: spacing.sm,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
  },
  // Map View
  mapContainerScroll: {
    padding: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xxxl + 20,
  },
  mapSurfaceCard: {
    height: 230,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  mapGridLines: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  gridLineHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    top: '15%',
  },
  gridLineVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    borderLeftWidth: 1,
    borderStyle: 'dashed',
    left: '20%',
  },
  radarCircleOuter: {
    width: 130,
    height: 130,
    borderRadius: 65,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radarCircleInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userLocationPulse: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  mapPinsOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapPinBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.round,
    borderWidth: 1.5,
    position: 'absolute',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },
  mapPinText: {
    fontSize: 11,
    fontWeight: '800',
  },
  mapLegendBadge: {
    position: 'absolute',
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: borderRadius.round,
    borderWidth: 1,
  },
  mapLegendText: {
    fontSize: 10,
    fontWeight: '600',
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  mapStationRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  mapRowInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  mapAvailablePill: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: 4,
  },
  mapRowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  iconActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  iconActionBtnPrimary: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Modal Common
  modalCanvas: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalSub: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  loadingBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xxl,
  },
  loadingText: {
    fontSize: 13,
    marginTop: spacing.md,
  },
  modalScroll: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  summaryBanner: {
    flexDirection: 'row',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  bannerCol: {
    flex: 1,
    alignItems: 'center',
  },
  bannerNum: {
    fontSize: 20,
    fontWeight: '800',
  },
  bannerLabel: {
    fontSize: 11,
    fontWeight: '500',
    marginTop: 2,
  },
  modalActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  modalActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  modalActionBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  modalActionBtnPrimary: {
    flex: 1.4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: borderRadius.md,
  },
  modalActionBtnTextPrimary: {
    fontSize: 13,
    fontWeight: '700',
  },
  slotSectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  slotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  slotCard: {
    width: '48%',
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
  },
  slotHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  slotNumber: {
    fontSize: 13,
    fontWeight: '700',
  },
  slotDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  slotStatusPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  slotStatusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  slotSocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  slotSocText: {
    fontSize: 12,
    fontWeight: '600',
  },
  slotEmptyText: {
    fontSize: 11,
  },
  // Reservation Modal
  reserveScroll: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl + 20,
  },
  reserveSectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  vehiclePickList: {
    gap: spacing.sm,
  },
  vehicleOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1.5,
  },
  vehicleOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  radioCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  vehicleOptionName: {
    fontSize: 14,
    fontWeight: '700',
  },
  vehicleOptionPlate: {
    fontSize: 12,
    marginTop: 2,
  },
  noVehicleAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  noVehicleText: {
    fontSize: 13,
    fontWeight: '700',
  },
  noVehicleSub: {
    fontSize: 11,
    marginTop: 2,
  },
  timeOffsetsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  timePill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  timePillText: {
    fontSize: 13,
  },
  notesInput: {
    height: 70,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    padding: spacing.md,
    textAlignVertical: 'top',
    fontSize: 13,
  },
  reserveSummaryCard: {
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  reserveSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 12,
  },
  summaryVal: {
    fontSize: 13,
    fontWeight: '700',
  },
});
