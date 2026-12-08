/**
 * BaaS Customer Mobile — Home Overview Tab
 * Designed for clarity, clean visual hierarchy, and first-time user ease:
 * - Top Search Bar (replaces car model/name) to search Sonitpur EV Charging & Swap Stations
 * - Clean EV Battery Status Card (SOC%, SOH%, Range)
 * - 3 Core Service Modes: Delivery (Breakdown / Disaster), Lease, Pay Per Use
 * - Nearest Sonitpur EV Charging Station Card + Interactive Map shortcut
 * - Recent Activity & Active Delivery Status
 */
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Image,
  Linking,
  Platform,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '../../src/context/AuthContext';
import { useDashboardData } from '../../src/hooks/useDashboard';
import {
  customerApi,
  reservationApi,
  subscriptionApi,
  serviceRequestApi,
} from '../../src/services/api';
import { DeliveryType, Station } from '../../src/types/api';

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const {
    battery,
    subscription,
    stations,
    reservations,
    swaps,
    isRefreshing,
    refetchAll,
  } = useDashboardData();

  const { data: vehicles = [] } = useQuery({
    queryKey: ['myVehicles'],
    queryFn: () => customerApi.listVehicles(),
    staleTime: 30000,
  });

  const { data: plans = [] } = useQuery({
    queryKey: ['subscriptionPlans'],
    queryFn: () => subscriptionApi.listPlans(),
    staleTime: 60000,
  });

  const { data: myDeliveries = [], refetch: refetchDeliveries } = useQuery({
    queryKey: ['myServiceRequests'],
    queryFn: () => serviceRequestApi.listMy(),
    staleTime: 15000,
  });

  // Search bar state (replaces car model/name at top)
  const [searchQuery, setSearchQuery] = useState('');

  // Booking modal state
  const [reserveStation, setReserveStation] = useState<Station | null>(null);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [selectedTimeOffsetMinutes, setSelectedTimeOffsetMinutes] = useState<number>(15);
  const [isPayPerUseMode, setIsPayPerUseMode] = useState<boolean>(false);
  const [isSubmittingReservation, setIsSubmittingReservation] = useState<boolean>(false);

  // Delivery modal state (Breakdown / Disaster)
  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('BREAKDOWN');
  const [deliveryAddress, setDeliveryAddress] = useState('Tezpur University Gate, Napaam, Sonitpur');
  const [deliveryPhone, setDeliveryPhone] = useState(user?.phone || '+919876543210');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [isSubmittingDelivery, setIsSubmittingDelivery] = useState(false);

  // Lease modal state
  const [showLeaseModal, setShowLeaseModal] = useState(false);
  const [subscribingPlanId, setSubscribingPlanId] = useState<number | null>(null);

  // Pay-Per-Use modal state
  const [showPayPerUseModal, setShowPayPerUseModal] = useState(false);

  const currentVehicle = vehicles[0] || null;
  const socVal = Math.round(battery?.soc ?? 78);
  const sohVal = Math.round(battery?.soh ?? 94);
  const energyKwh = (battery?.capacity_kwh ?? currentVehicle?.battery_capacity_kwh ?? 2.9).toFixed(1);
  const estRangeKm = Math.round((socVal / 100) * 90) || 64;

  const matchingStations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return stations.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        (s.operator_name && s.operator_name.toLowerCase().includes(q))
    );
  }, [stations, searchQuery]);

  const nearestStation: Station | null = stations[0] || null;
  const activeBooking = reservations.find(
    (r) => r.status === 'CONFIRMED' || r.status === 'CHECKED_IN' || r.status === 'PENDING'
  );
  const activeDelivery = myDeliveries.find((d) => d.status === 'PENDING' || d.status === 'DISPATCHED');
  const leasePlans = plans.filter((p) => p.billing_cycle !== 'PAY_PER_SWAP');
  const latestSwap = swaps[0];

  const handleCancelActiveBooking = async (bookingId: number) => {
    try {
      await reservationApi.cancelReservation(bookingId);
      queryClient.invalidateQueries({ queryKey: ['myReservations'] });
      queryClient.invalidateQueries({ queryKey: ['myReservationsActivity'] });
      queryClient.invalidateQueries({ queryKey: ['stations'] });
      queryClient.invalidateQueries({ queryKey: ['stationsList'] });
      Alert.alert('Booking Cancelled', 'Your slot has been released.');
    } catch (err: any) {
      Alert.alert('Cancel Failed', err?.response?.data?.detail || 'Could not cancel booking.');
    }
  };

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

  const handleOpenReserve = (station: Station, payPerUse = false) => {
    setIsPayPerUseMode(payPerUse);
    setReserveStation(station);
    if (vehicles.length > 0 && !selectedVehicleId) {
      setSelectedVehicleId(vehicles[0].id);
    }
  };

  const handleConfirmReservation = async () => {
    if (!reserveStation) return;
    const vid = selectedVehicleId || vehicles[0]?.id;
    if (!vid) {
      Alert.alert('Vehicle Required', 'Please add a vehicle in Account tab before booking.');
      return;
    }

    try {
      setIsSubmittingReservation(true);
      const created = await reservationApi.createReservation({
        station_id: reserveStation.id,
        vehicle_id: vid,
        scheduled_time: new Date(Date.now() + selectedTimeOffsetMinutes * 60000).toISOString(),
        notes: isPayPerUseMode ? 'Pay-Per-Use Charging/Swap Session' : undefined,
      });

      if (isPayPerUseMode && created.price_amount > 0) {
        try {
          await subscriptionApi.payPerSwap(created.id);
        } catch {
          // Reservation stays confirmed even if simulated payment skipped
        }
      }

      queryClient.invalidateQueries({ queryKey: ['myReservations'] });
      queryClient.invalidateQueries({ queryKey: ['myReservationsActivity'] });
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['stations'] });
      queryClient.invalidateQueries({ queryKey: ['stationsList'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      Alert.alert(
        isPayPerUseMode ? 'Pay-Per-Use Booked!' : 'EV Slot Reserved!',
        `Slot held at ${reserveStation.name} (${selectedTimeOffsetMinutes} min arrival window).`,
        [{ text: 'Done', onPress: () => setReserveStation(null) }]
      );
    } catch (err: any) {
      Alert.alert('Booking Failed', err?.response?.data?.detail || 'Unable to book slot.');
    } finally {
      setIsSubmittingReservation(false);
    }
  };

  const handleSubmitDelivery = async () => {
    if (!deliveryAddress.trim()) {
      Alert.alert('Location Required', 'Enter your landmark or breakdown location in Sonitpur.');
      return;
    }
    try {
      setIsSubmittingDelivery(true);
      const created = await serviceRequestApi.create({
        vehicle_id: currentVehicle?.id,
        station_id: nearestStation?.id,
        request_type: deliveryType,
        location_address: deliveryAddress.trim(),
        contact_phone: deliveryPhone.trim() || undefined,
        notes: deliveryNotes.trim() || undefined,
      });
      await refetchDeliveries();
      setShowDeliveryModal(false);
      setDeliveryNotes('');
      Alert.alert(
        'Emergency Van Requested!',
        `${deliveryType === 'DISASTER_EMERGENCY' ? 'Priority Disaster Relief' : 'Breakdown'} unit dispatched from ${created.station_name || 'nearest Sonitpur hub'} (ETA ~${created.estimated_eta_minutes} min).`
      );
    } catch (err: any) {
      Alert.alert('Request Failed', err?.response?.data?.detail || 'Could not submit delivery request.');
    } finally {
      setIsSubmittingDelivery(false);
    }
  };

  const handleSubscribeLease = async (planId: number, planName: string) => {
    try {
      setSubscribingPlanId(planId);
      await subscriptionApi.subscribe({ plan_id: planId });
      await refetchAll();
      queryClient.invalidateQueries({ queryKey: ['mySubscription'] });
      setShowLeaseModal(false);
      Alert.alert('Lease Activated', `You are now subscribed to ${planName}.`);
    } catch (err: any) {
      Alert.alert('Lease Activation Failed', err?.response?.data?.detail || 'Could not activate lease plan.');
    } finally {
      setSubscribingPlanId(null);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              refetchAll();
              refetchDeliveries();
            }}
            tintColor="#16A34A"
            colors={['#16A34A']}
          />
        }
      >
        {/* ── 1. Top Search Bar (replaces car model/name) + Bell ────────── */}
        <View style={styles.topSearchHeader}>
          <View style={styles.searchBarBox}>
            <Ionicons name="search" size={18} color="#16A34A" style={{ marginRight: 8 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search EV charging or swap stations..."
              placeholderTextColor="#64748B"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} activeOpacity={0.7}>
                <Ionicons name="close-circle" size={18} color="#94A3B8" />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={styles.bellBtn}
            onPress={() => router.push('/(tabs)/activity')}
            activeOpacity={0.75}
          >
            <Ionicons name="notifications-outline" size={21} color="#0F172A" />
            <View style={styles.redDot} />
          </TouchableOpacity>
        </View>

        {/* Live Search Results Dropdown when typing on Home */}
        {searchQuery.trim().length > 0 && (
          <View style={styles.searchResultsCard}>
            <View style={styles.searchResultsHead}>
              <Text style={styles.searchResultsTitle}>
                Matching Sonitpur EV Stations ({matchingStations.length})
              </Text>
              <TouchableOpacity onPress={() => router.push('/(tabs)/stations')}>
                <Text style={styles.linkText}>Open Map</Text>
              </TouchableOpacity>
            </View>
            {matchingStations.length > 0 ? (
              matchingStations.slice(0, 4).map((st) => (
                <TouchableOpacity
                  key={st.id}
                  style={styles.searchResultRow}
                  onPress={() => handleOpenReserve(st, false)}
                  activeOpacity={0.8}
                >
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.searchResultName} numberOfLines={1}>
                      {st.name}
                    </Text>
                    <Text style={styles.searchResultSub} numberOfLines={1}>
                      {st.address}, {st.city} • {st.available_batteries} ready
                    </Text>
                  </View>
                  <View style={styles.miniBookBtn}>
                    <Text style={styles.miniBookText}>Book</Text>
                  </View>
                </TouchableOpacity>
              ))
            ) : (
              <Text style={styles.emptySearchText}>
                No station matched "{searchQuery}". Try Tezpur, Dekargaon, Bihaguri, or Balipara.
              </Text>
            )}
          </View>
        )}

        {/* Active Booking Banner (from User or Operator) */}
        {activeBooking && (
          <View style={styles.activeBookingBanner}>
            <View style={styles.bookingBadgeIcon}>
              <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.bookingBannerTitle}>
                Active Booking #{activeBooking.id} • {activeBooking.status.replace(/_/g, ' ')}
              </Text>
              <Text style={styles.bookingBannerSub} numberOfLines={1}>
                {activeBooking.station_name || `Station #${activeBooking.station_id}`} • {activeBooking.vehicle_license_plate || 'EV'}
              </Text>
            </View>
            {activeBooking.status !== 'CHECKED_IN' && (
              <TouchableOpacity
                style={styles.bookingCancelBtn}
                onPress={() => handleCancelActiveBooking(activeBooking.id)}
              >
                <Text style={styles.bookingCancelText}>Cancel</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Active Emergency Delivery Status Banner (if any) */}
        {activeDelivery && (
          <View style={styles.activeDeliveryBanner}>
            <View style={styles.deliveryPulseBadge}>
              <Ionicons name="warning" size={16} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.deliveryBannerTitle}>
                {activeDelivery.request_type === 'DISASTER_EMERGENCY' ? 'Disaster Relief' : 'Breakdown'} Delivery • {activeDelivery.status}
              </Text>
              <Text style={styles.deliveryBannerSub} numberOfLines={1}>
                {activeDelivery.location_address} • ETA ~{activeDelivery.estimated_eta_minutes} min
              </Text>
            </View>
          </View>
        )}

        {/* ── 2. Clean EV Battery Hero Card ────────────────────────────── */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.regionChip}>
              <Ionicons name="location" size={13} color="#16A34A" />
              <Text style={styles.regionChipText}>Sonitpur District, Assam</Text>
            </View>
            <TouchableOpacity
              style={styles.healthChip}
              onPress={() => router.push('/(tabs)/battery')}
              activeOpacity={0.75}
            >
              <Ionicons name="shield-checkmark" size={13} color="#15803D" />
              <Text style={styles.healthChipText}>Health {sohVal}%</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.heroBodyRow}>
            <View style={styles.heroMetricsCol}>
              <Text style={styles.heroSocNumber}>{socVal}%</Text>
              <Text style={styles.heroSocLabel}>Current EV Charge</Text>

              <View style={styles.socProgressTrack}>
                <View style={[styles.socProgressFill, { width: `${Math.min(100, Math.max(8, socVal))}%` }]} />
              </View>

              <View style={styles.heroMiniStats}>
                <View style={styles.miniStatItem}>
                  <Ionicons name="speedometer-outline" size={15} color="#16A34A" />
                  <Text style={styles.miniStatText}>{estRangeKm} km range</Text>
                </View>
                <View style={styles.miniStatItem}>
                  <Ionicons name="flash-outline" size={15} color="#16A34A" />
                  <Text style={styles.miniStatText}>{energyKwh} kWh</Text>
                </View>
              </View>
            </View>

            <Image
              source={require('../../assets/car.png')}
              style={styles.carHeroImage}
              resizeMode="contain"
            />
          </View>
        </View>

        {/* ── 3. Service Modes (Delivery, Lease, Pay Per Use) ──────────── */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>EV Power Services</Text>
          <Text style={styles.sectionHint}>Choose how you want to charge</Text>
        </View>

        <View style={styles.serviceGrid}>
          {/* Mode 1: Delivery (Breakdown / Disaster) */}
          <TouchableOpacity
            style={[styles.serviceCard, styles.serviceDelivery]}
            onPress={() => setShowDeliveryModal(true)}
            activeOpacity={0.85}
          >
            <View style={[styles.serviceIconCircle, { backgroundColor: '#FEE2E2' }]}>
              <MaterialCommunityIcons name="truck-fast-outline" size={22} color="#DC2626" />
            </View>
            <Text style={styles.serviceTitle}>Delivery</Text>
            <Text style={styles.serviceSub}>Breakdown / Disaster Help</Text>
          </TouchableOpacity>

          {/* Mode 2: Lease */}
          <TouchableOpacity
            style={[styles.serviceCard, styles.serviceLease]}
            onPress={() => setShowLeaseModal(true)}
            activeOpacity={0.85}
          >
            <View style={[styles.serviceIconCircle, { backgroundColor: '#DCFCE7' }]}>
              <Ionicons name="calendar-outline" size={21} color="#16A34A" />
            </View>
            <Text style={styles.serviceTitle}>Lease</Text>
            <Text style={styles.serviceSub}>
              {subscription?.is_active ? subscription.plan_name : 'Monthly / Annual Plans'}
            </Text>
          </TouchableOpacity>

          {/* Mode 3: Pay Per Use */}
          <TouchableOpacity
            style={[styles.serviceCard, styles.servicePayUse]}
            onPress={() => setShowPayPerUseModal(true)}
            activeOpacity={0.85}
          >
            <View style={[styles.serviceIconCircle, { backgroundColor: '#DBEAFE' }]}>
              <Ionicons name="card-outline" size={21} color="#2563EB" />
            </View>
            <Text style={styles.serviceTitle}>Pay Per Use</Text>
            <Text style={styles.serviceSub}>₹80 / Session Instant</Text>
          </TouchableOpacity>
        </View>

        {/* ── 4. Nearest Sonitpur EV Charging Station ──────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Nearest EV Station</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/stations')} activeOpacity={0.75}>
            <Text style={styles.linkText}>Open Live Map →</Text>
          </TouchableOpacity>
        </View>

        {nearestStation ? (
          <View style={styles.stationCard}>
            <View style={styles.stationTopRow}>
              <View style={{ flex: 1, marginRight: 10 }}>
                <Text style={styles.stationName} numberOfLines={1}>
                  {nearestStation.name}
                </Text>
                <Text style={styles.stationAddress} numberOfLines={1}>
                  {nearestStation.address}, {nearestStation.city}
                </Text>
              </View>
              <View style={styles.readyPill}>
                <View style={styles.readyDot} />
                <Text style={styles.readyPillText}>
                  {nearestStation.available_batteries} Ready
                </Text>
              </View>
            </View>

            <View style={styles.stationMetaRow}>
              <Text style={styles.stationMetaText}>
                {nearestStation.charging_batteries} Charging • {nearestStation.total_slots} Total Bays
              </Text>
              {nearestStation.operator_name ? (
                <Text style={styles.stationMetaText}>Operator: {nearestStation.operator_name}</Text>
              ) : null}
            </View>

            <View style={styles.stationBtnRow}>
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={() => openDirections(nearestStation)}
                activeOpacity={0.8}
              >
                <Ionicons name="navigate-outline" size={16} color="#0F172A" />
                <Text style={styles.outlineBtnText}>Directions</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => handleOpenReserve(nearestStation, false)}
                activeOpacity={0.85}
              >
                <Ionicons name="flash" size={16} color="#0F172A" />
                <Text style={styles.primaryBtnText}>Book EV Slot</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* ── 5. Recent Activity ───────────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Activity</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/activity')} activeOpacity={0.75}>
            <Text style={styles.linkText}>See All →</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.activityRowCard}
          onPress={() => router.push('/(tabs)/activity')}
          activeOpacity={0.8}
        >
          <Ionicons name="time-outline" size={20} color="#16A34A" />
          <Text style={styles.activityRowText} numberOfLines={1}>
            {latestSwap
              ? `Last session at ${latestSwap.station_name || 'EV Hub'} • ${latestSwap.battery_given_soc ?? 100}% SOC`
              : 'Tap to view your bookings, deliveries & receipts'}
          </Text>
          <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
        </TouchableOpacity>
      </ScrollView>

      {/* ── MODAL 1: BOOK EV STATION / PAY PER USE ───────────────────── */}
      <Modal
        visible={!!reserveStation}
        animationType="slide"
        transparent
        onRequestClose={() => setReserveStation(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>
                {isPayPerUseMode ? 'Pay-Per-Use Booking' : 'Book EV Station Slot'}
              </Text>
              <TouchableOpacity onPress={() => setReserveStation(null)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            {reserveStation && (
              <>
                <Text style={styles.modalStationName}>{reserveStation.name}</Text>
                <Text style={styles.modalStationSub}>
                  {reserveStation.address}, {reserveStation.city} • {reserveStation.available_batteries} chargers/packs ready
                </Text>

                <Text style={styles.modalLabel}>Select Vehicle</Text>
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
                        <Text style={[styles.timeChipText, active && styles.timeChipTextActive]}>
                          In {mins} min
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TouchableOpacity
                  style={styles.modalPrimaryBtn}
                  onPress={handleConfirmReservation}
                  disabled={isSubmittingReservation}
                >
                  {isSubmittingReservation ? (
                    <ActivityIndicator color="#0F172A" />
                  ) : (
                    <Text style={styles.modalPrimaryBtnText}>
                      {isPayPerUseMode ? 'Confirm & Pay ₹80' : 'Confirm Slot Booking'}
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* ── MODAL 2: EMERGENCY DELIVERY (BREAKDOWN / DISASTER) ───────── */}
      <Modal
        visible={showDeliveryModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowDeliveryModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Emergency Mobile Delivery</Text>
              <TouchableOpacity onPress={() => setShowDeliveryModal(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalStationSub}>
              Request a mobile EV charger / charged battery van anywhere in Sonitpur District.
            </Text>

            <Text style={styles.modalLabel}>Emergency Type</Text>
            <View style={styles.timeRow}>
              <TouchableOpacity
                style={[styles.timeChip, deliveryType === 'BREAKDOWN' && styles.dangerChipActive]}
                onPress={() => setDeliveryType('BREAKDOWN')}
              >
                <Text style={[styles.timeChipText, deliveryType === 'BREAKDOWN' && styles.dangerChipText]}>
                  Car Breakdown (₹149)
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.timeChip, deliveryType === 'DISASTER_EMERGENCY' && styles.dangerChipActive]}
                onPress={() => setDeliveryType('DISASTER_EMERGENCY')}
              >
                <Text style={[styles.timeChipText, deliveryType === 'DISASTER_EMERGENCY' && styles.dangerChipText]}>
                  Disaster Relief (Free)
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.modalLabel}>Your Current Location / Landmark</Text>
            <TextInput
              style={styles.modalInput}
              value={deliveryAddress}
              onChangeText={setDeliveryAddress}
              placeholder="e.g., Mission Chariali, Tezpur, Sonitpur"
              placeholderTextColor="#94A3B8"
            />

            <Text style={styles.modalLabel}>Contact Phone</Text>
            <TextInput
              style={styles.modalInput}
              value={deliveryPhone}
              onChangeText={setDeliveryPhone}
              keyboardType="phone-pad"
              placeholder="+91..."
              placeholderTextColor="#94A3B8"
            />

            <Text style={styles.modalLabel}>Notes (Optional)</Text>
            <TextInput
              style={styles.modalInput}
              value={deliveryNotes}
              onChangeText={setDeliveryNotes}
              placeholder="e.g., Flood water near road / 4% battery left"
              placeholderTextColor="#94A3B8"
            />

            <TouchableOpacity
              style={[styles.modalPrimaryBtn, { backgroundColor: '#DC2626' }]}
              onPress={handleSubmitDelivery}
              disabled={isSubmittingDelivery}
            >
              {isSubmittingDelivery ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={[styles.modalPrimaryBtnText, { color: '#FFFFFF' }]}>
                  Dispatch Emergency Unit
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── MODAL 3: LEASE PLANS ─────────────────────────────────────── */}
      <Modal
        visible={showLeaseModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowLeaseModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Battery Lease Plans</Text>
              <TouchableOpacity onPress={() => setShowLeaseModal(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalStationSub}>
              Flexible monthly and annual battery lease subscriptions across all Sonitpur EV hubs.
            </Text>

            <ScrollView style={{ maxHeight: 340 }}>
              {leasePlans.map((plan) => {
                const isCurrent = subscription?.is_active && subscription.plan_id === plan.id;
                return (
                  <View key={plan.id} style={styles.leasePlanCard}>
                    <View style={{ flex: 1, marginRight: 12 }}>
                      <Text style={styles.leasePlanName}>{plan.name}</Text>
                      <Text style={styles.leasePlanDesc}>{plan.description}</Text>
                      <Text style={styles.leasePlanPrice}>
                        ₹{plan.price_inr} / {plan.billing_cycle.toLowerCase()}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.leaseActionBtn, isCurrent && { backgroundColor: '#DCFCE7' }]}
                      disabled={isCurrent || subscribingPlanId === plan.id}
                      onPress={() => handleSubscribeLease(plan.id, plan.name)}
                    >
                      {subscribingPlanId === plan.id ? (
                        <ActivityIndicator size="small" color="#0F172A" />
                      ) : (
                        <Text style={[styles.leaseActionText, isCurrent && { color: '#15803D' }]}>
                          {isCurrent ? 'Active' : 'Choose'}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── MODAL 4: PAY PER USE STATION PICKER ──────────────────────── */}
      <Modal
        visible={showPayPerUseModal}
        animationType="slide"
        transparent
        onRequestClose={() => setShowPayPerUseModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Pay Per Use — Sonitpur Stations</Text>
              <TouchableOpacity onPress={() => setShowPayPerUseModal(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalStationSub}>
              No monthly commitment. Pay ₹80 per charging/swap session at any station below.
            </Text>

            <ScrollView style={{ maxHeight: 340 }}>
              {stations.map((st) => (
                <TouchableOpacity
                  key={st.id}
                  style={styles.leasePlanCard}
                  onPress={() => {
                    setShowPayPerUseModal(false);
                    handleOpenReserve(st, true);
                  }}
                >
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.leasePlanName}>{st.name}</Text>
                    <Text style={styles.leasePlanDesc}>
                      {st.address}, {st.city} • {st.available_batteries} ready
                    </Text>
                  </View>
                  <View style={styles.leaseActionBtn}>
                    <Text style={styles.leaseActionText}>₹80 Book</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F5F7F6' },
  scrollContent: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 28 },

  topSearchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  searchBarBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 48,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  searchInput: { flex: 1, fontSize: 14, fontWeight: '500', color: '#0F172A' },
  bellBtn: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  redDot: {
    position: 'absolute',
    top: 12,
    right: 13,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },

  searchResultsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#D1FAE5',
  },
  searchResultsHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  searchResultsTitle: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  searchResultName: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  searchResultSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  miniBookBtn: {
    backgroundColor: '#84CC16',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  miniBookText: { fontSize: 12, fontWeight: '800', color: '#0F172A' },
  emptySearchText: { fontSize: 12.5, color: '#64748B', paddingVertical: 8 },

  activeDeliveryBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 16,
  },
  activeBookingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 14,
  },
  bookingBadgeIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookingBannerTitle: { fontSize: 13, fontWeight: '800', color: '#14532D' },
  bookingBannerSub: { fontSize: 12, color: '#166534', marginTop: 1 },
  bookingCancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#FEE2E2',
  },
  bookingCancelText: { fontSize: 11.5, fontWeight: '800', color: '#B91C1C' },
  deliveryPulseBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deliveryBannerTitle: { fontSize: 13, fontWeight: '800', color: '#991B1B' },
  deliveryBannerSub: { fontSize: 12, color: '#B91C1C', marginTop: 1 },

  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 18,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  regionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  regionChipText: { fontSize: 12, fontWeight: '700', color: '#15803D' },
  healthChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  healthChipText: { fontSize: 12, fontWeight: '700', color: '#0F172A' },
  heroBodyRow: { flexDirection: 'row', alignItems: 'center' },
  heroMetricsCol: { flex: 1, paddingRight: 8 },
  heroSocNumber: { fontSize: 34, fontWeight: '900', color: '#0F172A', letterSpacing: -1 },
  heroSocLabel: { fontSize: 12.5, fontWeight: '600', color: '#64748B', marginBottom: 10 },
  socProgressTrack: {
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 12,
  },
  socProgressFill: { height: '100%', backgroundColor: '#16A34A', borderRadius: 999 },
  heroMiniStats: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  miniStatItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  miniStatText: { fontSize: 12.5, fontWeight: '700', color: '#334155' },
  carHeroImage: { width: 155, height: 110 },

  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 10,
    marginTop: 4,
  },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  sectionHint: { fontSize: 12, color: '#64748B', fontWeight: '500' },
  linkText: { fontSize: 13, fontWeight: '700', color: '#16A34A' },

  serviceGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 22,
  },
  serviceCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  serviceDelivery: { borderColor: '#FECACA' },
  serviceLease: { borderColor: '#BBF7D0' },
  servicePayUse: { borderColor: '#BFDBFE' },
  serviceIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  serviceTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A', marginBottom: 3 },
  serviceSub: { fontSize: 11, color: '#64748B', fontWeight: '600', lineHeight: 15 },

  stationCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stationTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  stationName: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  stationAddress: { fontSize: 12.5, color: '#64748B', marginTop: 2 },
  readyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  readyDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#16A34A' },
  readyPillText: { fontSize: 11.5, fontWeight: '800', color: '#15803D' },
  stationMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14,
  },
  stationMetaText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  stationBtnRow: { flexDirection: 'row', gap: 10 },
  outlineBtn: {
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
  outlineBtnText: { fontSize: 13.5, fontWeight: '700', color: '#0F172A' },
  primaryBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#84CC16',
  },
  primaryBtnText: { fontSize: 13.5, fontWeight: '800', color: '#0F172A' },

  activityRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  activityRowText: { flex: 1, fontSize: 13, fontWeight: '600', color: '#334155' },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 22,
    paddingBottom: 32,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  modalStationName: { fontSize: 16, fontWeight: '700', color: '#16A34A', marginBottom: 4 },
  modalStationSub: { fontSize: 13, color: '#64748B', marginBottom: 16 },
  modalLabel: { fontSize: 12.5, fontWeight: '700', color: '#334155', marginBottom: 8 },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
    color: '#0F172A',
    marginBottom: 14,
  },
  chipOption: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginRight: 8,
    backgroundColor: '#F8FAFC',
  },
  chipOptionActive: { borderColor: '#16A34A', backgroundColor: '#DCFCE7' },
  chipOptionText: { fontSize: 13, fontWeight: '600', color: '#334155' },
  chipOptionTextActive: { color: '#15803D', fontWeight: '700' },
  timeRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  timeChip: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  timeChipActive: { borderColor: '#16A34A', backgroundColor: '#DCFCE7' },
  timeChipText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  timeChipTextActive: { color: '#15803D' },
  dangerChipActive: { borderColor: '#DC2626', backgroundColor: '#FEE2E2' },
  dangerChipText: { color: '#991B1B' },
  modalPrimaryBtn: {
    backgroundColor: '#84CC16',
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  modalPrimaryBtnText: { fontSize: 15, fontWeight: '800', color: '#0F172A' },

  leasePlanCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    marginBottom: 10,
  },
  leasePlanName: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  leasePlanDesc: { fontSize: 12, color: '#64748B', marginTop: 2 },
  leasePlanPrice: { fontSize: 13.5, fontWeight: '800', color: '#16A34A', marginTop: 4 },
  leaseActionBtn: {
    backgroundColor: '#84CC16',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  leaseActionText: { fontSize: 12.5, fontWeight: '800', color: '#0F172A' },
});
