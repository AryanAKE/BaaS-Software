/**
 * BaaS Customer Mobile — Activity Tab
 * Unified timeline for Reservations (Upcoming & History with Cancellation), Completed Battery Swaps, and Transactions.
 * Modern Organic EV design (AMOLED Pure Black & Clean Light Mode).
 */
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

import { useTheme } from '../../src/context/ThemeContext';
import { reservationApi, subscriptionApi } from '../../src/services/api';
import { ReservationCard } from '../../src/components/ReservationCard';
import { StatusBadge } from '../../src/components/StatusBadge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { EmptyState } from '../../src/components/EmptyState';
import { spacing, borderRadius } from '../../src/constants/theme';

export default function ActivityScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<'RESERVATIONS' | 'SWAPS' | 'TRANSACTIONS'>('RESERVATIONS');
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  // 1. Customer Reservations
  const {
    data: reservations = [],
    isLoading: resLoading,
    isRefetching: resRefetching,
    refetch: refetchRes,
  } = useQuery({
    queryKey: ['myReservationsActivity'],
    queryFn: () => reservationApi.listMyReservations(),
    staleTime: 15000,
  });

  // 2. Completed Swap History
  const {
    data: swaps = [],
    isLoading: swapsLoading,
    refetch: refetchSwaps,
  } = useQuery({
    queryKey: ['mySwapHistoryActivity'],
    queryFn: () => reservationApi.listMySwapHistory(),
    staleTime: 20000,
  });

  // 3. Transactions & Invoices
  const {
    data: transactions = [],
    isLoading: txLoading,
    refetch: refetchTx,
  } = useQuery({
    queryKey: ['myTransactionsActivity'],
    queryFn: () => subscriptionApi.listTransactions(),
    staleTime: 20000,
  });

  const onRefresh = async () => {
    await Promise.allSettled([refetchRes(), refetchSwaps(), refetchTx()]);
  };

  const handleCancelReservation = async (reservationId: number) => {
    try {
      setCancellingId(reservationId);
      await reservationApi.cancelReservation(reservationId);

      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['myReservationsActivity'] }),
        queryClient.invalidateQueries({ queryKey: ['myReservations'] }),
        queryClient.invalidateQueries({ queryKey: ['stationsList'] }),
        queryClient.invalidateQueries({ queryKey: ['stationAvailability'] }),
      ]);

      Alert.alert('Reservation Cancelled', 'Your slot reservation has been cancelled and the slot released.');
    } catch (err: any) {
      const msg = err.response?.data?.detail || err.message || 'Could not cancel reservation.';
      Alert.alert('Cancellation Failed', msg);
    } finally {
      setCancellingId(null);
    }
  };

  // Split reservations into active/upcoming vs past history
  const upcomingReservations = reservations.filter(
    (r) => r.status === 'CONFIRMED' || r.status === 'PENDING'
  );
  const pastReservations = reservations.filter(
    (r) => r.status !== 'CONFIRMED' && r.status !== 'PENDING'
  );

  const formatDateTime = (dateStr?: string) => {
    if (!dateStr) return 'N/A';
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
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Top Header */}
      <View style={styles.header}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Activity Center</Text>
        <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
          Track reservations, physical swaps and payment statements
        </Text>
      </View>

      {/* Segmented Tab Bar */}
      <View style={[styles.segmentContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TouchableOpacity
          style={[
            styles.segmentBtn,
            activeTab === 'RESERVATIONS' && [styles.segmentBtnActive, { backgroundColor: colors.card }],
          ]}
          onPress={() => setActiveTab('RESERVATIONS')}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.segmentText,
              { color: activeTab === 'RESERVATIONS' ? colors.primary : colors.textSecondary },
            ]}
          >
            Reservations ({reservations.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.segmentBtn,
            activeTab === 'SWAPS' && [styles.segmentBtnActive, { backgroundColor: colors.card }],
          ]}
          onPress={() => setActiveTab('SWAPS')}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.segmentText,
              { color: activeTab === 'SWAPS' ? colors.primary : colors.textSecondary },
            ]}
          >
            Swaps ({swaps.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.segmentBtn,
            activeTab === 'TRANSACTIONS' && [styles.segmentBtnActive, { backgroundColor: colors.card }],
          ]}
          onPress={() => setActiveTab('TRANSACTIONS')}
          activeOpacity={0.7}
        >
          <Text
            style={[
              styles.segmentText,
              { color: activeTab === 'TRANSACTIONS' ? colors.primary : colors.textSecondary },
            ]}
          >
            Billing ({transactions.length})
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={resRefetching}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* ── Tab 1: Reservations (Upcoming & History) ───────────────────────── */}
        {activeTab === 'RESERVATIONS' && (
          <View>
            {resLoading ? (
              <View>
                <SkeletonLoader height={110} borderRadiusValue={borderRadius.md} style={{ marginBottom: 10 }} />
                <SkeletonLoader height={110} borderRadiusValue={borderRadius.md} />
              </View>
            ) : reservations.length > 0 ? (
              <View>
                {/* Upcoming / Active Section */}
                {upcomingReservations.length > 0 && (
                  <View style={{ marginBottom: spacing.lg }}>
                    <Text style={[styles.sectionSubtitle, { color: colors.primary }]}>
                      ACTIVE & UPCOMING BOOKINGS ({upcomingReservations.length})
                    </Text>
                    {upcomingReservations.map((res) => (
                      <ReservationCard
                        key={res.id}
                        reservation={res}
                        onCancel={handleCancelReservation}
                        isCancelling={cancellingId === res.id}
                      />
                    ))}
                  </View>
                )}

                {/* Past / History Section */}
                {pastReservations.length > 0 && (
                  <View>
                    <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
                      PAST RESERVATION HISTORY ({pastReservations.length})
                    </Text>
                    {pastReservations.map((res) => (
                      <ReservationCard
                        key={res.id}
                        reservation={res}
                      />
                    ))}
                  </View>
                )}
              </View>
            ) : (
              <EmptyState
                icon="calendar-outline"
                title="No Reservations Found"
                description="You have no upcoming or past swap reservations. Reserve a slot at any station to avoid wait times."
                actionTitle="Find Stations"
                onActionPress={() => router.push('/(tabs)/stations')}
              />
            )}
          </View>
        )}

        {/* ── Tab 2: Completed Swap History ──────────────────────────────────── */}
        {activeTab === 'SWAPS' && (
          <View>
            {swapsLoading ? (
              <View>
                <SkeletonLoader height={90} borderRadiusValue={borderRadius.md} style={{ marginBottom: 10 }} />
                <SkeletonLoader height={90} borderRadiusValue={borderRadius.md} />
              </View>
            ) : swaps.length > 0 ? (
              swaps.map((sw) => (
                <View
                  key={sw.id}
                  style={[styles.itemCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={styles.cardTopRow}>
                    <View style={styles.cardTitleArea}>
                      <Text style={[styles.cardTitle, { color: colors.text }]}>
                        Battery Swap #{sw.id}
                      </Text>
                      <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                        {sw.station_name || `Station #${sw.station_id}`} • {formatDateTime(sw.swap_started_at)}
                      </Text>
                    </View>
                    <StatusBadge status="COMPLETED" size="sm" />
                  </View>

                  <View style={[styles.cardDivider, { backgroundColor: colors.borderSubtle }]} />

                  <View style={styles.cardBottomRow}>
                    <View style={styles.infoCol}>
                      <Text style={[styles.infoLabel, { color: colors.textMuted }]}>BATTERY GIVEN</Text>
                      <Text style={[styles.infoVal, { color: colors.primary }]}>
                        {sw.battery_given_soc !== null ? `${sw.battery_given_soc.toFixed(0)}% SOC` : 'Swapped'}
                      </Text>
                    </View>
                    <View style={styles.infoCol}>
                      <Text style={[styles.infoLabel, { color: colors.textMuted }]}>HEALTH (SOH)</Text>
                      <Text style={[styles.infoVal, { color: colors.text }]}>
                        {sw.battery_given_soh !== null ? `${sw.battery_given_soh.toFixed(1)}%` : 'Optimal'}
                      </Text>
                    </View>
                    <View style={[styles.infoCol, { alignItems: 'flex-end' }]}>
                      <Text style={[styles.infoLabel, { color: colors.textMuted }]}>AMOUNT</Text>
                      <Text style={[styles.infoVal, { color: colors.text }]}>
                        ₹{sw.amount_charged.toFixed(0)}
                      </Text>
                    </View>
                  </View>
                </View>
              ))
            ) : (
              <EmptyState
                icon="repeat-outline"
                title="No Swaps Recorded"
                description="Your completed physical battery swaps will be logged here with returned/given SOC records."
                actionTitle="Explore Stations"
                onActionPress={() => router.push('/(tabs)/stations')}
              />
            )}
          </View>
        )}

        {/* ── Tab 3: Transactions & Invoices ─────────────────────────────────── */}
        {activeTab === 'TRANSACTIONS' && (
          <View>
            {txLoading ? (
              <View>
                <SkeletonLoader height={80} borderRadiusValue={borderRadius.md} />
              </View>
            ) : transactions.length > 0 ? (
              transactions.map((tx) => (
                <View
                  key={tx.id}
                  style={[styles.itemCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={styles.cardTopRow}>
                    <View style={styles.cardTitleArea}>
                      <Text style={[styles.cardTitle, { color: colors.text }]}>
                        {tx.description || tx.transaction_type.replace('_', ' ')}
                      </Text>
                      <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                        {formatDateTime(tx.created_at)}
                      </Text>
                    </View>
                    <StatusBadge status={tx.status} size="sm" />
                  </View>

                  <View style={[styles.cardDivider, { backgroundColor: colors.borderSubtle }]} />

                  <View style={styles.cardBottomRow}>
                    <View style={styles.infoCol}>
                      <Text style={[styles.infoLabel, { color: colors.textMuted }]}>REFERENCE</Text>
                      <Text style={[styles.infoValMono, { color: colors.textMuted }]}>
                        {tx.gateway_reference || `TXN-${tx.id}`}
                      </Text>
                    </View>
                    <View style={[styles.infoCol, { alignItems: 'flex-end' }]}>
                      <Text style={[styles.infoLabel, { color: colors.textMuted }]}>AMOUNT</Text>
                      <Text style={[styles.infoVal, { color: colors.primary }]}>
                        ₹{tx.amount_inr.toFixed(2)}
                      </Text>
                    </View>
                  </View>
                </View>
              ))
            ) : (
              <EmptyState
                icon="receipt-outline"
                title="No Billing Statements"
                description="Payment transactions, invoices, and subscription renewals will appear here."
              />
            )}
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
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    marginBottom: spacing.md,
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
  segmentContainer: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    borderRadius: borderRadius.md,
    padding: 3,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    borderRadius: borderRadius.sm,
  },
  segmentBtnActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentText: {
    fontSize: 11,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxxl + 20,
  },
  sectionSubtitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: spacing.sm,
  },
  itemCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.sm + 2,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  cardTitleArea: {
    flex: 1,
    marginRight: spacing.sm,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  cardSub: {
    fontSize: 12,
    marginTop: 2,
  },
  cardDivider: {
    height: 1,
    marginVertical: spacing.sm,
  },
  cardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoCol: {
    flex: 1,
  },
  infoLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  infoVal: {
    fontSize: 13,
    fontWeight: '700',
  },
  infoValMono: {
    fontSize: 11,
  },
});
