/**
 * BaaS Customer Mobile — Professional Sonitpur EV Stations & Map Experience
 * Features:
 * - Cohesive minimal executive palette (#F6F8F7 canvas, #FFFFFF cards, #16A34A emerald CTAs)
 * - Automatic nearest-distance sorting + quick "Ready Only" & city filter pills
 * - Interactive Map with synced horizontal station switcher strip + Map/List segmented toggle
 * - Clean List View with readiness progress bar, status indicators, and balanced CTAs
 * - Keyboard-safe Slot Booking modal with vehicle guard and live backend invalidation
 */
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';

import { customerApi, reservationApi, stationApi } from '../../src/services/api';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { InteractiveMap } from '../../src/components/InteractiveMap';
import {
  StationProfileSheet,
  STATION_THUMBNAIL,
} from '../../src/components/StationProfileSheet';
import { Station, Vehicle } from '../../src/types/api';
import {
  calculateDistanceKm,
  sortStationsByDistance,
  useUserLocation,
} from '../../src/utils/location';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const PALETTE = {
  bg: '#F6F8F7',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  border: '#E2E8F0',
  divider: '#F1F5F9',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  primary: '#16A34A',
  primaryDark: '#15803D',
  primarySoft: '#F0FDF4',
  primaryBorder: '#BBF7D0',
  info: '#2563EB',
  warning: '#D97706',
  warningSoft: '#FFFBEB',
  danger: '#DC2626',
  dangerSoft: '#FEF2F2',
  dangerBorder: '#FECACA',
};

export default function StationsScreen() {
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<'MAP' | 'LIST'>('MAP');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>('All');
  const [readyOnly, setReadyOnly] = useState<boolean>(false);
  const [activeStationId, setActiveStationId] = useState<number | null>(null);
  const [mapInteracting, setMapInteracting] = useState(false);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);

  const { userLocation, locationMode, detectUserLocation } = useUserLocation();

  // Reservation modal & station profile state
  const [profileStation, setProfileStation] = useState<Station | null>(null);
  const [reserveStation, setReserveStation] = useState<Station | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [selectedTimeOffsetMinutes, setSelectedTimeOffsetMinutes] =
    useState<number>(15);
  const [reservationNotes, setReservationNotes] = useState<string>('');
  const [isSubmittingReservation, setIsSubmittingReservation] =
    useState<boolean>(false);

  const {
    data: stations = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<Station[]>({
    queryKey: ['stationsList'],
    queryFn: () => stationApi.listStations(),
    staleTime: 20000,
    refetchInterval: 15000,
    retry: 2,
  });

  const handleManualRefresh = async () => {
    setIsManualRefreshing(true);
    try {
      await refetch();
    } finally {
      setIsManualRefreshing(false);
    }
  };

  const { data: vehicles = [] } = useQuery<Vehicle[]>({
    queryKey: ['myVehicles'],
    queryFn: () => customerApi.listVehicles(),
    staleTime: 30000,
  });

  const primaryVehicle = useMemo(
    () => vehicles.find((v) => v.is_primary) || vehicles[0] || null,
    [vehicles]
  );

  const cities = useMemo(() => {
    const set = new Set<string>();
    stations.forEach((s) => s.city && set.add(s.city));
    return ['All', ...Array.from(set)];
  }, [stations]);

  const filteredStations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const wantsNearest =
      q === 'nearest' ||
      q === 'nearest station' ||
      q === 'stations near me' ||
      q === 'near me' ||
      q === 'closest' ||
      q === 'near';
    const wantsReady = q === 'ready' || q === 'available' || q === 'ready now' || q === 'open now';
    const kmMatch = q.match(/(?:within|under|<|<=)?\s*(\d+(?:\.\d+)?)\s*km/);
    const maxKm = kmMatch ? parseFloat(kmMatch[1]) : null;

    return sortStationsByDistance(stations, userLocation)
      .filter(({ station: s, distanceKm: dist }) => {
        const matchCity =
          selectedCity === 'All' ||
          s.city.toLowerCase() === selectedCity.toLowerCase();
        const matchReady =
          (!readyOnly && !wantsReady) || (s.status === 'ACTIVE' && s.available_batteries > 0);
        const matchRadius = maxKm === null || dist <= maxKm;
        const matchSearch =
          !q ||
          wantsNearest ||
          wantsReady ||
          maxKm !== null ||
          s.name.toLowerCase().includes(q) ||
          s.address.toLowerCase().includes(q) ||
          s.city.toLowerCase().includes(q) ||
          (s.operator_name && s.operator_name.toLowerCase().includes(q));
        return matchCity && matchReady && matchRadius && matchSearch;
      })
      .map(({ station }) => station);
  }, [stations, selectedCity, readyOnly, searchQuery, userLocation.latitude, userLocation.longitude]);

  useEffect(() => {
    if (
      filteredStations.length > 0 &&
      (!activeStationId ||
        !filteredStations.some((s) => s.id === activeStationId))
    ) {
      setActiveStationId(filteredStations[0].id);
    }
  }, [filteredStations, activeStationId]);

  const activeStation = useMemo(() => {
    return (
      filteredStations.find((s) => s.id === activeStationId) ||
      filteredStations[0] ||
      null
    );
  }, [filteredStations, activeStationId]);

  const openDirections = (station: Station) => {
    const label = encodeURIComponent(station.name);
    const url =
      Platform.select({
        ios: `maps:0,0?q=${label}@${station.latitude},${station.longitude}`,
        android: `geo:0,0?q=${station.latitude},${station.longitude}(${label})`,
      }) ||
      `https://www.google.com/maps/dir/?api=1&destination=${station.latitude},${station.longitude}`;

    Linking.openURL(url).catch(() => {
      Linking.openURL(
        `https://www.google.com/maps/search/?api=1&query=${station.latitude},${station.longitude}`
      );
    });
  };

  const handleOpenReserve = (station: Station) => {
    if (station.status !== 'ACTIVE') {
      Alert.alert(
        'Station Unavailable',
        `${station.name} is currently marked ${station.status.toLowerCase()}.`
      );
      return;
    }
    setReserveStation(station);
    setSelectedVehicleId(primaryVehicle?.id ?? null);
    setSelectedTimeOffsetMinutes(15);
    setReservationNotes('');
  };

  const handleConfirmReservation = async () => {
    if (!reserveStation) return;
    const vid = selectedVehicleId ?? primaryVehicle?.id;
    if (!vid) {
      Alert.alert(
        'Vehicle Required',
        'Please register a vehicle in your Account tab first.'
      );
      return;
    }

    try {
      setIsSubmittingReservation(true);
      await reservationApi.createReservation({
        station_id: reserveStation.id,
        vehicle_id: vid,
        scheduled_time: new Date(
          Date.now() + selectedTimeOffsetMinutes * 60000
        ).toISOString(),
        notes: reservationNotes.trim() || undefined,
      });

      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['reservations'] }),
        queryClient.invalidateQueries({ queryKey: ['myReservations'] }),
        queryClient.invalidateQueries({ queryKey: ['myReservationsActivity'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['stations'] }),
        queryClient.invalidateQueries({ queryKey: ['stationsList'] }),
      ]);

      setReserveStation(null);
      Alert.alert(
        'Slot Reserved',
        `Your slot at ${reserveStation.name} is confirmed for arrival in ${selectedTimeOffsetMinutes} min.`
      );
    } catch (err: any) {
      Alert.alert(
        'Booking Failed',
        err?.response?.data?.detail || 'Unable to book slot. Check availability.'
      );
    } finally {
      setIsSubmittingReservation(false);
    }
  };

  const renderStationCard = (station: Station, isMapPreview = false) => {
    const dist = calculateDistanceKm(
      userLocation.latitude,
      userLocation.longitude,
      station.latitude,
      station.longitude
    );
    const eta = Math.max(4, Math.round(dist * 2.2));
    const isActive = station.status === 'ACTIVE';
    const readyPct = station.total_slots
      ? Math.round((station.available_batteries / station.total_slots) * 100)
      : 0;

    return (
      <View
        key={station.id}
        style={isMapPreview ? styles.selectedCard : styles.listCard}
      >
        {/* Card Header (Tap to open Google-Maps style Station Profile) */}
        <TouchableOpacity
          style={styles.cardTop}
          onPress={() => setProfileStation(station)}
          activeOpacity={0.8}
        >
          <Image
            source={STATION_THUMBNAIL}
            style={styles.stationThumb}
            resizeMode="cover"
          />
          <View style={{ flex: 1, marginRight: 8 }}>
            <View style={styles.stationTitleRow}>
              <Text style={styles.stationTitle} numberOfLines={1}>
                {station.name}
              </Text>
            </View>
            <Text style={styles.stationAddress} numberOfLines={1}>
              {station.address}, {station.city}
            </Text>
            <Text style={styles.tapProfileHint}>Tap for photos &amp; station profile</Text>
          </View>

          <View
            style={[
              styles.statusChip,
              !isActive && {
                backgroundColor: PALETTE.warningSoft,
                borderColor: '#FDE68A',
              },
            ]}
          >
            <View
              style={[
                styles.statusDot,
                !isActive && { backgroundColor: PALETTE.warning },
              ]}
            />
            <Text
              style={[
                styles.statusText,
                !isActive && { color: PALETTE.warning },
              ]}
            >
              {isActive ? `${dist} km • ${eta}m` : station.status}
            </Text>
          </View>
        </TouchableOpacity>

        {/* Availability Meter */}
        <View style={styles.meterWrap}>
          <View style={styles.meterHeader}>
            <Text style={styles.meterLabel}>
              {station.available_batteries} of {station.total_slots} bays ready
            </Text>
            <Text style={styles.meterMeta}>
              {station.charging_batteries} charging
            </Text>
          </View>
          <View style={styles.meterTrack}>
            <View
              style={[
                styles.meterFill,
                { width: `${Math.max(4, Math.min(100, readyPct))}%` },
              ]}
            />
          </View>
        </View>

        {/* Footer Info Pills */}
        <View style={styles.metaChipRow}>
          <View style={styles.metaChip}>
            <Ionicons
              name="battery-charging-outline"
              size={13}
              color={PALETTE.textSecondary}
            />
            <Text style={styles.metaChipText}>
              {station.supported_battery_types?.[0] || 'LFP 48V'}
            </Text>
          </View>
          {station.operator_name ? (
            <View style={styles.metaChip}>
              <Ionicons
                name="shield-checkmark-outline"
                size={13}
                color={PALETTE.primaryDark}
              />
              <Text style={styles.metaChipText} numberOfLines={1}>
                {station.operator_name}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Balanced Action Row */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.dirBtn}
            onPress={() => openDirections(station)}
            activeOpacity={0.8}
          >
            <Ionicons name="navigate-outline" size={16} color={PALETTE.text} />
            <Text style={styles.dirBtnText}>Directions</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bookBtn, !isActive && styles.bookBtnDisabled]}
            onPress={() => handleOpenReserve(station)}
            activeOpacity={0.85}
          >
            <Ionicons name="flash" size={16} color="#FFFFFF" />
            <Text style={styles.bookBtnText}>
              {isActive ? 'Reserve Slot' : 'Unavailable'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* ── Top Header & Filters ── */}
      <View style={styles.headerSection}>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.screenTitle}>Stations</Text>
            <Text style={styles.screenSub}>
              {filteredStations.length} hubs • {locationMode === 'gps' ? 'Live GPS' : 'Sonitpur'} • Nearest first
            </Text>
          </View>

          <View style={styles.modeSwitchWrap}>
            <TouchableOpacity
              style={[
                styles.modeBtn,
                viewMode === 'MAP' && styles.modeBtnActive,
              ]}
              onPress={() => setViewMode('MAP')}
              activeOpacity={0.8}
            >
              <Ionicons
                name="map-outline"
                size={15}
                color={viewMode === 'MAP' ? '#FFFFFF' : PALETTE.textMuted}
              />
              <Text
                style={[
                  styles.modeText,
                  viewMode === 'MAP' && styles.modeTextActive,
                ]}
              >
                Map
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.modeBtn,
                viewMode === 'LIST' && styles.modeBtnActive,
              ]}
              onPress={() => setViewMode('LIST')}
              activeOpacity={0.8}
            >
              <Ionicons
                name="list-outline"
                size={15}
                color={viewMode === 'LIST' ? '#FFFFFF' : PALETTE.textMuted}
              />
              <Text
                style={[
                  styles.modeText,
                  viewMode === 'LIST' && styles.modeTextActive,
                ]}
              >
                List
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Interactive Search Input */}
        <View
          style={[
            styles.searchBar,
            searchFocused && { borderColor: PALETTE.primary, backgroundColor: '#FFFFFF' },
          ]}
        >
          <Ionicons
            name="search-outline"
            size={18}
            color={searchFocused ? PALETTE.primary : PALETTE.textMuted}
            style={{ marginRight: 8 }}
          />
          <TextInput
            style={styles.searchInput}
            placeholder="Try 'Stations near me', 'Within 5 km', 'Tezpur'..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchQuery('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>

        {/* Single Clean Filter & Quick-Action Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cityRow}
        >
          <TouchableOpacity
            style={[
              styles.readyFilterPill,
              selectedCity === 'All' && !readyOnly && !searchQuery && styles.readyFilterActive,
            ]}
            onPress={() => {
              setSelectedCity('All');
              setReadyOnly(false);
              setSearchQuery('');
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name="navigate"
              size={12}
              color={selectedCity === 'All' && !readyOnly && !searchQuery ? '#FFFFFF' : PALETTE.primaryDark}
            />
            <Text
              style={[
                styles.readyFilterText,
                selectedCity === 'All' && !readyOnly && !searchQuery && { color: '#FFFFFF' },
              ]}
            >
              Nearest First
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.readyFilterPill,
              searchQuery.trim().toLowerCase() === 'within 5 km' && styles.readyFilterActive,
            ]}
            onPress={() => {
              const active = searchQuery.trim().toLowerCase() === 'within 5 km';
              setSearchQuery(active ? '' : 'Within 5 km');
            }}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.readyFilterText,
                searchQuery.trim().toLowerCase() === 'within 5 km' && { color: '#FFFFFF' },
              ]}
            >
              Within 5 km
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.readyFilterPill, readyOnly && styles.readyFilterActive]}
            onPress={() => setReadyOnly((prev) => !prev)}
            activeOpacity={0.8}
          >
            <View
              style={[
                styles.readyDot,
                readyOnly && { backgroundColor: '#FFFFFF' },
              ]}
            />
            <Text
              style={[
                styles.readyFilterText,
                readyOnly && { color: '#FFFFFF' },
              ]}
            >
              Ready Now
            </Text>
          </TouchableOpacity>

          {cities.map((city) => {
            const active = selectedCity === city;
            return (
              <TouchableOpacity
                key={city}
                style={[styles.cityPill, active && styles.cityPillActive]}
                onPress={() => setSelectedCity(city)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.cityPillText,
                    active && styles.cityPillTextActive,
                  ]}
                >
                  {city}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Network Error Banner */}
      {isError && (
        <TouchableOpacity
          style={styles.errorBanner}
          onPress={() => refetch()}
          activeOpacity={0.8}
        >
          <Ionicons name="cloud-offline-outline" size={18} color="#B91C1C" />
          <Text style={styles.errorBannerText}>
            Unable to reach EV network server. Tap to retry.
          </Text>
        </TouchableOpacity>
      )}

      {/* ── MAP VIEW vs LIST VIEW ── */}
      {viewMode === 'MAP' ? (
        <ScrollView
          scrollEnabled={!mapInteracting}
          contentContainerStyle={styles.mapContainer}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isManualRefreshing}
              onRefresh={handleManualRefresh}
              tintColor={PALETTE.primary}
              colors={[PALETTE.primary]}
            />
          }
        >
          <View style={styles.mapFrame}>
            <InteractiveMap
              stations={filteredStations}
              activeStationId={activeStation?.id ?? null}
              userLocation={userLocation}
              onCenterUserLocation={detectUserLocation}
              onInteractionChange={setMapInteracting}
              onSelectStation={(st) => {
                if (activeStation?.id === st.id) {
                  setProfileStation(st);
                } else {
                  setActiveStationId(st.id);
                }
              }}
              width={SCREEN_WIDTH - 32}
              height={320}
            />
          </View>

          {/* Horizontal Quick Switcher Strip */}
          {filteredStations.length > 1 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.hubQuickStrip}
            >
              {filteredStations.map((st) => {
                const isSelected = activeStation?.id === st.id;
                const d = calculateDistanceKm(
                  userLocation.latitude,
                  userLocation.longitude,
                  st.latitude,
                  st.longitude
                );
                return (
                  <TouchableOpacity
                    key={st.id}
                    style={[
                      styles.hubChip,
                      isSelected && styles.hubChipActive,
                    ]}
                    onPress={() => setActiveStationId(st.id)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.hubChipTitle,
                        isSelected && styles.hubChipTitleActive,
                      ]}
                      numberOfLines={1}
                    >
                      {st.name}
                    </Text>
                    <Text style={styles.hubChipSub}>
                      {d} km • {st.available_batteries} ready
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {filteredStations.length > 0 ? (
            <View style={{ marginTop: 4 }}>
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '800',
                  color: PALETTE.textSecondary,
                  marginBottom: 10,
                  marginLeft: 2,
                }}
              >
                Stations ({filteredStations.length}) • Nearest to farthest
              </Text>
              {filteredStations.map((station) =>
                renderStationCard(station, activeStation?.id === station.id)
              )}
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Ionicons name="location-outline" size={34} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No Matching Hubs</Text>
              <Text style={styles.emptySub}>
                Clear filters or search another area in Sonitpur.
              </Text>
            </View>
          )}
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isManualRefreshing}
              onRefresh={handleManualRefresh}
              tintColor={PALETTE.primary}
              colors={[PALETTE.primary]}
            />
          }
        >
          {isLoading ? (
            <View>
              <SkeletonLoader
                height={175}
                borderRadiusValue={20}
                style={{ marginBottom: 14 }}
              />
              <SkeletonLoader
                height={175}
                borderRadiusValue={20}
                style={{ marginBottom: 14 }}
              />
            </View>
          ) : filteredStations.length > 0 ? (
            filteredStations.map((station) => renderStationCard(station, false))
          ) : (
            <View style={styles.emptyBox}>
              <Ionicons name="search-outline" size={34} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No Stations Found</Text>
              <Text style={styles.emptySub}>
                Try clearing "Ready Now" or searching Tezpur / Balipara / Bihaguri.
              </Text>
            </View>
          )}
        </ScrollView>
      )}

      {/* ── Google-Maps-Style Station Profile Sheet ── */}
      <StationProfileSheet
        station={profileStation}
        distanceKm={
          profileStation
            ? calculateDistanceKm(
                userLocation.latitude,
                userLocation.longitude,
                profileStation.latitude,
                profileStation.longitude
              )
            : null
        }
        onClose={() => setProfileStation(null)}
        onBookSlot={(st) => handleOpenReserve(st)}
        onDirections={openDirections}
      />

      {/* ── Reservation Modal ── */}
      <Modal
        visible={!!reserveStation}
        animationType="slide"
        transparent
        onRequestClose={() => setReserveStation(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setReserveStation(null)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={{ width: '100%' }}
          >
            <Pressable style={styles.modalSheet} onPress={() => {}}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Reserve EV Slot</Text>
                <TouchableOpacity onPress={() => setReserveStation(null)}>
                  <Ionicons name="close" size={24} color="#64748B" />
                </TouchableOpacity>
              </View>

              {reserveStation && (
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  <View style={styles.modalStationBox}>
                    <Text style={styles.modalStationName}>
                      {reserveStation.name}
                    </Text>
                    <Text style={styles.modalStationSub}>
                      {reserveStation.address}, {reserveStation.city} •{' '}
                      {reserveStation.available_batteries} batteries ready
                    </Text>
                  </View>

                  <Text style={styles.modalLabel}>Select Your EV</Text>
                  {vehicles.length === 0 ? (
                    <TouchableOpacity
                      style={styles.noVehicleBox}
                      onPress={() => {
                        setReserveStation(null);
                        router.push('/(tabs)/account');
                      }}
                    >
                      <Text style={styles.noVehicleText}>
                        No EV registered yet. Tap to add a vehicle in Account.
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={{ marginBottom: 14 }}
                    >
                      {vehicles.map((v) => {
                        const active =
                          (selectedVehicleId ?? primaryVehicle?.id) === v.id;
                        return (
                          <TouchableOpacity
                            key={v.id}
                            style={[
                              styles.chipOption,
                              active && styles.chipOptionActive,
                            ]}
                            onPress={() => setSelectedVehicleId(v.id)}
                          >
                            <Text
                              style={[
                                styles.chipOptionText,
                                active && styles.chipOptionTextActive,
                              ]}
                            >
                              {v.make} {v.model} ({v.license_plate})
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}

                  <Text style={styles.modalLabel}>Arrival Window</Text>
                  <View style={styles.timeRow}>
                    {[15, 30, 60].map((mins) => {
                      const active = selectedTimeOffsetMinutes === mins;
                      return (
                        <TouchableOpacity
                          key={mins}
                          style={[
                            styles.timeChip,
                            active && styles.timeChipActive,
                          ]}
                          onPress={() => setSelectedTimeOffsetMinutes(mins)}
                        >
                          <Text
                            style={[
                              styles.timeChipText,
                              active && styles.timeChipTextActive,
                            ]}
                          >
                            In {mins} min
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.modalLabel}>Notes (Optional)</Text>
                  <TextInput
                    style={styles.notesInput}
                    value={reservationNotes}
                    onChangeText={setReservationNotes}
                    placeholder="Optional note for station operator..."
                    placeholderTextColor="#94A3B8"
                  />

                  <TouchableOpacity
                    style={[
                      styles.confirmBtn,
                      (isSubmittingReservation || vehicles.length === 0) && {
                        opacity: 0.5,
                      },
                    ]}
                    onPress={handleConfirmReservation}
                    disabled={isSubmittingReservation || vehicles.length === 0}
                  >
                    {isSubmittingReservation ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.confirmBtnText}>
                        Confirm Slot Reservation
                      </Text>
                    )}
                  </TouchableOpacity>
                </ScrollView>
              )}
            </Pressable>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: PALETTE.bg,
  },
  headerSection: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: PALETTE.surface,
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.border,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  screenTitle: {
    fontSize: 25,
    fontWeight: '900',
    color: PALETTE.text,
    letterSpacing: -0.5,
  },
  screenSub: {
    fontSize: 12.5,
    color: PALETTE.textMuted,
    fontWeight: '500',
    marginTop: 1,
  },
  modeSwitchWrap: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 3,
    gap: 2,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  modeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 9,
  },
  modeBtnActive: {
    backgroundColor: PALETTE.primary,
  },
  modeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: PALETTE.textMuted,
  },
  modeTextActive: {
    color: '#FFFFFF',
  },

  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PALETTE.surfaceMuted,
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: PALETTE.border,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: PALETTE.text,
    fontWeight: '500',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: PALETTE.dangerSoft,
    borderWidth: 1,
    borderColor: PALETTE.dangerBorder,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#991B1B',
  },

  cityRow: {
    gap: 8,
    paddingBottom: 2,
  },
  readyFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: PALETTE.primarySoft,
    borderWidth: 1,
    borderColor: PALETTE.primaryBorder,
  },
  readyFilterActive: {
    backgroundColor: PALETTE.primary,
    borderColor: PALETTE.primary,
  },
  readyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PALETTE.primary,
  },
  readyFilterText: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.primaryDark,
  },
  cityPill: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  cityPillActive: {
    backgroundColor: PALETTE.text,
    borderColor: PALETTE.text,
  },
  cityPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.textSecondary,
  },
  cityPillTextActive: {
    color: '#FFFFFF',
  },

  mapContainer: {
    padding: 16,
    paddingBottom: 112,
    gap: 12,
  },
  listContainer: {
    padding: 16,
    paddingBottom: 112,
    gap: 14,
  },
  mapFrame: {
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  hubQuickStrip: {
    gap: 8,
    paddingVertical: 2,
  },
  hubChip: {
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minWidth: 145,
    maxWidth: 195,
  },
  hubChipActive: {
    backgroundColor: PALETTE.primarySoft,
    borderColor: PALETTE.primary,
  },
  hubChipTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: PALETTE.text,
  },
  hubChipTitleActive: {
    color: PALETTE.primaryDark,
  },
  hubChipSub: {
    fontSize: 11,
    color: PALETTE.textMuted,
    marginTop: 2,
  },

  selectedCard: {
    backgroundColor: PALETTE.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  listCard: {
    backgroundColor: PALETTE.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  stationTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stationTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: PALETTE.text,
  },
  stationThumb: {
    width: 52,
    height: 52,
    borderRadius: 13,
    marginRight: 11,
    backgroundColor: PALETTE.surfaceMuted,
  },
  tapProfileHint: {
    fontSize: 11,
    fontWeight: '600',
    color: PALETTE.primaryDark,
    marginTop: 3,
  },
  stationAddress: {
    fontSize: 12.5,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PALETTE.primarySoft,
    borderWidth: 1,
    borderColor: PALETTE.primaryBorder,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PALETTE.primary,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '800',
    color: PALETTE.primaryDark,
  },

  meterWrap: {
    backgroundColor: PALETTE.surfaceMuted,
    borderRadius: 13,
    padding: 11,
    borderWidth: 1,
    borderColor: PALETTE.divider,
    marginBottom: 10,
  },
  meterHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  meterLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: PALETTE.text,
  },
  meterMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: PALETTE.info,
  },
  meterTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: PALETTE.border,
    overflow: 'hidden',
  },
  meterFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: PALETTE.primary,
  },

  metaChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: PALETTE.surfaceMuted,
    borderWidth: 1,
    borderColor: PALETTE.divider,
  },
  metaChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: PALETTE.textSecondary,
  },

  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dirBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: PALETTE.border,
    backgroundColor: PALETTE.surfaceMuted,
  },
  dirBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: PALETTE.text,
  },
  bookBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 13,
    backgroundColor: PALETTE.primary,
  },
  bookBtnDisabled: {
    backgroundColor: '#94A3B8',
  },
  bookBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },

  emptyBox: {
    alignItems: 'center',
    paddingVertical: 44,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: PALETTE.text,
    marginTop: 10,
  },
  emptySub: {
    fontSize: 13,
    color: PALETTE.textMuted,
    textAlign: 'center',
    marginTop: 4,
  },

  // Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: PALETTE.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    paddingBottom: 30,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: PALETTE.text,
  },
  modalStationBox: {
    backgroundColor: PALETTE.surfaceMuted,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: PALETTE.divider,
    marginBottom: 14,
  },
  modalStationName: {
    fontSize: 15.5,
    fontWeight: '800',
    color: PALETTE.text,
  },
  modalStationSub: {
    fontSize: 12.5,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  modalLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: PALETTE.textSecondary,
    marginBottom: 8,
  },
  noVehicleBox: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: PALETTE.dangerSoft,
    borderWidth: 1,
    borderColor: PALETTE.dangerBorder,
    marginBottom: 14,
  },
  noVehicleText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: PALETTE.danger,
  },
  chipOption: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALETTE.border,
    marginRight: 8,
    backgroundColor: PALETTE.surfaceMuted,
  },
  chipOptionActive: {
    borderColor: PALETTE.primary,
    backgroundColor: PALETTE.primarySoft,
  },
  chipOptionText: {
    fontSize: 13,
    fontWeight: '600',
    color: PALETTE.textSecondary,
  },
  chipOptionTextActive: {
    color: PALETTE.primaryDark,
    fontWeight: '700',
  },
  timeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  timeChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
    backgroundColor: PALETTE.surfaceMuted,
  },
  timeChipActive: {
    borderColor: PALETTE.primary,
    backgroundColor: PALETTE.primarySoft,
  },
  timeChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: PALETTE.textSecondary,
  },
  timeChipTextActive: {
    color: PALETTE.primaryDark,
  },
  notesInput: {
    backgroundColor: PALETTE.surfaceMuted,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 13.5,
    color: PALETTE.text,
    marginBottom: 16,
  },
  confirmBtn: {
    backgroundColor: PALETTE.primary,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
