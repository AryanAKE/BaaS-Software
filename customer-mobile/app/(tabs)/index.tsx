/**
 * BaaS Customer Mobile — Home Overview Tab
 * Modern Organic EV aesthetic (AMOLED Pure Black & Fresh EV Green).
 * Concise overview: greeting, compact battery overview, subscription summary, nearby stations, quick actions.
 */
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { useTheme } from '../../src/context/ThemeContext';
import { useAuth } from '../../src/context/AuthContext';
import { useDashboardData } from '../../src/hooks/useDashboard';
import { BatteryGauge } from '../../src/components/BatteryGauge';
import { StationPreviewCard } from '../../src/components/StationPreviewCard';
import { StatusBadge } from '../../src/components/StatusBadge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { spacing, borderRadius } from '../../src/constants/theme';

export default function HomeScreen() {
  const router = useRouter();
  const { colors } = useTheme();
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

  const activeReservation = reservations.find(
    (r) => r.status === 'CONFIRMED' || r.status === 'PENDING'
  ) || reservations[0];
  const latestSwap = swaps[0];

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
        {/* iOS-Style Header */}
        <View style={styles.headerBar}>
          <View>
            <Text style={[styles.greetingText, { color: colors.textSecondary }]}>
              {getGreeting()},
            </Text>
            <Text style={[styles.userName, { color: colors.text }]}>
              {user?.full_name ? user.full_name.split(' ')[0] : 'Rider'}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.profileAvatar, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => router.push('/(tabs)/account')}
            activeOpacity={0.7}
          >
            <Ionicons name="person" size={17} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* ── 1. Compact Battery Overview ──────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>ACTIVE BATTERY</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/battery')} activeOpacity={0.7}>
            <Text style={[styles.sectionLink, { color: colors.primary }]}>View Details →</Text>
          </TouchableOpacity>
        </View>

        {batteryLoading && isInitialLoading ? (
          <SkeletonLoader height={110} borderRadiusValue={borderRadius.lg} style={{ marginBottom: spacing.md }} />
        ) : (
          <BatteryGauge battery={battery ?? null} compact />
        )}

        {/* ── 2. Quick Important Actions (No duplicate navigation tabs) ────── */}
        <View style={styles.actionCardsRow}>
          <TouchableOpacity
            style={[styles.actionCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/(tabs)/stations')}
            activeOpacity={0.75}
          >
            <View style={[styles.actionIconBox, { backgroundColor: colors.primarySubtle }]}>
              <Ionicons name="calendar-outline" size={18} color={colors.primary} />
            </View>
            <View style={styles.actionTextArea}>
              <Text style={[styles.actionCardTitle, { color: colors.text }]}>Reserve a Slot</Text>
              <Text style={[styles.actionCardSub, { color: colors.textSecondary }]}>Book at nearest hub</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/(tabs)/battery')}
            activeOpacity={0.75}
          >
            <View style={[styles.actionIconBox, { backgroundColor: colors.primarySubtle }]}>
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
            </View>
            <View style={styles.actionTextArea}>
              <Text style={[styles.actionCardTitle, { color: colors.text }]}>Battery Health</Text>
              <Text style={[styles.actionCardSub, { color: colors.textSecondary }]}>Live BMS & passport</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        {/* ── 3. Subscription Summary ──────────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>SUBSCRIPTION</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/account')} activeOpacity={0.7}>
            <Text style={[styles.sectionLink, { color: colors.primary }]}>Manage →</Text>
          </TouchableOpacity>
        </View>

        {subscriptionLoading && isInitialLoading ? (
          <SkeletonLoader height={80} borderRadiusValue={borderRadius.md} style={{ marginBottom: spacing.md }} />
        ) : subscription ? (
          <View style={[styles.subCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.subTop}>
              <View>
                <Text style={[styles.planName, { color: colors.text }]}>{subscription.plan_name}</Text>
                <Text style={[styles.planCycle, { color: colors.textSecondary }]}>
                  {subscription.billing_cycle} Plan • ₹{subscription.price_inr.toFixed(0)}
                </Text>
              </View>
              <StatusBadge status="ACTIVE" size="sm" />
            </View>

            <View style={[styles.subDivider, { backgroundColor: colors.borderSubtle }]} />

            <View style={styles.subStats}>
              <View>
                <Text style={[styles.subStatLabel, { color: colors.textMuted }]}>SWAPS REMAINING</Text>
                <Text style={[styles.subStatValue, { color: colors.primary }]}>
                  {subscription.remaining_swaps !== null
                    ? `${subscription.remaining_swaps} Swaps`
                    : 'Unlimited'}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[styles.subStatLabel, { color: colors.textMuted }]}>RENEWS</Text>
                <Text style={[styles.subStatValue, { color: colors.text }]}>
                  {formatExpires(subscription.expires_at)}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={[styles.payPerSwapCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.payPerSwapLeft}>
              <View style={[styles.leafIconBox, { backgroundColor: colors.primarySubtle }]}>
                <Ionicons name="pricetag-outline" size={18} color={colors.primary} />
              </View>
              <View style={{ marginLeft: spacing.md }}>
                <Text style={[styles.payTitle, { color: colors.text }]}>Pay-Per-Swap Active</Text>
                <Text style={[styles.paySubtitle, { color: colors.textSecondary }]}>
                  Standard ₹80 / swap. Subscribe for unlimited swaps.
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* ── 4. Nearby Stations Preview ───────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            NEARBY STATIONS ({stations.length})
          </Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/stations')} activeOpacity={0.7}>
            <Text style={[styles.sectionLink, { color: colors.primary }]}>All Hubs →</Text>
          </TouchableOpacity>
        </View>

        {stationsLoading && isInitialLoading ? (
          <View>
            <SkeletonLoader height={68} borderRadiusValue={borderRadius.md} style={{ marginBottom: 8 }} />
            <SkeletonLoader height={68} borderRadiusValue={borderRadius.md} />
          </View>
        ) : stations.length > 0 ? (
          stations.slice(0, 2).map((st) => (
            <StationPreviewCard
              key={st.id}
              station={st}
              onPress={() => router.push('/(tabs)/stations')}
            />
          ))
        ) : (
          <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>No stations available nearby.</Text>
          </View>
        )}

        {/* ── 5. Recent Activity Preview ───────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>RECENT ACTIVITY</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/activity')} activeOpacity={0.7}>
            <Text style={[styles.sectionLink, { color: colors.primary }]}>View History →</Text>
          </TouchableOpacity>
        </View>

        {reservationsLoading || swapsLoading ? (
          <SkeletonLoader height={74} borderRadiusValue={borderRadius.md} />
        ) : activeReservation ? (
          <TouchableOpacity
            style={[styles.activityPreviewCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            onPress={() => router.push('/(tabs)/activity')}
            activeOpacity={0.8}
          >
            <View style={styles.activityTopRow}>
              <View style={styles.activityIconTitle}>
                <View style={[styles.activityIconBox, { backgroundColor: colors.primarySubtle }]}>
                  <Ionicons name="calendar" size={16} color={colors.primary} />
                </View>
                <View>
                  <Text style={[styles.activityStationName, { color: colors.text }]}>
                    {activeReservation.station_name || `Station #${activeReservation.station_id}`}
                  </Text>
                  <Text style={[styles.activityDetailText, { color: colors.textSecondary }]}>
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
                <View style={[styles.activityIconBox, { backgroundColor: colors.surface }]}>
                  <Ionicons name="repeat" size={16} color={colors.primary} />
                </View>
                <View>
                  <Text style={[styles.activityStationName, { color: colors.text }]}>
                    Battery Swap #{latestSwap.id}
                  </Text>
                  <Text style={[styles.activityDetailText, { color: colors.textSecondary }]}>
                    Station #{latestSwap.station_id} • {latestSwap.battery_given_soc !== null ? `${latestSwap.battery_given_soc.toFixed(0)}% SOC` : 'Completed'}
                  </Text>
                </View>
              </View>
              <StatusBadge status="COMPLETED" size="sm" />
            </View>
          </TouchableOpacity>
        ) : (
          <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>No recent activity yet.</Text>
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
    paddingBottom: spacing.xxxl + 12,
  },
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
    paddingTop: spacing.xs,
  },
  greetingText: {
    fontSize: 13,
    fontWeight: '500',
  },
  userName: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 1,
  },
  profileAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  sectionLink: {
    fontSize: 12,
    fontWeight: '600',
  },
  actionCardsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  actionCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: borderRadius.md,
    padding: spacing.sm + 2,
    borderWidth: 1,
  },
  actionIconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs + 2,
  },
  actionTextArea: {
    flex: 1,
  },
  actionCardTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  actionCardSub: {
    fontSize: 10,
    marginTop: 1,
  },
  subCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  subTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  planName: {
    fontSize: 16,
    fontWeight: '700',
  },
  planCycle: {
    fontSize: 12,
    marginTop: 2,
  },
  subDivider: {
    height: 1,
    marginVertical: spacing.sm + 2,
  },
  subStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  subStatLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  subStatValue: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  payPerSwapCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  payPerSwapLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  leafIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  payTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  paySubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  activityPreviewCard: {
    borderRadius: borderRadius.md,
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
  activityIconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
  },
  activityStationName: {
    fontSize: 14,
    fontWeight: '700',
  },
  activityDetailText: {
    fontSize: 11,
    marginTop: 2,
  },
  emptyBox: {
    padding: spacing.lg,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
  },
});
