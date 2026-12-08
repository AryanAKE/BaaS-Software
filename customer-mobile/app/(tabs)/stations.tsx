/**
 * BaaS Customer Mobile — Sonitpur EV Charging Stations & Working Map Tab
 * Features:
 * - Real interactive OpenStreetMap map centered on Sonitpur District, Assam
 * - Clean, uncluttered List View with clear visual hierarchy & EV availability
 * - Search by station name, locality, city, or assigned operator
 * - Native Google/Apple Maps directions & instant slot reservation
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

import { stationApi, reservationApi, customerApi } from '../../src/services/api';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { InteractiveMap } from '../../src/components/InteractiveMap';
import { Station } from '../../src/types/api';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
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

export default function StationsScreen() {
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<'MAP' | 'LIST'>('MAP');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>('All');
  const [activeStationId, setActiveStationId] = useState<number | null>(null);

  // Reservation modal state
  const [reserveStation, setReserveStation] = useState<Station | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [selectedTimeOffsetMinutes, setSelectedTimeOffsetMinutes] = useState<number>(15);
  const [reservationNotes, setReservationNotes] = useState<string>('');
  const [isSubmittingReservation, setIsSubmittingReservation] = useState<boolean>(false);

  const {
    data: stations = [],
    isLoading,
    isRefetching,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['stationsList'],
    queryFn: () => stationApi.listStations(),
    staleTime: 20000,
    retry: 2,
  });

  const { data: vehicles = [] } = useQuery({
    queryKey: ['myVehicles'],
    queryFn: () => customerApi.listVehicles(),
    staleTime: 30000,
  });

  const cities = useMemo(() => {
    const set = new Set<string>();
    stations.forEach((s) => s.city && set.add(s.city));
    return ['All', ...Array.from(set)];
  }, [stations]);

  const filteredStations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stations.filter((s) => {
      const matchCity =
        selectedCity === 'All' || s.city.toLowerCase() === selectedCity.toLowerCase();
      const matchSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        (s.operator_name && s.operator_name.toLowerCase().includes(q)) ||
        (s.operator_email && s.operator_email.toLowerCase().includes(q));
      return matchCity && matchSearch;
    });
  }, [stations, selectedCity, searchQuery]);

  useEffect(() => {
    if (filteredStations.length > 0 && (!activeStationId || !filteredStations.some((s) => s.id === activeStationId))) {
      setActiveStationId(filteredStations[0].id);
    }
  }, [filteredStations, activeStationId]);

  const activeStation = useMemo(() => {
    return stations.find((s) => s.id === activeStationId) || filteredStations[0] || null;
  }, [stations, filteredStations, activeStationId]);

  // Tezpur central reference point in Sonitpur District
  const userLocation = { latitude: 26.6528, longitude: 92.7926 };

  const openDirections = (station: Station) => {
    const label = encodeURIComponent(station.name);
    const url =
      Platform.select({
        ios: `maps:0,0?q=${label}@${station.latitude},${station.longitude}`,
        android: `geo:0,0?q=${station.latitude},${station.longitude}(${label})`,
      }) || `https://www.google.com/maps/dir/?api=1&destination=${station.latitude},${station.longitude}`;

    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${station.latitude},${station.longitude}`);
    });
  };

  const handleOpenReserve = (station: Station) => {
    setReserveStation(station);
    if (vehicles.length > 0 && !selectedVehicleId) {
      setSelectedVehicleId(vehicles[0].id);
    }
  };

  const handleConfirmReservation = async () => {
    if (!reserveStation) return;
    const vid = selectedVehicleId || vehicles[0]?.id;
    if (!vid) {
      Alert.alert('Vehicle Required', 'Please register a vehicle in Account tab first.');
      return;
    }

    try {
      setIsSubmittingReservation(true);
      await reservationApi.createReservation({
        station_id: reserveStation.id,
        vehicle_id: vid,
        scheduled_time: new Date(Date.now() + selectedTimeOffsetMinutes * 60000).toISOString(),
        notes: reservationNotes.trim() || undefined,
      });

      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['myReservations'] });
      queryClient.invalidateQueries({ queryKey: ['myReservationsActivity'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['stations'] });
      queryClient.invalidateQueries({ queryKey: ['stationsList'] });

      Alert.alert(
        'Slot Booked!',
        `EV station slot at ${reserveStation.name} reserved for arrival in ${selectedTimeOffsetMinutes} min.`,
        [{ text: 'Done', onPress: () => setReserveStation(null) }]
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

  const distanceToActiveKm = activeStation
    ? calculateDistanceKm(
        userLocation.latitude,
        userLocation.longitude,
        activeStation.latitude,
        activeStation.longitude
      )
    : 2.4;
  const driveTimeMinutes = Math.max(4, Math.round(distanceToActiveKm * 2.2));

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* ── Top Header & Controls ── */}
      <View style={styles.headerSection}>
        <View style={styles.titleRow}>
          <View>
            <Text style={styles.screenTitle}>Sonitpur EV Stations</Text>
            <Text style={styles.screenSub}>{filteredStations.length} charging hubs active in Assam</Text>
          </View>
          <View style={styles.modeSwitchWrap}>
            <TouchableOpacity
              style={[styles.modeBtn, viewMode === 'MAP' && styles.modeBtnActive]}
              onPress={() => setViewMode('MAP')}
            >
              <Ionicons name="map" size={15} color={viewMode === 'MAP' ? '#0F172A' : '#64748B'} />
              <Text style={[styles.modeText, viewMode === 'MAP' && styles.modeTextActive]}>Map</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.modeBtn, viewMode === 'LIST' && styles.modeBtnActive]}
              onPress={() => setViewMode('LIST')}
            >
              <Ionicons name="list" size={15} color={viewMode === 'LIST' ? '#0F172A' : '#64748B'} />
              <Text style={[styles.modeText, viewMode === 'LIST' && styles.modeTextActive]}>List</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Search Input */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color="#16A34A" style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search Sonitpur station, area, or operator..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>

        {/* City / Town Filter Pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.cityRow}>
          {cities.map((city) => {
            const active = selectedCity === city;
            return (
              <TouchableOpacity
                key={city}
                style={[styles.cityPill, active && styles.cityPillActive]}
                onPress={() => setSelectedCity(city)}
              >
                <Text style={[styles.cityPillText, active && styles.cityPillTextActive]}>{city}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* ── Network Error Banner (if backend unreachable) ── */}
      {isError && (
        <TouchableOpacity style={styles.errorBanner} onPress={() => { refetch(); }} activeOpacity={0.8}>
          <Ionicons name="cloud-offline-outline" size={18} color="#B91C1C" />
          <Text style={styles.errorBannerText}>
            Cannot reach EV server. Make sure backend runs on port 8000 (Tap to retry).
          </Text>
        </TouchableOpacity>
      )}

      {/* ── MAP VIEW vs LIST VIEW ── */}
      {viewMode === 'MAP' ? (
        <ScrollView
          contentContainerStyle={styles.mapContainer}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} tintColor="#16A34A" colors={['#16A34A']} />
          }
        >
          <InteractiveMap
            stations={filteredStations}
            activeStationId={activeStation?.id ?? null}
            userLocation={userLocation}
            onSelectStation={(st) => setActiveStationId(st.id)}
            width={SCREEN_WIDTH - 32}
            height={340}
          />

          {activeStation ? (
            <View style={styles.selectedCard}>
              <View style={styles.cardTop}>
                <View style={{ flex: 1, marginRight: 10 }}>
                  <Text style={styles.stationTitle}>{activeStation.name}</Text>
                  <Text style={styles.stationAddress}>
                    {activeStation.address}, {activeStation.city}
                  </Text>
                </View>
                <View style={styles.distBadge}>
                  <Text style={styles.distText}>
                    {distanceToActiveKm} km • {driveTimeMinutes} min
                  </Text>
                </View>
              </View>

              <View style={styles.statsStrip}>
                <View style={styles.statCell}>
                  <Text style={[styles.statNum, { color: '#16A34A' }]}>{activeStation.available_batteries}</Text>
                  <Text style={styles.statLbl}>Available</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statCell}>
                  <Text style={[styles.statNum, { color: '#2563EB' }]}>{activeStation.charging_batteries}</Text>
                  <Text style={styles.statLbl}>Charging</Text>
                </View>
                <View style={styles.statDivider} />
                <View style={styles.statCell}>
                  <Text style={styles.statNum}>{activeStation.total_slots}</Text>
                  <Text style={styles.statLbl}>Total Bays</Text>
                </View>
              </View>

              <View style={styles.actionRow}>
                <TouchableOpacity style={styles.dirBtn} onPress={() => openDirections(activeStation)}>
                  <Ionicons name="navigate-outline" size={16} color="#0F172A" />
                  <Text style={styles.dirBtnText}>Directions</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.bookBtn} onPress={() => handleOpenReserve(activeStation)}>
                  <Ionicons name="flash" size={16} color="#0F172A" />
                  <Text style={styles.bookBtnText}>Book Slot</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} tintColor="#16A34A" colors={['#16A34A']} />
          }
        >
          {isLoading ? (
            <View>
              <SkeletonLoader height={150} borderRadiusValue={20} style={{ marginBottom: 14 }} />
              <SkeletonLoader height={150} borderRadiusValue={20} style={{ marginBottom: 14 }} />
            </View>
          ) : filteredStations.length > 0 ? (
            filteredStations.map((station) => {
              const dist = calculateDistanceKm(
                userLocation.latitude,
                userLocation.longitude,
                station.latitude,
                station.longitude
              );
              return (
                <View key={station.id} style={styles.listCard}>
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <Text style={styles.stationTitle}>{station.name}</Text>
                      <Text style={styles.stationAddress}>
                        {station.address}, {station.city} • {dist} km away
                      </Text>
                      {station.operator_name ? (
                        <Text style={styles.operatorText}>Operator: {station.operator_name}</Text>
                      ) : null}
                    </View>
                    <View style={styles.activeBadge}>
                      <View style={styles.activeDot} />
                      <Text style={styles.activeBadgeText}>{station.status}</Text>
                    </View>
                  </View>

                  <View style={styles.statsStrip}>
                    <View style={styles.statCell}>
                      <Text style={[styles.statNum, { color: '#16A34A' }]}>{station.available_batteries}</Text>
                      <Text style={styles.statLbl}>Available</Text>
                    </View>
                    <View style={styles.statDivider} />
                    <View style={styles.statCell}>
                      <Text style={[styles.statNum, { color: '#2563EB' }]}>{station.charging_batteries}</Text>
                      <Text style={styles.statLbl}>Charging</Text>
                    </View>
                    <View style={styles.statDivider} />
                    <View style={styles.statCell}>
                      <Text style={styles.statNum}>{station.total_slots}</Text>
                      <Text style={styles.statLbl}>Total Bays</Text>
                    </View>
                  </View>

                  <View style={styles.actionRow}>
                    <TouchableOpacity style={styles.dirBtn} onPress={() => openDirections(station)}>
                      <Ionicons name="navigate-outline" size={16} color="#0F172A" />
                      <Text style={styles.dirBtnText}>Directions</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.bookBtn} onPress={() => handleOpenReserve(station)}>
                      <Ionicons name="flash" size={16} color="#0F172A" />
                      <Text style={styles.bookBtnText}>Book Slot</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          ) : (
            <View style={styles.emptyBox}>
              <Ionicons name="search-outline" size={34} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No Stations Found</Text>
              <Text style={styles.emptySub}>Try clearing your filter or searching Tezpur / Balipara / Bihaguri.</Text>
            </View>
          )}
        </ScrollView>
      )}

      {/* ── Reservation Modal ── */}
      <Modal visible={!!reserveStation} animationType="slide" transparent onRequestClose={() => setReserveStation(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Book EV Charging Slot</Text>
              <TouchableOpacity onPress={() => setReserveStation(null)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            {reserveStation && (
              <>
                <Text style={styles.modalStationName}>{reserveStation.name}</Text>
                <Text style={styles.modalStationSub}>
                  {reserveStation.address}, {reserveStation.city} • {reserveStation.available_batteries} ready
                </Text>

                <Text style={styles.modalLabel}>Select Your EV</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
                  {vehicles.map((v) => {
                    const active = (selectedVehicleId || vehicles[0]?.id) === v.id;
                    return (
                      <TouchableOpacity
                        key={v.id}
                        style={[styles.chipOption, active && styles.chipOptionActive]}
                        onPress={() => setSelectedVehicleId(v.id)}
                      >
                        <Text style={[styles.chipOptionText, active && styles.chipOptionTextActive]}>
                          {v.make} {v.model} ({v.license_plate})
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                <Text style={styles.modalLabel}>Arrival Window</Text>
                <View style={styles.timeRow}>
                  {[15, 30, 60].map((mins) => {
                    const active = selectedTimeOffsetMinutes === mins;
                    return (
                      <TouchableOpacity
                        key={mins}
                        style={[styles.timeChip, active && styles.timeChipActive]}
                        onPress={() => setSelectedTimeOffsetMinutes(mins)}
                      >
                        <Text style={[styles.timeChipText, active && styles.timeChipTextActive]}>In {mins} min</Text>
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
                  style={styles.confirmBtn}
                  onPress={handleConfirmReservation}
                  disabled={isSubmittingReservation}
                >
                  {isSubmittingReservation ? (
                    <ActivityIndicator color="#0F172A" />
                  ) : (
                    <Text style={styles.confirmBtnText}>Confirm EV Slot Booking</Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F5F7F6' },
  headerSection: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  screenTitle: { fontSize: 20, fontWeight: '900', color: '#0F172A', letterSpacing: -0.4 },
  screenSub: { fontSize: 12, color: '#64748B', fontWeight: '600', marginTop: 1 },
  modeSwitchWrap: { flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: 12, padding: 3, gap: 2 },
  modeBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 10 },
  modeBtnActive: { backgroundColor: '#84CC16' },
  modeText: { fontSize: 12.5, fontWeight: '700', color: '#64748B' },
  modeTextActive: { color: '#0F172A' },

  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  searchInput: { flex: 1, fontSize: 13.5, color: '#0F172A', fontWeight: '500' },
  errorBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#FECACA' },
  errorBannerText: { flex: 1, fontSize: 12.5, fontWeight: '700', color: '#991B1B' },

  cityRow: { gap: 8, paddingBottom: 2 },
  cityPill: { paddingHorizontal: 13, paddingVertical: 6, borderRadius: 999, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0' },
  cityPillActive: { backgroundColor: '#16A34A', borderColor: '#16A34A' },
  cityPillText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  cityPillTextActive: { color: '#FFFFFF' },

  mapContainer: { padding: 16, paddingBottom: 28, gap: 14 },
  listContainer: { padding: 16, paddingBottom: 28, gap: 14 },

  selectedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  stationTitle: { fontSize: 15.5, fontWeight: '800', color: '#0F172A' },
  stationAddress: { fontSize: 12.5, color: '#64748B', marginTop: 2 },
  operatorText: { fontSize: 12, color: '#15803D', fontWeight: '600', marginTop: 4 },
  distBadge: { backgroundColor: '#DCFCE7', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  distText: { fontSize: 11, fontWeight: '800', color: '#15803D' },
  activeBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#DCFCE7', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  activeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#16A34A' },
  activeBadgeText: { fontSize: 10.5, fontWeight: '800', color: '#15803D' },

  statsStrip: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingVertical: 10,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statCell: { flex: 1, alignItems: 'center' },
  statNum: { fontSize: 18, fontWeight: '900', color: '#0F172A' },
  statLbl: { fontSize: 11, fontWeight: '600', color: '#64748B', marginTop: 1 },
  statDivider: { width: 1, backgroundColor: '#E2E8F0' },

  actionRow: { flexDirection: 'row', gap: 10 },
  dirBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  dirBtnText: { fontSize: 13.5, fontWeight: '700', color: '#0F172A' },
  bookBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#84CC16',
  },
  bookBtnText: { fontSize: 13.5, fontWeight: '800', color: '#0F172A' },

  emptyBox: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginTop: 10 },
  emptySub: { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 4 },

  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 22, paddingBottom: 32 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  modalStationName: { fontSize: 16, fontWeight: '700', color: '#16A34A', marginBottom: 4 },
  modalStationSub: { fontSize: 13, color: '#64748B', marginBottom: 16 },
  modalLabel: { fontSize: 12.5, fontWeight: '700', color: '#334155', marginBottom: 8 },
  chipOption: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', marginRight: 8, backgroundColor: '#F8FAFC' },
  chipOptionActive: { borderColor: '#16A34A', backgroundColor: '#DCFCE7' },
  chipOptionText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  chipOptionTextActive: { color: '#15803D', fontWeight: '700' },
  timeRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  timeChip: { flex: 1, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center', backgroundColor: '#F8FAFC' },
  timeChipActive: { borderColor: '#16A34A', backgroundColor: '#DCFCE7' },
  timeChipText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  timeChipTextActive: { color: '#15803D' },
  notesInput: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, fontSize: 13.5, color: '#0F172A', marginBottom: 16 },
  confirmBtn: { backgroundColor: '#84CC16', height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  confirmBtnText: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
});
