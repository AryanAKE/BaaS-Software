/**
 * BaaS Customer Mobile — Home Overview Tab
 * Visual style inspired by high-end modern EV automotive reference:
 * - Refined customer & vehicle selector header with profile badge and notifications.
 * - Hero automotive stage featuring the sleek EV silhouette with floating micro-tags.
 * - Connected vehicle quick controls dock (Lock, Climate, Lights, Horn, Preheat).
 * - High-priority battery section with segmented bar meter, percentage, and estimated range.
 * - Asymmetric energy & route cards (mini route preview + high-contrast carbon energy tile).
 * - Active subscription status with remaining swaps capsule badge.
 * - Visually prominent nearby station card with direct native maps directions and booking.
 * - Compact recent activity timeline snippet.
 * AMOLED Pure Black (#000000) & Clean White (#FFFFFF).
 */
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Linking,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { useTheme } from '../../src/context/ThemeContext';
import { useAuth } from '../../src/context/AuthContext';
import { useDashboardData } from '../../src/hooks/useDashboard';
import { VehicleVisual } from '../../src/components/VehicleVisual';
import { QuickControlsDock } from '../../src/components/QuickControlsDock';
import { BatteryBarGauge } from '../../src/components/BatteryBarGauge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { spacing, borderRadius } from '../../src/constants/theme';
import { Station } from '../../src/types/api';

export default function HomeScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const {
    battery,
    batteryLoading,
    subscription,
    subscriptionLoading,
    stations,
    stationsLoading,
    reservations,
    reservationsLoading,
    swaps,
    swapsLoading,
    isInitialLoading,
    isRefreshing,
    refetchAll,
  } = useDashboardData();

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  };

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

  const activeReservation =
    reservations.find((r) => r.status === 'CONFIRMED' || r.status === 'PENDING') || reservations[0];
  const latestSwap = swaps[0];

  const socVal = battery?.soc ?? 75;
  const estimatedRangeKm = Math.round((socVal / 100) * 85);
  const nearestStation = stations[0];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refetchAll}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* ── 1. Refined Header Bar (Customer & Vehicle Header) ───────── */}
        <View style={styles.topHeaderBar}>
          <View style={styles.userProfileSection}>
            <View style={[styles.avatarCircle, { backgroundColor: colors.primarySubtle }]}>
              <Text style={[styles.avatarInitial, { color: colors.primary }]}>
                {user?.full_name ? user.full_name.charAt(0).toUpperCase() : 'E'}
              </Text>
              <View style={[styles.avatarOnlineDot, { backgroundColor: colors.primary }]} />
            </View>
            <View style={styles.userTextCol}>
              <Text style={[styles.greetingText, { color: colors.textSecondary }]}>
                {getGreeting()},
              </Text>
              <Text style={[styles.customerName, { color: colors.text }]}>
                {user?.full_name ? user.full_name.split(' ')[0] : 'EV Driver'}
              </Text>
            </View>
          </View>

          {/* Right Action Icons (Vehicle Selector & Notification Bell) */}
          <View style={styles.headerRightActions}>
            <TouchableOpacity
              style={[
                styles.vehiclePillBtn,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              onPress={() => router.push('/(tabs)/account')}
              activeOpacity={0.7}
            >
              <Text style={[styles.vehiclePillText, { color: colors.text }]}>
                {battery?.model_name || 'Ather 450X'}
              </Text>
              <Ionicons name="chevron-down" size={13} color={colors.primary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.bellBadgeBtn,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              onPress={() => router.push('/(tabs)/activity')}
              activeOpacity={0.7}
            >
              <Ionicons name="notifications-outline" size={18} color={colors.text} />
              {activeReservation && (
                <View style={[styles.bellNotificationDot, { backgroundColor: colors.primary }]} />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* ── 2. Hero Vehicle Stage (Reference 1 Inspiration) ──────────── */}
        <VehicleVisual
          powerKw={120}
          nearbyKm={1.2}
          modelName={battery?.model_name || 'Ather 450X'}
          isCharging={battery?.status === 'CHARGING'}
        />

        {/* ── 3. Connected Vehicle Controls Dock ───────────────────────── */}
        <QuickControlsDock />

        {/* ── 4. High-Priority Battery Information Section ────────────── */}
        {batteryLoading && isInitialLoading ? (
          <SkeletonLoader height={110} borderRadiusValue={20} style={{ marginBottom: 12 }} />
        ) : (
          <BatteryBarGauge
            soc={socVal}
            capacityKwh={battery?.capacity_kwh ?? 3.7}
            isCharging={battery?.status === 'CHARGING'}
          />
        )}

        {/* ── 5. Asymmetric Composition: Route Map + Carbon Energy Tile ── */}
        <View style={styles.asymmetricRow}>
          {/* Left: Mini Navigation Route Map Snippet */}
          <TouchableOpacity
            style={[
              styles.miniRouteCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={() => router.push('/(tabs)/stations')}
            activeOpacity={0.8}
          >
            <View style={styles.miniRouteHeader}>
              <Ionicons name="navigate-circle" size={16} color={colors.primary} />
              <Text style={[styles.miniRouteTitle, { color: colors.text }]}>Route to Hub</Text>
            </View>

            {/* Stylized Polyline Trace */}
            <View style={[styles.routeTraceContainer, { backgroundColor: colors.surface }]}>
              <View style={[styles.routeDotStart, { backgroundColor: colors.primary }]} />
              <View style={[styles.routePathLine, { borderColor: colors.primary }]} />
              <View style={[styles.routeDotEnd, { backgroundColor: colors.text }]} />
              <Ionicons
                name="location-sharp"
                size={14}
                color={colors.primary}
                style={styles.routePinIcon}
              />
            </View>

            <View style={styles.miniRouteFooter}>
              <Text style={[styles.miniRouteDistance, { color: colors.text }]}>1.8 km</Text>
              <Text style={[styles.miniRouteTime, { color: colors.textSecondary }]}>• 4 min</Text>
            </View>
          </TouchableOpacity>

          {/* Right: High-Contrast Carbon Energy Tile */}
          <View
            style={[
              styles.carbonEnergyCard,
              {
                backgroundColor: isDark ? '#151515' : '#0F172A',
                borderColor: isDark ? '#292929' : '#1E293B',
              },
            ]}
          >
            <View style={styles.carbonTopRow}>
              <View style={styles.energyIconBadge}>
                <Ionicons name="flash" size={14} color="#9BEA51" />
              </View>
              <Text style={styles.carbonLabel}>ENERGY</Text>
            </View>

            <View style={styles.carbonMetricRow}>
              <Text style={styles.carbonMainNum}>
                {battery?.capacity_kwh ? battery.capacity_kwh.toFixed(1) : '3.7'}
              </Text>
              <Text style={styles.carbonUnit}>kWh</Text>
            </View>

            <Text style={styles.carbonSubtitle}>
              {estimatedRangeKm} km Est. Range
            </Text>
          </View>
        </View>

        {/* ── 6. Active Subscription Status Bar ────────────────────────── */}
        <View style={styles.subBarContainer}>
          {subscriptionLoading && isInitialLoading ? (
            <SkeletonLoader height={68} borderRadiusValue={16} />
          ) : subscription ? (
            <View
              style={[
                styles.subBarCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.subBarLeft}>
                <View style={styles.subBarTitleRow}>
                  <Text style={[styles.subPlanTitle, { color: colors.text }]}>
                    {subscription.plan_name}
                  </Text>
                  <View style={[styles.swapsPillBadge, { backgroundColor: colors.primarySubtle }]}>
                    <Text style={[styles.swapsPillText, { color: colors.primary }]}>
                      {subscription.remaining_swaps !== null
                        ? `${subscription.remaining_swaps} Swaps Left`
                        : 'Unlimited Swaps'}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.subPlanCycle, { color: colors.textSecondary }]}>
                  {subscription.billing_cycle} Auto-Renew • ₹{subscription.price_inr.toFixed(0)}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.subManageBtn}
                onPress={() => router.push('/(tabs)/account')}
                activeOpacity={0.7}
              >
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={[
                styles.noSubCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
              onPress={() => router.push('/(tabs)/account')}
              activeOpacity={0.8}
            >
              <Ionicons name="sparkles" size={16} color={colors.primary} />
              <Text style={[styles.noSubText, { color: colors.text }]}>
                Choose a BaaS Unlimited Swap Plan
              </Text>
              <Ionicons name="arrow-forward" size={16} color={colors.primary} />
            </TouchableOpacity>
          )}
        </View>

        {/* ── 7. Visually Prominent Nearby Station Section ─────────────── */}
        <View style={styles.stationSectionHeader}>
          <Text style={[styles.sectionHeading, { color: colors.text }]}>Nearby Station</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/stations')} activeOpacity={0.7}>
            <Text style={[styles.viewAllText, { color: colors.primary }]}>View Map →</Text>
          </TouchableOpacity>
        </View>

        {stationsLoading && isInitialLoading ? (
          <SkeletonLoader height={140} borderRadiusValue={20} style={{ marginBottom: 12 }} />
        ) : nearestStation ? (
          <View
            style={[
              styles.stationFeaturedCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.stationCardTop}>
              <View style={styles.stationTitleBlock}>
                <Text style={[styles.featuredStationName, { color: colors.text }]}>
                  {nearestStation.name}
                </Text>
                <Text style={[styles.featuredStationAddress, { color: colors.textSecondary }]}>
                  {nearestStation.address}, {nearestStation.city}
                </Text>
              </View>

              {/* Distance & Time Pill */}
              <View
                style={[
                  styles.distancePill,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Ionicons name="location-sharp" size={12} color={colors.primary} />
                <Text style={[styles.distancePillText, { color: colors.text }]}>
                  1.8 km • 3 min
                </Text>
              </View>
            </View>

            {/* Inventory Rack Chips */}
            <View style={styles.rackChipsRow}>
              <View style={[styles.rackChip, { backgroundColor: colors.primarySubtle }]}>
                <Ionicons name="battery-charging" size={13} color={colors.primary} />
                <Text style={[styles.rackChipText, { color: colors.primary }]}>
                  {nearestStation.available_batteries} Ready to Swap
                </Text>
              </View>

              <View style={[styles.rackChip, { backgroundColor: colors.surface }]}>
                <Ionicons name="sync" size={13} color={colors.textSecondary} />
                <Text style={[styles.rackChipText, { color: colors.textSecondary }]}>
                  {nearestStation.charging_batteries} In Charging
                </Text>
              </View>
            </View>

            {/* Dual Action Buttons (Reference 2 style) */}
            <View style={styles.stationActionsRow}>
              <TouchableOpacity
                style={[
                  styles.getDirectionBtn,
                  {
                    backgroundColor: isDark ? '#1C1C1C' : '#111827',
                    borderColor: isDark ? '#333333' : '#111827',
                  },
                ]}
                onPress={() => openDirections(nearestStation)}
                activeOpacity={0.8}
              >
                <Ionicons name="navigate" size={14} color="#FFFFFF" />
                <Text style={styles.getDirectionText}>Get Direction</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.bookSlotBtn, { backgroundColor: colors.primary }]}
                onPress={() => router.push('/(tabs)/stations')}
                activeOpacity={0.8}
              >
                <Text style={[styles.bookSlotText, { color: colors.primaryForeground }]}>
                  Reserve Slot
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.stationEmptyCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Ionicons name="navigate-outline" size={24} color={colors.textMuted} />
            <Text style={[styles.stationEmptyText, { color: colors.textSecondary }]}>
              No swap stations found in range.
            </Text>
          </View>
        )}

        {/* ── 8. Compact Recent Activity Snippet ───────────────────────── */}
        <View style={styles.activitySectionHeader}>
          <Text style={[styles.sectionHeading, { color: colors.text }]}>Recent Activity</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/activity')} activeOpacity={0.7}>
            <Text style={[styles.viewAllText, { color: colors.primary }]}>See All →</Text>
          </TouchableOpacity>
        </View>

        {activeReservation ? (
          <TouchableOpacity
            style={[
              styles.recentActivityCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={() => router.push('/(tabs)/activity')}
            activeOpacity={0.8}
          >
            <View style={[styles.activityIconCircle, { backgroundColor: colors.primarySubtle }]}>
              <Ionicons name="time" size={16} color={colors.primary} />
            </View>
            <View style={styles.activityInfoCol}>
              <Text style={[styles.activityTitle, { color: colors.text }]}>
                Upcoming Reservation • Slot {activeReservation.station_id}
              </Text>
              <Text style={[styles.activitySub, { color: colors.textSecondary }]}>
                Status: {activeReservation.status} • Scheduled for arrival
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        ) : latestSwap ? (
          <TouchableOpacity
            style={[
              styles.recentActivityCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
            onPress={() => router.push('/(tabs)/activity')}
            activeOpacity={0.8}
          >
            <View style={[styles.activityIconCircle, { backgroundColor: colors.primarySubtle }]}>
              <Ionicons name="repeat" size={16} color={colors.primary} />
            </View>
            <View style={styles.activityInfoCol}>
              <Text style={[styles.activityTitle, { color: colors.text }]}>
                Completed Swap • {latestSwap.amount_charged ? `₹${latestSwap.amount_charged.toFixed(0)}` : 'Plan Swap'}
              </Text>
              <Text style={[styles.activitySub, { color: colors.textSecondary }]}>
                SOC: {(latestSwap.battery_given_soc ?? 95).toFixed(0)}% • SOH: {(latestSwap.battery_given_soh ?? 98).toFixed(0)}%
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        ) : (
          <View
            style={[
              styles.noActivityRow,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Ionicons name="calendar-outline" size={16} color={colors.textMuted} />
            <Text style={[styles.noActivityText, { color: colors.textSecondary }]}>
              No swap or reservation records yet.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 40,
    paddingTop: 8,
  },
  topHeaderBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  userProfileSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  avatarInitial: {
    fontSize: 18,
    fontWeight: '800',
  },
  avatarOnlineDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  userTextCol: {
    justifyContent: 'center',
  },
  greetingText: {
    fontSize: 12,
    fontWeight: '500',
  },
  customerName: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  vehiclePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 9999,
    borderWidth: 1,
    gap: 4,
  },
  vehiclePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  bellBadgeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  bellNotificationDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  asymmetricRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
    marginVertical: 4,
  },
  miniRouteCard: {
    flex: 1,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    justifyContent: 'space-between',
  },
  miniRouteHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  miniRouteTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  routeTraceContainer: {
    height: 48,
    borderRadius: 12,
    marginVertical: 4,
    position: 'relative',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  routeDotStart: {
    position: 'absolute',
    left: 14,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  routePathLine: {
    position: 'absolute',
    left: 20,
    width: 70,
    height: 2,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  routeDotEnd: {
    position: 'absolute',
    right: 28,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  routePinIcon: {
    position: 'absolute',
    right: 12,
  },
  miniRouteFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  miniRouteDistance: {
    fontSize: 14,
    fontWeight: '800',
  },
  miniRouteTime: {
    fontSize: 12,
    marginLeft: 4,
  },
  carbonEnergyCard: {
    flex: 1,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    justifyContent: 'space-between',
  },
  carbonTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  energyIconBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(155, 234, 81, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  carbonLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#9CA3AF',
    letterSpacing: 0.5,
  },
  carbonMetricRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    marginVertical: 4,
  },
  carbonMainNum: {
    fontSize: 26,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  carbonUnit: {
    fontSize: 14,
    fontWeight: '700',
    color: '#9BEA51',
  },
  carbonSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#D1D5DB',
  },
  subBarContainer: {
    marginVertical: 8,
  },
  subBarCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  subBarLeft: {
    flex: 1,
  },
  subBarTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  subPlanTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  swapsPillBadge: {
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 9999,
  },
  swapsPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  subPlanCycle: {
    fontSize: 12,
  },
  subManageBtn: {
    padding: 4,
  },
  noSubCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  noSubText: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
    marginLeft: 8,
  },
  stationSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 8,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  viewAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  stationFeaturedCard: {
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    marginBottom: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  stationCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  stationTitleBlock: {
    flex: 1,
    marginRight: 8,
  },
  featuredStationName: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  featuredStationAddress: {
    fontSize: 12,
  },
  distancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 9999,
    borderWidth: 1,
  },
  distancePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rackChipsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  rackChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 9999,
  },
  rackChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  stationActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  getDirectionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 9999,
    borderWidth: 1,
  },
  getDirectionText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  bookSlotBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 9999,
  },
  bookSlotText: {
    fontSize: 13,
    fontWeight: '800',
  },
  stationEmptyCard: {
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 12,
  },
  stationEmptyText: {
    fontSize: 13,
    fontWeight: '500',
  },
  activitySectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  recentActivityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    gap: 12,
  },
  activityIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  activityInfoCol: {
    flex: 1,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  activitySub: {
    fontSize: 11,
  },
  noActivityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  noActivityText: {
    fontSize: 12,
  },
});
