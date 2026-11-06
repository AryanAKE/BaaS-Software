/**
 * BaaS Customer Mobile — Home Overview Tab
 * Visual style inspired by high-end modern EV automotive reference:
 * - Vehicle selector header with notification bell.
 * - Hero section featuring the iconic vertical battery capsule and vehicle identity.
 * - 2-column automotive metric tiles (Range Est., Energy Pack).
 * - Action-oriented quick buttons (capsule pills).
 * - Subscription summary with remaining swaps badge.
 * - Nearby stations preview with distance/time pills and direct action capsules.
 * - Recent activity snapshot.
 * Modern Organic EV design (AMOLED Pure Black & Clean White).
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
import { BatteryGauge } from '../../src/components/BatteryGauge';
import { StatusBadge } from '../../src/components/StatusBadge';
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

  const formatExpires = (dateStr?: string | null) => {
    if (!dateStr) return 'Ongoing';
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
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

  // Estimated driving range based on SOC (approx 1 km per 1.1% on standard 3.7kWh pack)
  const socVal = battery?.soc ?? 75;
  const estimatedRangeKm = Math.round((socVal / 100) * 85);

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
        {/* ── 1. Top Vehicle Selector Header (Style Inspired by Reference) ────── */}
        <View style={styles.topHeaderBar}>
          <TouchableOpacity
            style={styles.vehicleSelector}
            onPress={() => router.push('/(tabs)/account')}
            activeOpacity={0.7}
          >
            <View style={styles.vehicleHeaderRow}>
              <Text style={[styles.vehicleModelName, { color: colors.text }]}>
                {user?.full_name ? `${user.full_name.split(' ')[0]}'s EV` : 'Ather 450X'}
              </Text>
              <Ionicons name="chevron-down" size={16} color={colors.primary} style={{ marginLeft: 4 }} />
            </View>
            <Text style={[styles.vehiclePlateSub, { color: colors.textSecondary }]}>
              {battery ? `${battery.model_name} • ${battery.battery_type}` : 'Active BaaS Battery Pack'}
            </Text>
          </TouchableOpacity>

          {/* Notification / Profile Icon Badge */}
          <TouchableOpacity
            style={[styles.bellBadge, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/(tabs)/activity')}
            activeOpacity={0.7}
          >
            <Ionicons name="notifications-outline" size={18} color={colors.text} />
            {activeReservation && (
              <View style={[styles.notificationDot, { backgroundColor: colors.primary }]} />
            )}
          </TouchableOpacity>
        </View>

        {/* ── 2. Hero Battery Overview (Iconic Vertical Capsule) ─────────────── */}
        {batteryLoading && isInitialLoading ? (
          <SkeletonLoader height={120} borderRadiusValue={borderRadius.lg} style={{ marginBottom: spacing.md }} />
        ) : (
          <BatteryGauge battery={battery ?? null} compact />
        )}

        {/* ── 3. 2-Column Automotive Metric Tiles (Reference Inspired) ────────── */}
        <View style={styles.twoColumnGrid}>
          {/* Estimated Driving Range Tile */}
          <View style={[styles.metricTile, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.metricTopRow}>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>EST. RANGE</Text>
              <Ionicons name="speedometer-outline" size={15} color={colors.primary} />
            </View>
            <View style={styles.metricValRow}>
              <Text style={[styles.metricMainNum, { color: colors.text }]}>{estimatedRangeKm}</Text>
              <Text style={[styles.metricUnit, { color: colors.textSecondary }]}>km</Text>
            </View>
            <Text style={[styles.metricSubInfo, { color: colors.textSecondary }]}>
              At current {socVal.toFixed(0)}% SOC
            </Text>
          </View>

          {/* Energy Capacity Tile */}
          <View style={[styles.metricTile, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.metricTopRow}>
              <Text style={[styles.metricLabel, { color: colors.textMuted }]}>PACK ENERGY</Text>
              <Ionicons name="battery-charging-outline" size={15} color={colors.primary} />
            </View>
            <View style={styles.metricValRow}>
              <Text style={[styles.metricMainNum, { color: colors.text }]}>
                {battery?.capacity_kwh ? battery.capacity_kwh.toFixed(1) : '3.7'}
              </Text>
              <Text style={[styles.metricUnit, { color: colors.textSecondary }]}>kWh</Text>
            </View>
            <Text style={[styles.metricSubInfo, { color: colors.textSecondary }]}>
              {battery ? `${battery.nominal_voltage}V Nominal` : 'Rated Standard'}
            </Text>
          </View>
        </View>

        {/* ── 4. Action Capsules (No Duplicate Tabs) ────────────────────────── */}
        <View style={styles.actionPillsRow}>
          <TouchableOpacity
            style={[styles.actionPillBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/(tabs)/stations')}
            activeOpacity={0.75}
          >
            <View style={[styles.pillIconCircle, { backgroundColor: colors.primarySubtle }]}>
              <Ionicons name="calendar-outline" size={16} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.actionPillTitle, { color: colors.text }]}>Reserve a Slot</Text>
              <Text style={[styles.actionPillSub, { color: colors.textSecondary }]}>Hold battery on route</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionPillBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/(tabs)/battery')}
            activeOpacity={0.75}
          >
            <View style={[styles.pillIconCircle, { backgroundColor: colors.primarySubtle }]}>
              <Ionicons name="shield-checkmark-outline" size={16} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.actionPillTitle, { color: colors.text }]}>Battery BMS</Text>
              <Text style={[styles.actionPillSub, { color: colors.textSecondary }]}>Live sensor stream</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        {/* ── 5. Active Subscription Summary Card ────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>SUBSCRIPTION PLAN</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/account')} activeOpacity={0.7}>
            <Text style={[styles.sectionLinkText, { color: colors.primary }]}>Manage →</Text>
          </TouchableOpacity>
        </View>

        {subscriptionLoading && isInitialLoading ? (
          <SkeletonLoader height={80} borderRadiusValue={borderRadius.lg} style={{ marginBottom: spacing.md }} />
        ) : subscription ? (
          <View style={[styles.subCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.subCardTop}>
              <View>
                <Text style={[styles.subPlanName, { color: colors.text }]}>{subscription.plan_name}</Text>
                <Text style={[styles.subPlanSub, { color: colors.textSecondary }]}>
                  {subscription.billing_cycle} Plan • ₹{subscription.price_inr.toFixed(0)}
                </Text>
              </View>
              <View style={[styles.swapsPillBadge, { backgroundColor: colors.primarySubtle }]}>
                <Ionicons name="repeat" size={12} color={colors.primary} />
                <Text style={[styles.swapsPillText, { color: colors.primary }]}>
                  {subscription.remaining_swaps !== null
                    ? `${subscription.remaining_swaps} Swaps Left`
                    : 'Unlimited Swaps'}
                </Text>
              </View>
            </View>

            <View style={[styles.cardDividerSubtle, { backgroundColor: colors.borderSubtle }]} />

            <View style={styles.subFooterRow}>
              <Text style={[styles.subRenewsLabel, { color: colors.textMuted }]}>
                Next Auto-Renewal: <Text style={{ color: colors.text, fontWeight: '700' }}>{formatExpires(subscription.expires_at)}</Text>
              </Text>
              <StatusBadge status="ACTIVE" size="sm" />
            </View>
          </View>
        ) : (
          <View style={[styles.subCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.subCardTop}>
              <View>
                <Text style={[styles.subPlanName, { color: colors.text }]}>Pay-Per-Swap Active</Text>
                <Text style={[styles.subPlanSub, { color: colors.textSecondary }]}>Standard ₹80 / swap. Zero lock-in.</Text>
              </View>
              <StatusBadge status="ACTIVE" label="PAY AS YOU GO" size="sm" />
            </View>
          </View>
        )}

        {/* ── 6. Nearby Stations Preview ─────────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>
            NEARBY HUBS ({stations.length})
          </Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/stations')} activeOpacity={0.7}>
            <Text style={[styles.sectionLinkText, { color: colors.primary }]}>All Hubs →</Text>
          </TouchableOpacity>
        </View>

        {stationsLoading && isInitialLoading ? (
          <View>
            <SkeletonLoader height={80} borderRadiusValue={borderRadius.lg} style={{ marginBottom: 8 }} />
            <SkeletonLoader height={80} borderRadiusValue={borderRadius.lg} />
          </View>
        ) : stations.length > 0 ? (
          stations.slice(0, 2).map((st) => (
            <View
              key={st.id}
              style={[styles.stationItemCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.stationItemTop}>
                <View style={{ flex: 1, marginRight: spacing.sm }}>
                  <Text style={[styles.stationItemName, { color: colors.text }]}>{st.name}</Text>
                  <Text style={[styles.stationItemAddress, { color: colors.textSecondary }]} numberOfLines={1}>
                    {st.address}, {st.city}
                  </Text>
                </View>

                {/* Distance & Time Pill matching Reference */}
                <View style={[styles.distancePill, { backgroundColor: colors.surface }]}>
                  <Text style={[styles.distancePillText, { color: colors.textSecondary }]}>1.8 km • 4 min</Text>
                </View>
              </View>

              {/* Slot Availability & Action Row */}
              <View style={styles.stationActionRow}>
                <View style={[styles.batteryReadyChip, { backgroundColor: colors.primarySubtle }]}>
                  <Ionicons name="flash" size={12} color={colors.primary} />
                  <Text style={[styles.batteryReadyText, { color: colors.primary }]}>
                    {st.available_batteries} Ready to Swap
                  </Text>
                </View>

                <View style={styles.cardActionPills}>
                  <TouchableOpacity
                    style={[styles.actionBtnDark, { backgroundColor: colors.surface, borderColor: colors.border }]}
                    onPress={() => openDirections(st)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="navigate-outline" size={13} color={colors.text} />
                    <Text style={[styles.actionBtnDarkText, { color: colors.text }]}>Directions</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.actionBtnGreen, { backgroundColor: colors.primary }]}
                    onPress={() => router.push('/(tabs)/stations')}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.actionBtnGreenText, { color: colors.primaryForeground }]}>Book</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))
        ) : (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.emptyCardText, { color: colors.textMuted }]}>No stations available nearby.</Text>
          </View>
        )}

        {/* ── 7. Recent Activity Preview ─────────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>RECENT ACTIVITY</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/activity')} activeOpacity={0.7}>
            <Text style={[styles.sectionLinkText, { color: colors.primary }]}>View History →</Text>
          </TouchableOpacity>
        </View>

        {reservationsLoading || swapsLoading ? (
          <SkeletonLoader height={74} borderRadiusValue={borderRadius.lg} />
        ) : activeReservation ? (
          <TouchableOpacity
            style={[styles.activityPreviewCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/(tabs)/activity')}
            activeOpacity={0.8}
          >
            <View style={styles.activityTopRow}>
              <View style={styles.activityIconTitle}>
                <View style={[styles.activityIconCircle, { backgroundColor: colors.primarySubtle }]}>
                  <Ionicons name="calendar" size={16} color={colors.primary} />
                </View>
                <View>
                  <Text style={[styles.activityStationTitle, { color: colors.text }]}>
                    {activeReservation.station_name || `Station #${activeReservation.station_id}`}
                  </Text>
                  <Text style={[styles.activitySubDetail, { color: colors.textSecondary }]}>
                    {activeReservation.vehicle_license_plate || 'EV Swap Slot'} • ₹{activeReservation.price_amount.toFixed(0)}
                  </Text>
                </View>
              </View>
              <StatusBadge status={activeReservation.status} size="sm" />
            </View>
          </TouchableOpacity>
        ) : latestSwap ? (
          <TouchableOpacity
            style={[styles.activityPreviewCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/(tabs)/activity')}
            activeOpacity={0.8}
          >
            <View style={styles.activityTopRow}>
              <View style={styles.activityIconTitle}>
                <View style={[styles.activityIconCircle, { backgroundColor: colors.surface }]}>
                  <Ionicons name="repeat" size={16} color={colors.primary} />
                </View>
                <View>
                  <Text style={[styles.activityStationTitle, { color: colors.text }]}>
                    Battery Swap #{latestSwap.id}
                  </Text>
                  <Text style={[styles.activitySubDetail, { color: colors.textSecondary }]}>
                    Station #{latestSwap.station_id} • {latestSwap.battery_given_soc !== null ? `${latestSwap.battery_given_soc.toFixed(0)}% SOC` : 'Completed'}
                  </Text>
                </View>
              </View>
              <StatusBadge status="COMPLETED" size="sm" />
            </View>
          </TouchableOpacity>
        ) : (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.emptyCardText, { color: colors.textMuted }]}>No recent activity yet.</Text>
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
    padding: spacing.lg,
    paddingBottom: spacing.xxxl + 20,
  },

  // 1. Top Vehicle Selector Header
  topHeaderBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
    paddingTop: spacing.xs,
  },
  vehicleSelector: {
    flex: 1,
  },
  vehicleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  vehicleModelName: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  vehiclePlateSub: {
    fontSize: 12,
    marginTop: 2,
    fontWeight: '500',
  },
  bellBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    position: 'relative',
  },
  notificationDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    position: 'absolute',
    top: 10,
    right: 11,
  },

  // 2-Column Metrics Grid
  twoColumnGrid: {
    flexDirection: 'row',
    gap: spacing.sm + 2,
    marginBottom: spacing.md,
  },
  metricTile: {
    flex: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md + 2,
    borderWidth: 1,
  },
  metricTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  metricValRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 6,
    gap: 4,
  },
  metricMainNum: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  metricUnit: {
    fontSize: 13,
    fontWeight: '600',
  },
  metricSubInfo: {
    fontSize: 11,
    marginTop: 2,
  },

  // Action Pills Row
  actionPillsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  actionPillBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: borderRadius.lg,
    padding: spacing.sm + 2,
    borderWidth: 1,
  },
  pillIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  actionPillTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  actionPillSub: {
    fontSize: 10,
    marginTop: 1,
  },

  // Section Headers
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  sectionLinkText: {
    fontSize: 12,
    fontWeight: '700',
  },

  // Subscription Card
  subCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md + 2,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  subCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  subPlanName: {
    fontSize: 16,
    fontWeight: '800',
  },
  subPlanSub: {
    fontSize: 12,
    marginTop: 2,
  },
  swapsPillBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.round,
  },
  swapsPillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  cardDividerSubtle: {
    height: 1,
    marginVertical: spacing.sm + 2,
  },
  subFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  subRenewsLabel: {
    fontSize: 11,
  },

  // Station Item Card (Reference Inspired)
  stationItemCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md + 2,
    borderWidth: 1,
    marginBottom: spacing.sm + 2,
  },
  stationItemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
  },
  stationItemName: {
    fontSize: 15,
    fontWeight: '800',
  },
  stationItemAddress: {
    fontSize: 12,
    marginTop: 2,
  },
  distancePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.round,
  },
  distancePillText: {
    fontSize: 10,
    fontWeight: '600',
  },
  stationActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  batteryReadyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: borderRadius.round,
  },
  batteryReadyText: {
    fontSize: 11,
    fontWeight: '800',
  },
  cardActionPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionBtnDark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.round,
    borderWidth: 1,
  },
  actionBtnDarkText: {
    fontSize: 11,
    fontWeight: '700',
  },
  actionBtnGreen: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: borderRadius.round,
  },
  actionBtnGreenText: {
    fontSize: 11,
    fontWeight: '800',
  },

  // Activity Preview Card
  activityPreviewCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  activityTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  activityIconTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  activityIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  activityStationTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  activitySubDetail: {
    fontSize: 11,
    marginTop: 2,
  },
  emptyCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCardText: {
    fontSize: 12,
  },
});
