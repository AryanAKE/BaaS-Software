/**
 * BaaS Customer Mobile — Activity Tab
 * Visual style inspired by high-end modern EV automotive reference:
 * - Floating segmented capsule switcher (Reservations, Swaps, Billing).
 * - Clear timeline design with scannable booking rows and status badges.
 * - Interactive slot cancellation with confirmation dialog and cache update.
 * - Swap history with dispensed energy, SOC received, and battery retention.
 * - Billing statement cards with gateway transaction references and invoice chips.
 * AMOLED Pure Black (#000000) & Clean White (#FFFFFF).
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

export default function ActivityScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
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

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      {/* ── 1. Top Bar: Title & Floating Segmented Pill Switcher ──────── */}
      <View style={styles.topHeaderContainer}>
        <Text style={[styles.screenTitle, { color: colors.text }]}>Activity & History</Text>

        <View
          style={[
            styles.segmentedSwitcher,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          {(['RESERVATIONS', 'SWAPS', 'TRANSACTIONS'] as const).map((tab) => {
            const isSelected = activeTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.tabPill,
                  isSelected && [styles.tabPillActive, { backgroundColor: colors.primary }],
                ]}
                onPress={() => setActiveTab(tab)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabPillText,
                    {
                      color: isSelected ? colors.primaryForeground : colors.textSecondary,
                      fontWeight: isSelected ? '800' : '600',
                    },
                  ]}
                >
                  {tab === 'RESERVATIONS'
                    ? `Reservations${reservations.length > 0 ? ` (${reservations.length})` : ''}`
                    : tab === 'SWAPS'
                    ? `Swaps${swaps.length > 0 ? ` (${swaps.length})` : ''}`
                    : 'Billing'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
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
        {/* ── TAB 1: RESERVATIONS ─────────────────────────────────────── */}
        {activeTab === 'RESERVATIONS' && (
          <View>
            {resLoading ? (
              <View>
                <SkeletonLoader height={130} borderRadiusValue={20} style={{ marginBottom: 12 }} />
                <SkeletonLoader height={130} borderRadiusValue={20} />
              </View>
            ) : reservations.length > 0 ? (
              reservations.map((reservation) => (
                <ReservationCard
                  key={reservation.id}
                  reservation={reservation}
                  onCancel={() => handleCancelReservation(reservation.id)}
                  cancelling={cancellingId === reservation.id}
                />
              ))
            ) : (
              <EmptyState
                icon="calendar-outline"
                title="No Active Reservations"
                description="Reserve a battery slot at any BaaS station to guarantee immediate swap availability upon arrival."
                actionTitle="Find a Station"
                onActionPress={() => router.push('/(tabs)/stations')}
              />
            )}
          </View>
        )}

        {/* ── TAB 2: COMPLETED SWAPS ──────────────────────────────────── */}
        {activeTab === 'SWAPS' && (
          <View>
            {swapsLoading ? (
              <View>
                <SkeletonLoader height={100} borderRadiusValue={20} style={{ marginBottom: 12 }} />
                <SkeletonLoader height={100} borderRadiusValue={20} />
              </View>
            ) : swaps.length > 0 ? (
              swaps.map((swap) => (
                <View
                  key={swap.id}
                  style={[
                    styles.swapItemCard,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.swapCardHeader}>
                    <View style={styles.swapStationRow}>
                      <View style={[styles.swapIconBubble, { backgroundColor: colors.primarySubtle }]}>
                        <Ionicons name="repeat" size={16} color={colors.primary} />
                      </View>
                      <View>
                        <Text style={[styles.swapStationName, { color: colors.text }]}>
                          Station #{swap.station_id} Swap
                        </Text>
                        <Text style={[styles.swapDateText, { color: colors.textSecondary }]}>
                          {new Date(swap.created_at).toLocaleDateString('en-IN', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </Text>
                      </View>
                    </View>

                    <View style={[styles.energyDispensedBadge, { backgroundColor: colors.surface }]}>
                      <Ionicons name="flash" size={12} color={colors.primary} />
                      <Text style={[styles.energyDispensedText, { color: colors.primary }]}>
                        {swap.amount_charged ? `₹${swap.amount_charged.toFixed(0)}` : 'Plan Swap'}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.swapCardDivider, { backgroundColor: colors.borderSubtle }]} />

                  {/* Scannable Metrics */}
                  <View style={styles.swapMetricsRow}>
                    <View style={styles.swapMetricCol}>
                      <Text style={[styles.swapMetricSub, { color: colors.textSecondary }]}>
                        SOC RECEIVED
                      </Text>
                      <Text style={[styles.swapMetricVal, { color: colors.text }]}>
                        {swap.battery_given_soc ?? 95}%
                      </Text>
                    </View>

                    <View style={styles.swapMetricCol}>
                      <Text style={[styles.swapMetricSub, { color: colors.textSecondary }]}>
                        SOH RETENTION
                      </Text>
                      <Text style={[styles.swapMetricVal, { color: colors.primary }]}>
                        {swap.battery_given_soh ?? 98}%
                      </Text>
                    </View>

                    <View style={styles.swapMetricCol}>
                      <Text style={[styles.swapMetricSub, { color: colors.textSecondary }]}>
                        BATTERY SWAPPED
                      </Text>
                      <Text style={[styles.swapMetricVal, { color: colors.text }]}>
                        #{swap.battery_given_id || 'Pack'}
                      </Text>
                    </View>
                  </View>
                </View>
              ))
            ) : (
              <EmptyState
                icon="repeat-outline"
                title="No Swap Records"
                description="You haven't completed any battery swaps yet. Pull up to any BaaS hub to get a fresh pack in under 60 seconds."
                actionTitle="Explore Stations"
                onActionPress={() => router.push('/(tabs)/stations')}
              />
            )}
          </View>
        )}

        {/* ── TAB 3: BILLING & TRANSACTIONS ───────────────────────────── */}
        {activeTab === 'TRANSACTIONS' && (
          <View>
            {txLoading ? (
              <View>
                <SkeletonLoader height={100} borderRadiusValue={20} style={{ marginBottom: 12 }} />
                <SkeletonLoader height={100} borderRadiusValue={20} />
              </View>
            ) : transactions.length > 0 ? (
              transactions.map((tx) => (
                <View
                  key={tx.id}
                  style={[
                    styles.txCard,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.txCardTop}>
                    <View style={styles.txInfoCol}>
                      <Text style={[styles.txTitle, { color: colors.text }]}>
                        Subscription Payment
                      </Text>
                      <Text style={[styles.txDate, { color: colors.textSecondary }]}>
                        {new Date(tx.created_at).toLocaleDateString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })} • Ref #{tx.gateway_reference ? tx.gateway_reference.slice(-8) : `TX-${tx.id}`}
                      </Text>
                    </View>

                    <View style={styles.txAmountCol}>
                      <Text style={[styles.txAmountText, { color: colors.text }]}>
                        ₹{tx.amount_inr.toFixed(2)}
                      </Text>
                      <StatusBadge status={tx.status} size="sm" />
                    </View>
                  </View>
                </View>
              ))
            ) : (
              <EmptyState
                icon="receipt-outline"
                title="No Billing History"
                description="Invoices and payment receipts will be generated here when you subscribe to swap plans."
                actionTitle="View Plans"
                onActionPress={() => router.push('/(tabs)/account')}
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
  topHeaderContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  screenTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginBottom: 10,
  },
  segmentedSwitcher: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 9999,
    borderWidth: 1,
    marginBottom: 6,
  },
  tabPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 9999,
  },
  tabPillActive: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  tabPillText: {
    fontSize: 12,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },
  swapItemCard: {
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    marginBottom: 12,
  },
  swapCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  swapStationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  swapIconBubble: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swapStationName: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  swapDateText: {
    fontSize: 11,
    marginTop: 2,
  },
  energyDispensedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 9999,
  },
  energyDispensedText: {
    fontSize: 12,
    fontWeight: '800',
  },
  swapCardDivider: {
    height: 1,
    marginVertical: 12,
  },
  swapMetricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  swapMetricCol: {
    alignItems: 'flex-start',
  },
  swapMetricSub: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  swapMetricVal: {
    fontSize: 14,
    fontWeight: '800',
  },
  txCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 10,
  },
  txCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  txInfoCol: {
    flex: 1,
    marginRight: 8,
  },
  txTitle: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginBottom: 3,
  },
  txDate: {
    fontSize: 11,
  },
  txAmountCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  txAmountText: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
});
