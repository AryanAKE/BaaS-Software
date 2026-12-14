import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';

import { useAuth } from '../../src/context/AuthContext';
import { useDashboardData } from '../../src/hooks/useDashboard';
import {
  customerApi,
  reservationApi,
  serviceRequestApi,
  subscriptionApi,
} from '../../src/services/api';
import {
  DeliveryType,
  Plan,
  ServiceRequest,
  Station,
  Vehicle,
} from '../../src/types/api';
import {
  StationProfileSheet,
  STATION_THUMBNAIL,
} from '../../src/components/StationProfileSheet';
import {
  sortStationsByDistance,
  useUserLocation,
} from '../../src/utils/location';
import { estimateRangeKm } from '../../src/utils/evSpecs';
import { AnimatedGaugeBar, useSmoothNumber } from '../../src/components/AnimatedTelemetry';

const PALETTE = {
  bg: '#F6F8F7',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  border: '#E2E8F0',
  borderSubtle: '#EEF2F6',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  primary: '#16A34A',
  primaryDark: '#15803D',
  primarySoft: '#F0FDF4',
  primaryBorder: '#BBF7D0',
  amber: '#D97706',
  amberSoft: '#FFFBEB',
  amberBorder: '#FDE68A',
  danger: '#DC2626',
  dangerSoft: '#FEF2F2',
  dangerBorder: '#FECACA',
};

const TIME_OFFSETS = [
  { label: 'In 15 min', minutes: 15 },
  { label: 'In 30 min', minutes: 30 },
  { label: 'In 1 hour', minutes: 60 },
];

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatShortTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HomeScreen() {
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

  const { data: vehicles = [] } = useQuery<Vehicle[]>({
    queryKey: ['myVehicles'],
    queryFn: () => customerApi.listVehicles(),
    staleTime: 30000,
  });

  const { data: plans = [] } = useQuery<Plan[]>({
    queryKey: ['subscriptionPlans'],
    queryFn: () => subscriptionApi.listPlans(),
    staleTime: 60000,
  });

  const { data: myDeliveries = [] } = useQuery<ServiceRequest[]>({
    queryKey: ['myServiceRequests'],
    queryFn: () => serviceRequestApi.listMy(),
    staleTime: 10000,
    refetchInterval: 10000,
  });

  // UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [profileStation, setProfileStation] = useState<Station | null>(null);
  const [reserveStation, setReserveStation] = useState<Station | null>(null);
  const [payPerUseMode, setPayPerUseMode] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [selectedOffsetMin, setSelectedOffsetMin] = useState<number>(15);
  const [bookingNotes, setBookingNotes] = useState('');

  const [showDeliveryModal, setShowDeliveryModal] = useState(false);
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('BREAKDOWN');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryPhone, setDeliveryPhone] = useState(user?.phone || '');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [deliveryStationId, setDeliveryStationId] = useState<number | undefined>(
    undefined
  );

  const [showLeaseModal, setShowLeaseModal] = useState(false);
  const [showPayPerUseModal, setShowPayPerUseModal] = useState(false);

  // Derived data
  const currentVehicle = useMemo(
    () => vehicles.find((v) => v.is_primary) || vehicles[0] || null,
    [vehicles]
  );

  const rawSocVal = Math.round(Number(battery?.soc ?? 78));
  const rawSohVal = Math.round(Number(battery?.soh ?? 95));
  const socVal = Math.round(useSmoothNumber(rawSocVal) ?? rawSocVal);
  const sohVal = Math.round(useSmoothNumber(rawSohVal) ?? rawSohVal);
  const energyKwhNum = Number(
    currentVehicle?.battery_capacity_kwh ?? battery?.capacity_kwh ?? 2.9
  );
  const energyKwh = energyKwhNum.toFixed(1);
  const estRangeKm = Math.max(4, estimateRangeKm(socVal, energyKwhNum));

  const matchingStations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return stations
      .filter((s) =>
        [s.name, s.address, s.city, s.operator_name]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(q))
      )
      .slice(0, 5);
  }, [searchQuery, stations]);

  const { userLocation } = useUserLocation();

  const sortedStations = useMemo(
    () => sortStationsByDistance(stations, userLocation),
    [stations, userLocation]
  );

  const nearestEntry = sortedStations[0] || null;
  const nearestStation = nearestEntry?.station || null;
  const nearestDistanceKm = nearestEntry?.distanceKm ?? null;

  const activeBooking = useMemo(
    () =>
      reservations.find((r) =>
        ['CONFIRMED', 'CHECKED_IN', 'PENDING'].includes(r.status)
      ) || null,
    [reservations]
  );

  const activeDelivery = useMemo(
    () =>
      myDeliveries.find((d) =>
        ['PENDING', 'DISPATCHED'].includes(d.status)
      ) || null,
    [myDeliveries]
  );

  const leasePlans = useMemo(
    () => plans.filter((p) => p.billing_cycle !== 'PAY_PER_SWAP'),
    [plans]
  );

  const recentItem = useMemo(() => {
    if (swaps.length > 0) {
      const s = swaps[0];
      return {
        title: `Swap completed${s.station_name ? ` at ${s.station_name}` : ''}`,
        subtitle: `${formatShortTime(s.swap_completed_at || s.created_at)} • ₹${Math.round(
          Number(s.amount_charged || 0)
        )}`,
        icon: 'swap-horizontal' as const,
      };
    }
    if (reservations.length > 0) {
      const r = reservations[0];
      return {
        title: `${r.station_name || 'Station'} booking`,
        subtitle: `${formatShortTime(r.scheduled_time)} • ${r.status}`,
        icon: 'calendar-outline' as const,
      };
    }
    return null;
  }, [swaps, reservations]);

  // Mutations
  const invalidateAllBookingQueries = async () => {
    await Promise.allSettled([
      queryClient.invalidateQueries({ queryKey: ['myReservations'] }),
      queryClient.invalidateQueries({ queryKey: ['myReservationsActivity'] }),
      queryClient.invalidateQueries({ queryKey: ['reservations'] }),
      queryClient.invalidateQueries({ queryKey: ['stations'] }),
      queryClient.invalidateQueries({ queryKey: ['stationsList'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };

  const reserveMutation = useMutation({
    mutationFn: async () => {
      if (!reserveStation) throw new Error('Select a station first.');
      const vid = selectedVehicleId ?? currentVehicle?.id;
      if (!vid) {
        throw new Error('Please add a vehicle in your Account tab first.');
      }
      const scheduledTime = new Date(
        Date.now() + selectedOffsetMin * 60000
      ).toISOString();
      const created = await reservationApi.createReservation({
        station_id: reserveStation.id,
        vehicle_id: vid,
        scheduled_time: scheduledTime,
        notes:
          bookingNotes.trim() ||
          (payPerUseMode ? 'Pay-Per-Use swap booking' : 'Mobile slot booking'),
      });
      if (payPerUseMode) {
        await subscriptionApi.payPerSwap(created.id);
      }
      return created;
    },
    onSuccess: async () => {
      await invalidateAllBookingQueries();
      setReserveStation(null);
      setBookingNotes('');
      Alert.alert(
        'Slot Reserved',
        payPerUseMode
          ? 'Your pay-per-use swap slot is booked and paid.'
          : 'Your EV battery slot has been reserved.'
      );
    },
    onError: (err: any) => {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        'Could not complete booking.';
      Alert.alert('Booking Failed', String(msg));
    },
  });

  const cancelBookingMutation = useMutation({
    mutationFn: (bookingId: number) => reservationApi.cancelReservation(bookingId),
    onSuccess: async () => {
      await invalidateAllBookingQueries();
      Alert.alert('Cancelled', 'Reservation cancelled.');
    },
    onError: (err: any) => {
      Alert.alert(
        'Error',
        err?.response?.data?.detail || 'Could not cancel booking.'
      );
    },
  });

  const deliveryMutation = useMutation({
    mutationFn: () =>
      serviceRequestApi.create({
        vehicle_id: currentVehicle?.id,
        station_id: deliveryStationId ?? nearestStation?.id,
        request_type: deliveryType,
        location_address: deliveryAddress.trim(),
        contact_phone: deliveryPhone.trim() || user?.phone || undefined,
        notes: deliveryNotes.trim() || undefined,
      }),
    onSuccess: async () => {
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['myServiceRequests'] }),
        queryClient.invalidateQueries({ queryKey: ['myServiceRequestsActivity'] }),
      ]);
      setShowDeliveryModal(false);
      setDeliveryAddress('');
      setDeliveryNotes('');
      Alert.alert(
        'Dispatch Requested',
        'A mobile battery rescue team in Sonitpur has been notified.'
      );
    },
    onError: (err: any) => {
      Alert.alert(
        'Request Failed',
        err?.response?.data?.detail || 'Could not submit delivery request.'
      );
    },
  });

  const cancelDeliveryMutation = useMutation({
    mutationFn: (id: number) => serviceRequestApi.cancel(id),
    onSuccess: async () => {
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['myServiceRequests'] }),
        queryClient.invalidateQueries({ queryKey: ['myServiceRequestsActivity'] }),
      ]);
    },
  });

  const subscribeMutation = useMutation({
    mutationFn: (planId: number) =>
      subscriptionApi.subscribe({ plan_id: planId }),
    onSuccess: async (_tx, planId) => {
      const picked = leasePlans.find((p) => p.id === planId);
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['mySubscription'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setShowLeaseModal(false);
      Alert.alert(
        'Lease Activated',
        `${picked?.name || 'Subscription'} is now active on your account.`
      );
    },
    onError: (err: any) => {
      Alert.alert(
        'Subscription Failed',
        err?.response?.data?.detail || 'Unable to activate lease plan.'
      );
    },
  });

  // Handlers
  const openDirections = (station: Station) => {
    const url = `https://www.google.com/maps/search/?api=1&query=${station.latitude},${station.longitude}`;
    Linking.openURL(url).catch(() =>
      Alert.alert('Map Unavailable', 'Unable to open maps on this device.')
    );
  };

  const handleOpenReserve = (station: Station, payPerUse: boolean) => {
    setPayPerUseMode(payPerUse);
    setSelectedVehicleId(currentVehicle?.id ?? null);
    setSelectedOffsetMin(15);
    setBookingNotes('');
    setReserveStation(station);
  };

  const handleConfirmReservation = () => {
    reserveMutation.mutate();
  };

  const handleCancelActiveBooking = (bookingId: number) => {
    Alert.alert('Cancel Booking?', 'Release your reserved slot at the station?', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel Slot',
        style: 'destructive',
        onPress: () => cancelBookingMutation.mutate(bookingId),
      },
    ]);
  };

  const handleSubmitDelivery = () => {
    if (!deliveryAddress.trim()) {
      Alert.alert('Location Required', 'Enter your roadside location or landmark.');
      return;
    }
    deliveryMutation.mutate();
  };

  const handleSubscribeLease = (planId: number, planName: string) => {
    Alert.alert('Confirm Lease Plan', `Activate "${planName}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Activate',
        onPress: () => subscribeMutation.mutate(planId),
      },
    ]);
  };

  const onRefresh = async () => {
    await Promise.allSettled([
      refetchAll(),
      queryClient.invalidateQueries({ queryKey: ['myVehicles'] }),
      queryClient.invalidateQueries({ queryKey: ['myServiceRequests'] }),
    ]);
  };

  const firstName = (user?.full_name || 'Driver').split(' ')[0];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={PALETTE.primary}
          />
        }
      >
        {/* Top Greeting Header */}
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.greetingText}>
              {getGreeting()}, {firstName}
            </Text>
            <Text style={styles.networkSub}>Sonitpur EV Power Network</Text>
          </View>
          <TouchableOpacity
            style={styles.bellButton}
            onPress={() => router.push('/(tabs)/activity')}
            activeOpacity={0.75}
          >
            <Ionicons
              name="notifications-outline"
              size={20}
              color={PALETTE.text}
            />
            {(activeBooking || activeDelivery) && <View style={styles.bellDot} />}
          </TouchableOpacity>
        </View>

        {/* Station Search Bar */}
        <View style={styles.searchWrap}>
          <View style={styles.searchBox}>
            <Ionicons
              name="search-outline"
              size={18}
              color={PALETTE.textMuted}
            />
            <TextInput
              style={styles.searchInput}
              placeholder="Search charging or swap hubs in Sonitpur..."
              placeholderTextColor={PALETTE.textMuted}
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons
                  name="close-circle"
                  size={18}
                  color={PALETTE.textMuted}
                />
              </TouchableOpacity>
            )}
          </View>

          {matchingStations.length > 0 && (
            <View style={styles.searchResultsCard}>
              {matchingStations.map((st, idx) => (
                <TouchableOpacity
                  key={st.id}
                  style={[
                    styles.searchResultRow,
                    idx > 0 && styles.searchResultDivider,
                  ]}
                  onPress={() => {
                    setSearchQuery('');
                    setProfileStation(st);
                  }}
                >
                  <View style={styles.searchResultIcon}>
                    <Ionicons
                      name="flash"
                      size={15}
                      color={PALETTE.primary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.searchResultTitle} numberOfLines={1}>
                      {st.name}
                    </Text>
                    <Text style={styles.searchResultSub} numberOfLines={1}>
                      {st.address}
                    </Text>
                  </View>
                  <View style={styles.readyBadge}>
                    <Text style={styles.readyBadgeText}>
                      {st.available_batteries} ready
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>

        {/* Active Booking Banner */}
        {activeBooking && (
          <View style={styles.activeBanner}>
            <View style={styles.activeBannerTop}>
              <View style={styles.activeStatusChip}>
                <View style={styles.activePulseDot} />
                <Text style={styles.activeStatusText}>
                  {activeBooking.status.replace(/_/g, ' ')}
                </Text>
              </View>
              <Text style={styles.activeTimeText}>
                {formatShortTime(activeBooking.scheduled_time)}
              </Text>
            </View>
            <View style={styles.activeBannerBody}>
              <View style={{ flex: 1 }}>
                <Text style={styles.activeBannerTitle}>
                  {activeBooking.station_name || `Station #${activeBooking.station_id}`}
                </Text>
                <Text style={styles.activeBannerSub}>
                  {activeBooking.vehicle_make
                    ? `${activeBooking.vehicle_make} ${activeBooking.vehicle_model} • ${activeBooking.vehicle_license_plate}`
                    : `Booking #${activeBooking.id}`}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.bannerCancelBtn}
                onPress={() => handleCancelActiveBooking(activeBooking.id)}
              >
                <Text style={styles.bannerCancelText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Active Emergency Delivery Tracker (Fast-Delivery App Model) */}
        {activeDelivery && (
          <TouchableOpacity
            style={styles.deliveryBanner}
            onPress={() => router.push('/(tabs)/activity')}
            activeOpacity={0.9}
          >
            <View style={styles.activeBannerTop}>
              <View style={styles.deliveryChip}>
                <Ionicons name="bicycle" size={14} color={PALETTE.amber} />
                <Text style={styles.deliveryChipText}>
                  {activeDelivery.request_type === 'DISASTER_EMERGENCY'
                    ? 'DISASTER RESCUE'
                    : 'ROADSIDE DELIVERY'}{' '}
                  • {activeDelivery.status}
                </Text>
              </View>
              <View style={styles.etaBadge}>
                <Text style={styles.etaBadgeText}>
                  ~{activeDelivery.estimated_eta_minutes} min ETA
                </Text>
              </View>
            </View>

            <View style={styles.activeBannerBody}>
              <View style={{ flex: 1 }}>
                <Text style={styles.activeBannerTitle} numberOfLines={1}>
                  {activeDelivery.location_address}
                </Text>
                <Text style={styles.activeBannerSub}>
                  Hub: {activeDelivery.station_name || 'Nearest Sonitpur Dispatch'} •{' '}
                  {activeDelivery.fee_inr > 0
                    ? `₹${Math.round(activeDelivery.fee_inr)}`
                    : 'FREE'}
                </Text>
              </View>
              {activeDelivery.status === 'PENDING' && (
                <TouchableOpacity
                  style={styles.bannerCancelBtn}
                  onPress={() => cancelDeliveryMutation.mutate(activeDelivery.id)}
                >
                  <Text style={styles.bannerCancelText}>Cancel</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Fast-Delivery 3-Step Live Progress */}
            <View style={styles.fastDeliverySteps}>
              <View style={styles.fastStepItem}>
                <View style={[styles.fastStepDot, styles.fastStepDotDone]} />
                <Text style={styles.fastStepDone}>Confirmed</Text>
              </View>
              <View
                style={[
                  styles.fastStepLine,
                  activeDelivery.status === 'DISPATCHED' && styles.fastStepLineDone,
                ]}
              />
              <View style={styles.fastStepItem}>
                <View
                  style={[
                    styles.fastStepDot,
                    activeDelivery.status === 'DISPATCHED' && styles.fastStepDotActive,
                  ]}
                />
                <Text
                  style={
                    activeDelivery.status === 'DISPATCHED'
                      ? styles.fastStepActive
                      : styles.fastStepIdle
                  }
                >
                  Van En Route
                </Text>
              </View>
              <View style={styles.fastStepLine} />
              <View style={styles.fastStepItem}>
                <View style={styles.fastStepDot} />
                <Text style={styles.fastStepIdle}>Delivered</Text>
              </View>
            </View>

            <View style={styles.deliveryTrackerFooter}>
              <Text style={styles.deliveryTrackerLink}>
                View full delivery tracker in Activity →
              </Text>
            </View>
          </TouchableOpacity>
        )}

        {/* Hero EV Status Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <TouchableOpacity
              style={styles.vehiclePill}
              onPress={() => router.push('/(tabs)/account')}
              activeOpacity={0.75}
            >
              <Ionicons
                name="car-sport-outline"
                size={15}
                color={PALETTE.text}
              />
              <Text style={styles.vehiclePillText} numberOfLines={1}>
                {currentVehicle
                  ? `${currentVehicle.make} ${currentVehicle.model} • ${currentVehicle.license_plate}`
                  : 'Add EV in Account'}
              </Text>
            </TouchableOpacity>

            <View style={styles.healthPill}>
              <View style={styles.healthDot} />
              <Text style={styles.healthPillText}>SOH {sohVal}%</Text>
            </View>
          </View>

          <View style={styles.heroBody}>
            <View style={styles.heroLeft}>
              <Text style={styles.socReadout}>{socVal}%</Text>
              <Text style={styles.socLabel}>Battery Charge</Text>

              <AnimatedGaugeBar
                percent={socVal}
                fillColor={socVal <= 20 ? PALETTE.danger : PALETTE.primary}
                trackStyle={styles.socTrack}
                fillStyle={styles.socFill}
                minPercent={4}
              />

              <View style={styles.heroStatsRow}>
                <View style={styles.heroStatItem}>
                  <Text style={styles.heroStatVal}>{estRangeKm} km</Text>
                  <Text style={styles.heroStatLbl}>Est. Range</Text>
                </View>
                <View style={styles.heroStatDivider} />
                <View style={styles.heroStatItem}>
                  <Text style={styles.heroStatVal}>{energyKwh} kWh</Text>
                  <Text style={styles.heroStatLbl}>Pack Cap.</Text>
                </View>
              </View>
            </View>

            <View style={styles.heroCarStage}>
              <Image
                source={require('../../assets/car.png')}
                style={styles.carImage}
                resizeMode="contain"
              />
            </View>
          </View>
        </View>

        {/* EV Power Services */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>EV Services</Text>
          {subscription?.is_active && (
            <View style={styles.subBadge}>
              <Text style={styles.subBadgeText}>{subscription.plan_name}</Text>
            </View>
          )}
        </View>

        <View style={styles.servicesGrid}>
          <TouchableOpacity
            style={styles.serviceCard}
            onPress={() => {
              setDeliveryPhone(user?.phone || '');
              setShowDeliveryModal(true);
            }}
            activeOpacity={0.8}
          >
            <View style={[styles.serviceIconBox, { backgroundColor: PALETTE.amberSoft }]}>
              <Ionicons name="medkit-outline" size={20} color={PALETTE.amber} />
            </View>
            <Text style={styles.serviceTitle}>Delivery</Text>
            <Text style={styles.serviceSub}>Breakdown &amp; SOS</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.serviceCard}
            onPress={() => setShowLeaseModal(true)}
            activeOpacity={0.8}
          >
            <View style={[styles.serviceIconBox, { backgroundColor: PALETTE.primarySoft }]}>
              <Ionicons name="repeat-outline" size={20} color={PALETTE.primary} />
            </View>
            <Text style={styles.serviceTitle}>Lease</Text>
            <Text style={styles.serviceSub}>
              {subscription?.is_active ? 'Active Plan' : 'Monthly Plans'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.serviceCard}
            onPress={() => setShowPayPerUseModal(true)}
            activeOpacity={0.8}
          >
            <View style={[styles.serviceIconBox, { backgroundColor: '#EFF6FF' }]}>
              <Ionicons name="flash-outline" size={20} color="#2563EB" />
            </View>
            <Text style={styles.serviceTitle}>Pay Per Use</Text>
            <Text style={styles.serviceSub}>Instant Swap</Text>
          </TouchableOpacity>
        </View>

        {/* Nearest Station */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Nearest Sonitpur Hub</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/stations')}>
            <Text style={styles.sectionLink}>View Map</Text>
          </TouchableOpacity>
        </View>

        {nearestStation ? (
          <View style={styles.stationCard}>
            <TouchableOpacity
              style={styles.stationTop}
              onPress={() => setProfileStation(nearestStation)}
              activeOpacity={0.8}
            >
              <Image
                source={STATION_THUMBNAIL}
                style={{
                  width: 50,
                  height: 50,
                  borderRadius: 13,
                  marginRight: 11,
                  backgroundColor: PALETTE.surfaceMuted,
                }}
                resizeMode="cover"
              />
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.stationName} numberOfLines={1}>
                  {nearestStation.name}
                </Text>
                <Text style={styles.stationAddr} numberOfLines={1}>
                  {nearestStation.address}
                </Text>
              </View>
              <View style={styles.readyBadge}>
                <Text style={styles.readyBadgeText}>
                  {nearestStation.available_batteries}/{nearestStation.total_slots} Ready
                </Text>
              </View>
            </TouchableOpacity>

            <View style={styles.stationMetaRow}>
              <Ionicons
                name="shield-checkmark-outline"
                size={14}
                color={PALETTE.textMuted}
              />
              <Text style={styles.stationMetaText}>
                {nearestDistanceKm !== null ? `${nearestDistanceKm} km away • ` : ''}
                {nearestStation.operator_name || 'Assam EV Grid Operator'} •{' '}
                {nearestStation.charging_batteries} charging
              </Text>
            </View>

            <View style={styles.stationActions}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => openDirections(nearestStation)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name="navigate-outline"
                  size={16}
                  color={PALETTE.text}
                />
                <Text style={styles.secondaryBtnText}>Directions</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => handleOpenReserve(nearestStation, false)}
                activeOpacity={0.85}
              >
                <Ionicons name="flash" size={16} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Book Slot</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              Loading Sonitpur stations from server...
            </Text>
          </View>
        )}

        {/* Recent Activity */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent Activity</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/activity')}>
            <Text style={styles.sectionLink}>See All</Text>
          </TouchableOpacity>
        </View>

        {recentItem ? (
          <TouchableOpacity
            style={styles.activityCard}
            onPress={() => router.push('/(tabs)/activity')}
            activeOpacity={0.8}
          >
            <View style={styles.activityIcon}>
              <Ionicons
                name={recentItem.icon}
                size={18}
                color={PALETTE.primary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.activityTitle} numberOfLines={1}>
                {recentItem.title}
              </Text>
              <Text style={styles.activitySub}>{recentItem.subtitle}</Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={PALETTE.textMuted}
            />
          </TouchableOpacity>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>
              No recent swaps or bookings yet.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Station Profile Sheet */}
      <StationProfileSheet
        station={profileStation}
        onClose={() => setProfileStation(null)}
        onBookSlot={(st) => handleOpenReserve(st, false)}
        onDirections={openDirections}
      />

      {/* Modal 1: Reserve / Pay-Per-Use Slot */}
      <Modal
        visible={Boolean(reserveStation)}
        transparent
        animationType="slide"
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
                <Text style={styles.modalTitle}>
                  {payPerUseMode ? 'Pay-Per-Use Swap' : 'Reserve Charging / Swap Slot'}
                </Text>
                <TouchableOpacity onPress={() => setReserveStation(null)}>
                  <Ionicons name="close" size={22} color={PALETTE.textMuted} />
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
                    <Text style={styles.modalStationAddr}>
                      {reserveStation.address} • {reserveStation.available_batteries}{' '}
                      ready
                    </Text>
                  </View>

                  <Text style={styles.fieldLabel}>Select Vehicle</Text>
                  {vehicles.length === 0 ? (
                    <TouchableOpacity
                      style={styles.addVehicleBanner}
                      onPress={() => {
                        setReserveStation(null);
                        router.push('/(tabs)/account');
                      }}
                    >
                      <Text style={styles.addVehicleText}>
                        No EV added yet. Tap to register a vehicle in Account.
                      </Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.chipRow}>
                      {vehicles.map((v) => {
                        const selected =
                          (selectedVehicleId ?? currentVehicle?.id) === v.id;
                        return (
                          <TouchableOpacity
                            key={v.id}
                            style={[
                              styles.choiceChip,
                              selected && styles.choiceChipActive,
                            ]}
                            onPress={() => setSelectedVehicleId(v.id)}
                          >
                            <Text
                              style={[
                                styles.choiceChipText,
                                selected && styles.choiceChipTextActive,
                              ]}
                            >
                              {v.make} {v.model} ({v.license_plate})
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}

                  <Text style={styles.fieldLabel}>Arrival Window</Text>
                  <View style={styles.chipRow}>
                    {TIME_OFFSETS.map((opt) => {
                      const active = selectedOffsetMin === opt.minutes;
                      return (
                        <TouchableOpacity
                          key={opt.minutes}
                          style={[
                            styles.choiceChip,
                            active && styles.choiceChipActive,
                          ]}
                          onPress={() => setSelectedOffsetMin(opt.minutes)}
                        >
                          <Text
                            style={[
                              styles.choiceChipText,
                              active && styles.choiceChipTextActive,
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.fieldLabel}>Notes (optional)</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="e.g. Fast swap bay requested"
                    placeholderTextColor={PALETTE.textMuted}
                    value={bookingNotes}
                    onChangeText={setBookingNotes}
                  />

                  <TouchableOpacity
                    style={[
                      styles.modalPrimaryBtn,
                      (reserveMutation.isPending || vehicles.length === 0) &&
                        styles.disabledBtn,
                    ]}
                    disabled={reserveMutation.isPending || vehicles.length === 0}
                    onPress={handleConfirmReservation}
                  >
                    {reserveMutation.isPending ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.modalPrimaryBtnText}>
                        {payPerUseMode
                          ? 'Confirm & Pay Per Swap'
                          : 'Confirm Booking'}
                      </Text>
                    )}
                  </TouchableOpacity>
                </ScrollView>
              )}
            </Pressable>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>

      {/* Modal 2: Emergency Roadside Delivery */}
      <Modal
        visible={showDeliveryModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowDeliveryModal(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowDeliveryModal(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={{ width: '100%' }}
          >
            <Pressable style={styles.modalSheet} onPress={() => {}}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Mobile Battery Delivery</Text>
                <TouchableOpacity onPress={() => setShowDeliveryModal(false)}>
                  <Ionicons name="close" size={22} color={PALETTE.textMuted} />
                </TouchableOpacity>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                <Text style={styles.fieldLabel}>Emergency Mode</Text>
                <View style={styles.chipRow}>
                  {(
                    [
                      { key: 'BREAKDOWN', label: 'Car Breakdown' },
                      { key: 'DISASTER_EMERGENCY', label: 'Disaster Rescue' },
                    ] as const
                  ).map((item) => {
                    const active = deliveryType === item.key;
                    return (
                      <TouchableOpacity
                        key={item.key}
                        style={[
                          styles.choiceChip,
                          active && styles.choiceChipActive,
                        ]}
                        onPress={() => setDeliveryType(item.key)}
                      >
                        <Text
                          style={[
                            styles.choiceChipText,
                            active && styles.choiceChipTextActive,
                          ]}
                        >
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.fieldLabel}>Dispatch Hub</Text>
                <View style={styles.chipRow}>
                  {sortedStations.slice(0, 3).map(({ station: st }) => {
                    const active =
                      (deliveryStationId ?? nearestStation?.id) === st.id;
                    return (
                      <TouchableOpacity
                        key={st.id}
                        style={[
                          styles.choiceChip,
                          active && styles.choiceChipActive,
                        ]}
                        onPress={() => setDeliveryStationId(st.id)}
                      >
                        <Text
                          style={[
                            styles.choiceChipText,
                            active && styles.choiceChipTextActive,
                          ]}
                        >
                          {st.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.fieldLabel}>Current Location / Landmark</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="e.g. NH-15 near Tezpur University Gate"
                  placeholderTextColor={PALETTE.textMuted}
                  value={deliveryAddress}
                  onChangeText={setDeliveryAddress}
                />

                <Text style={styles.fieldLabel}>Contact Number</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="+91..."
                  placeholderTextColor={PALETTE.textMuted}
                  keyboardType="phone-pad"
                  value={deliveryPhone}
                  onChangeText={setDeliveryPhone}
                />

                <Text style={styles.fieldLabel}>Situation Notes (optional)</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="Vehicle stranded, 0% SOC..."
                  placeholderTextColor={PALETTE.textMuted}
                  value={deliveryNotes}
                  onChangeText={setDeliveryNotes}
                />

                <TouchableOpacity
                  style={[
                    styles.modalPrimaryBtn,
                    { backgroundColor: PALETTE.amber },
                    deliveryMutation.isPending && styles.disabledBtn,
                  ]}
                  disabled={deliveryMutation.isPending}
                  onPress={handleSubmitDelivery}
                >
                  {deliveryMutation.isPending ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalPrimaryBtnText}>
                      Request Emergency Dispatch
                    </Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </Pressable>
          </KeyboardAvoidingView>
        </Pressable>
      </Modal>

      {/* Modal 3: Lease Plans */}
      <Modal
        visible={showLeaseModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowLeaseModal(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowLeaseModal(false)}
        >
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Battery Lease Plans</Text>
              <TouchableOpacity onPress={() => setShowLeaseModal(false)}>
                <Ionicons name="close" size={22} color={PALETTE.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {subscription?.is_active && (
                <View style={styles.currentPlanBanner}>
                  <Text style={styles.currentPlanTitle}>
                    Current Plan: {subscription.plan_name}
                  </Text>
                  <Text style={styles.currentPlanSub}>
                    {subscription.remaining_swaps === null
                      ? 'Unlimited swaps active'
                      : `${subscription.remaining_swaps} swaps remaining`}
                  </Text>
                </View>
              )}

              {leasePlans.length === 0 ? (
                <Text style={styles.emptyText}>
                  No lease plans available right now.
                </Text>
              ) : (
                leasePlans.map((plan) => (
                  <View key={plan.id} style={styles.planCard}>
                    <View style={styles.planTop}>
                      <Text style={styles.planName}>{plan.name}</Text>
                      <Text style={styles.planPrice}>
                        ₹{plan.price_inr}
                        <Text style={styles.planCycle}>
                          /{plan.billing_cycle === 'ANNUAL' ? 'yr' : 'mo'}
                        </Text>
                      </Text>
                    </View>
                    <Text style={styles.planDesc}>{plan.description}</Text>
                    <View style={styles.planFooter}>
                      <Text style={styles.planMeta}>
                        {plan.swaps_included === -1
                          ? 'Unlimited swaps'
                          : `${plan.swaps_included} swaps included`}
                      </Text>
                      <TouchableOpacity
                        style={styles.planBtn}
                        disabled={subscribeMutation.isPending}
                        onPress={() => handleSubscribeLease(plan.id, plan.name)}
                      >
                        <Text style={styles.planBtnText}>Activate</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modal 4: Pay-Per-Use Station Picker */}
      <Modal
        visible={showPayPerUseModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPayPerUseModal(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowPayPerUseModal(false)}
        >
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Pay Per Use — Pick Station</Text>
              <TouchableOpacity onPress={() => setShowPayPerUseModal(false)}>
                <Ionicons name="close" size={22} color={PALETTE.textMuted} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {stations.map((st) => (
                <TouchableOpacity
                  key={st.id}
                  style={styles.pickerRow}
                  onPress={() => {
                    setShowPayPerUseModal(false);
                    handleOpenReserve(st, true);
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pickerTitle}>{st.name}</Text>
                    <Text style={styles.pickerSub} numberOfLines={1}>
                      {st.address}
                    </Text>
                  </View>
                  <View style={styles.readyBadge}>
                    <Text style={styles.readyBadgeText}>
                      {st.available_batteries} Ready
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </Pressable>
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
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 108,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  greetingText: {
    fontSize: 24,
    fontWeight: '800',
    color: PALETTE.text,
    letterSpacing: -0.5,
  },
  networkSub: {
    fontSize: 13,
    fontWeight: '500',
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  bellButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 10,
    right: 11,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: PALETTE.primary,
  },

  // Search
  searchWrap: {
    marginBottom: 16,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    height: 48,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: PALETTE.text,
  },
  searchResultsCard: {
    marginTop: 8,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 16,
    overflow: 'hidden',
  },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  searchResultDivider: {
    borderTopWidth: 1,
    borderTopColor: PALETTE.borderSubtle,
  },
  searchResultIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: PALETTE.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchResultTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PALETTE.text,
  },
  searchResultSub: {
    fontSize: 12,
    color: PALETTE.textMuted,
    marginTop: 1,
  },

  // Active Banners
  activeBanner: {
    backgroundColor: PALETTE.primarySoft,
    borderWidth: 1,
    borderColor: PALETTE.primaryBorder,
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  deliveryBanner: {
    backgroundColor: PALETTE.amberSoft,
    borderWidth: 1,
    borderColor: PALETTE.amberBorder,
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  activeBannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  activeStatusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  activePulseDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: PALETTE.primary,
  },
  activeStatusText: {
    fontSize: 11,
    fontWeight: '800',
    color: PALETTE.primaryDark,
    letterSpacing: 0.4,
  },
  deliveryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  deliveryChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: PALETTE.amber,
    letterSpacing: 0.3,
  },
  activeTimeText: {
    fontSize: 12,
    fontWeight: '600',
    color: PALETTE.textSecondary,
  },
  activeBannerBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  activeBannerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: PALETTE.text,
  },
  activeBannerSub: {
    fontSize: 12,
    color: PALETTE.textSecondary,
    marginTop: 2,
  },
  bannerCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
  },
  bannerCancelText: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.danger,
  },

  // Hero Card
  heroCard: {
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 20,
    padding: 16,
    marginBottom: 20,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
  },
  vehiclePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PALETTE.surfaceMuted,
    borderWidth: 1,
    borderColor: PALETTE.borderSubtle,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  vehiclePillText: {
    fontSize: 12,
    fontWeight: '600',
    color: PALETTE.text,
    flexShrink: 1,
  },
  healthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PALETTE.primarySoft,
    borderWidth: 1,
    borderColor: PALETTE.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  healthDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PALETTE.primary,
  },
  healthPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.primaryDark,
  },
  heroBody: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroLeft: {
    flex: 1,
  },
  socReadout: {
    fontSize: 38,
    fontWeight: '900',
    color: PALETTE.text,
    letterSpacing: -1,
    lineHeight: 42,
  },
  socLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: PALETTE.textMuted,
    marginTop: 2,
    marginBottom: 10,
  },
  socTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: PALETTE.borderSubtle,
    overflow: 'hidden',
    marginBottom: 14,
  },
  socFill: {
    height: '100%',
    borderRadius: 999,
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  heroStatItem: {
    flex: 1,
  },
  heroStatVal: {
    fontSize: 14,
    fontWeight: '700',
    color: PALETTE.text,
  },
  heroStatLbl: {
    fontSize: 11,
    color: PALETTE.textMuted,
    marginTop: 1,
  },
  heroStatDivider: {
    width: 1,
    height: 24,
    backgroundColor: PALETTE.borderSubtle,
  },
  heroCarStage: {
    width: 138,
    height: 112,
    borderRadius: 16,
    backgroundColor: PALETTE.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },
  carImage: {
    width: '100%',
    height: '100%',
  },

  // Sections
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: PALETTE.text,
    letterSpacing: -0.2,
  },
  sectionLink: {
    fontSize: 13,
    fontWeight: '700',
    color: PALETTE.primary,
  },
  subBadge: {
    backgroundColor: PALETTE.primarySoft,
    borderWidth: 1,
    borderColor: PALETTE.primaryBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  subBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: PALETTE.primaryDark,
  },

  // Services
  servicesGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 22,
  },
  serviceCard: {
    flex: 1,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 18,
    padding: 13,
    alignItems: 'flex-start',
  },
  serviceIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  serviceTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: PALETTE.text,
  },
  serviceSub: {
    fontSize: 11,
    color: PALETTE.textMuted,
    marginTop: 2,
  },

  // Nearest Station
  stationCard: {
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 20,
    padding: 16,
    marginBottom: 22,
  },
  stationTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  stationName: {
    fontSize: 16,
    fontWeight: '800',
    color: PALETTE.text,
  },
  stationAddr: {
    fontSize: 13,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  readyBadge: {
    backgroundColor: PALETTE.primarySoft,
    borderWidth: 1,
    borderColor: PALETTE.primaryBorder,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  readyBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: PALETTE.primaryDark,
  },
  stationMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 14,
  },
  stationMetaText: {
    fontSize: 12,
    color: PALETTE.textMuted,
  },
  stationActions: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    flex: 1,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: PALETTE.border,
    backgroundColor: PALETTE.surfaceMuted,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: PALETTE.text,
  },
  primaryBtn: {
    flex: 1.2,
    height: 44,
    borderRadius: 13,
    backgroundColor: PALETTE.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // Recent Activity
  activityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 18,
    padding: 14,
  },
  activityIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: PALETTE.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PALETTE.text,
  },
  activitySub: {
    fontSize: 12,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  emptyCard: {
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 18,
    padding: 16,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: PALETTE.textMuted,
  },

  // Modals
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: PALETTE.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: PALETTE.text,
  },
  modalStationBox: {
    backgroundColor: PALETTE.surfaceMuted,
    borderWidth: 1,
    borderColor: PALETTE.borderSubtle,
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  modalStationName: {
    fontSize: 15,
    fontWeight: '700',
    color: PALETTE.text,
  },
  modalStationAddr: {
    fontSize: 12,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.textSecondary,
    marginBottom: 6,
    marginTop: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 6,
  },
  choiceChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALETTE.border,
    backgroundColor: PALETTE.surfaceMuted,
  },
  choiceChipActive: {
    borderColor: PALETTE.primary,
    backgroundColor: PALETTE.primarySoft,
  },
  choiceChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: PALETTE.textSecondary,
  },
  choiceChipTextActive: {
    color: PALETTE.primaryDark,
    fontWeight: '700',
  },
  addVehicleBanner: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: PALETTE.dangerSoft,
    borderWidth: 1,
    borderColor: PALETTE.dangerBorder,
    marginBottom: 8,
  },
  addVehicleText: {
    fontSize: 12,
    fontWeight: '600',
    color: PALETTE.danger,
  },
  modalInput: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PALETTE.border,
    backgroundColor: PALETTE.surfaceMuted,
    paddingHorizontal: 12,
    fontSize: 14,
    color: PALETTE.text,
    marginBottom: 6,
  },
  modalPrimaryBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: PALETTE.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
    marginBottom: 10,
  },
  modalPrimaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  disabledBtn: {
    opacity: 0.5,
  },
  currentPlanBanner: {
    backgroundColor: PALETTE.primarySoft,
    borderWidth: 1,
    borderColor: PALETTE.primaryBorder,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  currentPlanTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PALETTE.primaryDark,
  },
  currentPlanSub: {
    fontSize: 12,
    color: PALETTE.textSecondary,
    marginTop: 2,
  },
  planCard: {
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    backgroundColor: PALETTE.surface,
  },
  planTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  planName: {
    fontSize: 15,
    fontWeight: '800',
    color: PALETTE.text,
  },
  planPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: PALETTE.primaryDark,
  },
  planCycle: {
    fontSize: 12,
    fontWeight: '500',
    color: PALETTE.textMuted,
  },
  planDesc: {
    fontSize: 12,
    color: PALETTE.textSecondary,
    marginBottom: 10,
  },
  planFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  planMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: PALETTE.textMuted,
  },
  planBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: PALETTE.primary,
  },
  planBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.borderSubtle,
  },
  pickerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PALETTE.text,
  },
  pickerSub: {
    fontSize: 12,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  etaBadge: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: PALETTE.amberBorder,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  etaBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: PALETTE.amber,
  },
  fastDeliverySteps: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    marginTop: 10,
    borderWidth: 1,
    borderColor: PALETTE.amberBorder,
  },
  fastStepItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  fastStepDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#CBD5E1',
  },
  fastStepDotDone: {
    backgroundColor: PALETTE.primary,
  },
  fastStepDotActive: {
    backgroundColor: PALETTE.amber,
  },
  fastStepLine: {
    flex: 1,
    height: 2,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 6,
  },
  fastStepLineDone: {
    backgroundColor: PALETTE.amber,
  },
  fastStepDone: {
    fontSize: 11,
    fontWeight: '700',
    color: PALETTE.primaryDark,
  },
  fastStepActive: {
    fontSize: 11,
    fontWeight: '800',
    color: PALETTE.amber,
  },
  fastStepIdle: {
    fontSize: 11,
    fontWeight: '600',
    color: PALETTE.textMuted,
  },
  deliveryTrackerFooter: {
    marginTop: 8,
    alignItems: 'flex-end',
  },
  deliveryTrackerLink: {
    fontSize: 11.5,
    fontWeight: '700',
    color: PALETTE.amber,
  },
});
