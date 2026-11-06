/**
 * BaaS Customer Mobile — Home Dashboard Screen
 * High-tech EV battery telemetry, subscription status, nearby stations, quick actions, and recent activity.
 */
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

import { useAuth } from '../../src/context/AuthContext';
import { useDashboardData } from '../../src/hooks/useDashboard';
import { BatteryGauge } from '../../src/components/BatteryGauge';
import { StationPreviewCard } from '../../src/components/StationPreviewCard';
import { QuickAction } from '../../src/components/QuickAction';
import { StatusBadge } from '../../src/components/StatusBadge';
import { ErrorView } from '../../src/components/ErrorView';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { colors, spacing, borderRadius } from '../../src/constants/theme';

export default function DashboardScreen() {
  const router = useRouter();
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
    isInitialLoading,
    isRefreshing,
    refetchAll,
  } = useDashboardData();

  const [activeInfoModal, setActiveInfoModal] = useState<string | null>(null);

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  const formatDateTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refetchAll}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Top Header Bar */}
        <View style={styles.headerBar}>
          <View>
            <Text style={styles.greetingText}>{getGreeting()},</Text>
            <Text style={styles.userName}>{user?.full_name || 'EV Rider'}</Text>
          </View>

          <TouchableOpacity
            style={styles.avatarButton}
            onPress={() => router.push('/(tabs)/profile')}
            activeOpacity={0.7}
          >
            <Ionicons name="person" size={18} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* ── 1. Live Battery Telemetry Section ──────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>CURRENT BATTERY</Text>
          <View style={styles.liveIndicator}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>LIVE BMS</Text>
          </View>
        </View>

        {batteryLoading && isInitialLoading ? (
          <View style={styles.skeletonContainer}>
            <SkeletonLoader height={180} borderRadiusValue={borderRadius.lg} />
          </View>
        ) : (
          <BatteryGauge
            battery={battery ?? null}
            onFindStation={() => setActiveInfoModal('Station discovery')}
          />
        )}

        {/* ── 2. Quick Actions ──────────────────────────────────────────────── */}
        <View style={styles.quickActionsContainer}>
          <QuickAction
            label="Reserve Swap"
            icon="calendar-outline"
            color={colors.primary}
            onPress={() =>
              setActiveInfoModal('Station reservations are scheduled in Stage 2.')
            }
          />
          <QuickAction
            label="My Vehicles"
            icon="car-sport-outline"
            color={colors.accent}
            onPress={() =>
              setActiveInfoModal('Vehicle management screen will be built in Stage 2.')
            }
          />
          <QuickAction
            label="Plans"
            icon="card-outline"
            color={colors.purple}
            onPress={() =>
              setActiveInfoModal('Subscription purchasing is scheduled for Stage 2.')
            }
          />
          <QuickAction
            label="Safety Hub"
            icon="shield-checkmark-outline"
            color={colors.teal}
            onPress={() =>
              setActiveInfoModal('Hardware safety alerts and BMS monitoring are active.')
            }
          />
        </View>

        {/* ── 3. Active Subscription Information ────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>SUBSCRIPTION PLAN</Text>
        </View>

        {subscriptionLoading && isInitialLoading ? (
          <View style={styles.skeletonContainer}>
            <SkeletonLoader height={100} borderRadiusValue={borderRadius.md} />
          </View>
        ) : subscription ? (
          <View style={styles.subscriptionCard}>
            <View style={styles.subTopRow}>
              <View>
                <Text style={styles.planName}>{subscription.plan_name}</Text>
                <Text style={styles.planDesc}>
                  {subscription.billing_cycle} • ₹{subscription.price_inr.toFixed(0)}
                </Text>
              </View>
              <StatusBadge status="ACTIVE" label="ACTIVE PLAN" size="sm" />
            </View>

            <View style={styles.subDivider} />

            <View style={styles.subBottomRow}>
              <View style={styles.subStat}>
                <Text style={styles.subStatLabel}>REMAINING SWAPS</Text>
                <Text style={styles.subStatValue}>
                  {subscription.remaining_swaps !== null
                    ? `${subscription.remaining_swaps} Swaps`
                    : 'Unlimited Swaps'}
                </Text>
              </View>

              <View style={styles.subStatRight}>
                <Text style={styles.subStatLabel}>EXPIRES</Text>
                <Text style={styles.subStatValue}>
                  {subscription.expires_at
                    ? formatDateTime(subscription.expires_at)
                    : 'Ongoing'}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.noSubCard}>
            <View style={styles.noSubLeft}>
              <Ionicons name="pricetag-outline" size={24} color={colors.accent} />
              <View style={{ marginLeft: spacing.sm }}>
                <Text style={styles.noSubTitle}>Pay-Per-Swap Mode</Text>
                <Text style={styles.noSubSubtitle}>
                  Standard ₹80/swap. Upgrade to a plan for unlimited swaps.
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* ── 4. Nearby Swap Stations Preview ───────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            NEARBY STATIONS ({stations.length})
          </Text>
        </View>

        {stationsLoading && isInitialLoading ? (
          <View style={styles.skeletonContainer}>
            <SkeletonLoader height={72} borderRadiusValue={borderRadius.md} style={{ marginBottom: 10 }} />
            <SkeletonLoader height={72} borderRadiusValue={borderRadius.md} />
          </View>
        ) : stations.length > 0 ? (
          stations.slice(0, 3).map((st) => (
            <StationPreviewCard
              key={st.id}
              station={st}
              onPress={() =>
                setActiveInfoModal(
                  `Station: ${st.name}\n${st.address}, ${st.city}\nAvailable Batteries: ${st.available_batteries}\nCharging: ${st.charging_batteries}\nTotal Slots: ${st.total_slots}`
                )
              }
            />
          ))
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No stations discovered yet.</Text>
          </View>
        )}

        {/* ── 5. Recent Activity ────────────────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>RECENT ACTIVITY</Text>
        </View>

        {reservationsLoading && isInitialLoading ? (
          <View style={styles.skeletonContainer}>
            <SkeletonLoader height={60} borderRadiusValue={borderRadius.md} />
          </View>
        ) : reservations.length > 0 ? (
          reservations.slice(0, 3).map((res) => (
            <View key={res.id} style={styles.activityCard}>
              <View style={styles.activityIcon}>
                <Ionicons
                  name={res.status === 'COMPLETED' ? 'checkmark-circle' : 'time-outline'}
                  size={20}
                  color={res.status === 'COMPLETED' ? colors.success : colors.primary}
                />
              </View>
              <View style={styles.activityDetails}>
                <Text style={styles.activityTitle}>
                  {res.station_name || `Station #${res.station_id}`}
                </Text>
                <Text style={styles.activityTime}>
                  {formatDateTime(res.scheduled_time)}
                </Text>
              </View>
              <StatusBadge status={res.status} size="sm" />
            </View>
          ))
        ) : swaps.length > 0 ? (
          swaps.slice(0, 3).map((sw) => (
            <View key={sw.id} style={styles.activityCard}>
              <View style={styles.activityIcon}>
                <Ionicons name="repeat" size={20} color={colors.accent} />
              </View>
              <View style={styles.activityDetails}>
                <Text style={styles.activityTitle}>Battery Swap Complete</Text>
                <Text style={styles.activityTime}>
                  {formatDateTime(sw.swap_started_at)}
                </Text>
              </View>
              <StatusBadge status="COMPLETED" size="sm" />
            </View>
          ))
        ) : (
          <View style={styles.emptyCard}>
            <Ionicons name="receipt-outline" size={24} color={colors.textMuted} />
            <Text style={styles.emptyText}>No swap or reservation records yet.</Text>
          </View>
        )}
      </ScrollView>

      {/* Info / Toast Modal */}
      <Modal
        visible={!!activeInfoModal}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveInfoModal(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Ionicons name="information-circle" size={22} color={colors.primary} />
              <Text style={styles.modalTitle}>Notice</Text>
            </View>
            <Text style={styles.modalMessage}>{activeInfoModal}</Text>
            <TouchableOpacity
              style={styles.modalCloseBtn}
              onPress={() => setActiveInfoModal(null)}
            >
              <Text style={styles.modalCloseText}>Dismiss</Text>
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
    backgroundColor: colors.background,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  greetingText: {
    fontSize: 13,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  userName: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: 0.3,
  },
  avatarButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.sm + 2,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    letterSpacing: 0.8,
  },
  liveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
  },
  liveText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.accent,
    letterSpacing: 0.4,
  },
  skeletonContainer: {
    marginBottom: spacing.md,
  },
  quickActionsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  // Subscription Card
  subscriptionCard: {
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  subTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  planName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  planDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  subDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.sm + 2,
  },
  subBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  subStat: {
    flex: 1,
  },
  subStatRight: {
    flex: 1,
    alignItems: 'flex-end',
  },
  subStatLabel: {
    fontSize: 10,
    color: colors.textMuted,
    fontWeight: '700',
    marginBottom: 2,
  },
  subStatValue: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.accent,
  },
  noSubCard: {
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  noSubLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  noSubTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  noSubSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  // Activity Card
  activityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  activityIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  activityDetails: {
    flex: 1,
  },
  activityTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  activityTime: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  emptyCard: {
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.md,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  emptyText: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
  },
  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  modalMessage: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: spacing.lg,
  },
  modalCloseBtn: {
    backgroundColor: colors.primary,
    paddingVertical: spacing.sm + 2,
    borderRadius: borderRadius.md,
    alignItems: 'center',
  },
  modalCloseText: {
    color: colors.textInverse,
    fontWeight: '700',
    fontSize: 14,
  },
});
