/**
 * BaaS Customer Mobile — Activity Tab
 * Redesigned to match the Home page Organic EV premium aesthetic:
 * - Mint-tinted airy background (#F5FAF6 / AMOLED Pure Black)
 * - Elevated white cards (#FFFFFF) with 22-24px rounded corners & soft shadows
 * - Top header with title and circular notification bell
 * - Segmented pill dock navigation (Reservations, Swaps, Billing)
 * - Timeline reservation cards, completed swap history, and billing statements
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

  // 1. Customer Reservations (auto-syncs with operator actions every 8s)
  const {
    data: reservations = [],
    isLoading: resLoading,
    isRefetching: resRefetching,
    refetch: refetchRes,
  } = useQuery({
    queryKey: ['myReservationsActivity'],
    queryFn: () => reservationApi.listMyReservations(),
    staleTime: 10000,
    refetchInterval: 8000,
  });

  // 2. Completed Swap History
  const {
    data: swaps = [],
    isLoading: swapsLoading,
    refetch: refetchSwaps,
  } = useQuery({
    queryKey: ['mySwapHistoryActivity'],
    queryFn: () => reservationApi.listMySwapHistory(),
    staleTime: 15000,
    refetchInterval: 10000,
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
        queryClient.invalidateQueries({ queryKey: ['stations'] }),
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
    <SafeAreaView style={[styles.safeArea, isDark && styles.safeAreaDark]} edges={['top']}>
      {/* ── 1. Top Header Bar ────────────────────────────────────────── */}
      <View style={styles.topHeaderContainer}>
        <View style={styles.headerLeftCol}>
          <Text style={[styles.headerTitle, isDark && styles.textWhite]}>Activity & History</Text>
          <Text style={[styles.headerSubtitle, isDark && styles.textMuted]}>
            Manage reservations, swaps & statements
          </Text>
        </View>

        {/* Circular Notification Bell matching Home page */}
        <TouchableOpacity
          style={[styles.bellBtn, isDark && styles.bellBtnDark]}
          onPress={onRefresh}
          activeOpacity={0.7}
        >
          <Ionicons name="notifications-outline" size={20} color={isDark ? '#FFFFFF' : '#0F172A'} />
          <View style={styles.redNotificationDot} />
        </TouchableOpacity>
      </View>

      {/* ── 2. Segmented Pill Dock Navigation ────────────────────────── */}
      <View style={styles.segmentedContainer}>
        <View style={[styles.segmentedSwitcher, isDark && styles.segmentedSwitcherDark]}>
          {(['RESERVATIONS', 'SWAPS', 'TRANSACTIONS'] as const).map((tab) => {
            const isSelected = activeTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.tabPill,
                  isSelected && styles.tabPillActive,
                ]}
                onPress={() => setActiveTab(tab)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabPillText,
                    isSelected ? styles.tabPillTextActive : styles.tabPillTextInactive,
                    isDark && !isSelected && styles.textMuted,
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
            tintColor="#16A34A"
            colors={['#16A34A']}
          />
        }
      >
        {/* ── TAB 1: RESERVATIONS ─────────────────────────────────────── */}
        {activeTab === 'RESERVATIONS' && (
          <View>
            {resLoading ? (
              <View>
                <SkeletonLoader height={140} borderRadiusValue={22} style={{ marginBottom: 12 }} />
                <SkeletonLoader height={140} borderRadiusValue={22} />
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
                <SkeletonLoader height={120} borderRadiusValue={22} style={{ marginBottom: 12 }} />
                <SkeletonLoader height={120} borderRadiusValue={22} />
              </View>
            ) : swaps.length > 0 ? (
              swaps.map((swap) => (
                <View
                  key={swap.id}
                  style={[styles.swapItemCard, isDark && styles.cardDark]}
                >
                  <View style={styles.swapCardHeader}>
                    <View style={styles.swapStationRow}>
                      <View style={styles.swapIconBubble}>
                        <Ionicons name="repeat" size={17} color="#16A34A" />
                      </View>
                      <View>
                        <Text style={[styles.swapStationName, isDark && styles.textWhite]}>
                          {swap.station_name || `Station #${swap.station_id} Swap`}
                        </Text>
                        <Text style={[styles.swapDateText, isDark && styles.textMuted]}>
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

                    <View style={styles.energyDispensedBadge}>
                      <Ionicons name="flash" size={12} color="#16A34A" />
                      <Text style={styles.energyDispensedText}>
                        {swap.amount_charged ? `₹${swap.amount_charged.toFixed(0)}` : 'Plan Swap'}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.swapCardDivider, isDark && styles.dividerDark]} />

                  {/* Scannable Metrics */}
                  <View style={styles.swapMetricsRow}>
                    <View style={styles.swapMetricCol}>
                      <Text style={[styles.swapMetricSub, isDark && styles.textMuted]}>
                        SOC RECEIVED
                      </Text>
                      <Text style={[styles.swapMetricVal, isDark && styles.textWhite]}>
                        {swap.battery_given_soc ?? 95}%
                      </Text>
                    </View>

                    <View style={styles.swapMetricCol}>
                      <Text style={[styles.swapMetricSub, isDark && styles.textMuted]}>
                        SOH RETENTION
                      </Text>
                      <Text style={styles.swapMetricValGreen}>
                        {swap.battery_given_soh ?? 94}%
                      </Text>
                    </View>

                    <View style={styles.swapMetricCol}>
                      <Text style={[styles.swapMetricSub, isDark && styles.textMuted]}>
                        BATTERY SWAPPED
                      </Text>
                      <Text style={[styles.swapMetricVal, isDark && styles.textWhite]}>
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
                <SkeletonLoader height={110} borderRadiusValue={22} style={{ marginBottom: 12 }} />
                <SkeletonLoader height={110} borderRadiusValue={22} />
              </View>
            ) : transactions.length > 0 ? (
              transactions.map((tx) => (
                <View
                  key={tx.id}
                  style={[styles.txCard, isDark && styles.cardDark]}
                >
                  <View style={styles.txCardTop}>
                    <View style={styles.txIconBubble}>
                      <Ionicons name="receipt-outline" size={18} color="#16A34A" />
                    </View>

                    <View style={styles.txInfoCol}>
                      <Text style={[styles.txTitle, isDark && styles.textWhite]}>
                        Subscription Plan
                      </Text>
                      <Text style={[styles.txDate, isDark && styles.textMuted]}>
                        {new Date(tx.created_at).toLocaleDateString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })} • Ref #{tx.gateway_reference ? tx.gateway_reference.slice(-8) : `TX-${tx.id}`}
                      </Text>
                    </View>

                    <View style={styles.txAmountCol}>
                      <Text style={[styles.txAmountText, isDark && styles.textWhite]}>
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
    backgroundColor: '#F5FAF6',
  },
  safeAreaDark: {
    backgroundColor: '#000000',
  },
  topHeaderContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
  },
  headerLeftCol: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12.5,
    color: '#64748B',
    fontWeight: '500',
    marginTop: 2,
  },
  bellBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  bellBtnDark: {
    backgroundColor: '#1E293B',
    borderColor: '#334155',
  },
  redNotificationDot: {
    position: 'absolute',
    top: 10,
    right: 11,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },

  /* ── 2. Segmented Pill Dock ─────────────────── */
  segmentedContainer: {
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  segmentedSwitcher: {
    flexDirection: 'row',
    backgroundColor: '#EBF3ED',
    padding: 4,
    borderRadius: 24,
  },
  segmentedSwitcherDark: {
    backgroundColor: '#1E293B',
  },
  tabPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 20,
  },
  tabPillActive: {
    backgroundColor: '#162E21',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  tabPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  tabPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  tabPillTextInactive: {
    color: '#64748B',
  },

  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 40,
  },

  /* ── 3. Swap Cards ──────────────────────────── */
  swapItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EDF5EF',
    marginBottom: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  cardDark: {
    backgroundColor: '#121212',
    borderColor: '#1E293B',
    shadowOpacity: 0.2,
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
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EBF8EE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  swapStationName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  swapDateText: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  energyDispensedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EBF8EE',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  energyDispensedText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#16A34A',
  },
  swapCardDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 12,
  },
  dividerDark: {
    backgroundColor: '#1E293B',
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
    color: '#64748B',
    letterSpacing: 0.4,
    marginBottom: 3,
  },
  swapMetricVal: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  swapMetricValGreen: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#16A34A',
  },

  /* ── 4. Transactions Card ───────────────────── */
  txCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EDF5EF',
    marginBottom: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  txCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  txIconBubble: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EBF8EE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  txInfoCol: {
    flex: 1,
    marginRight: 8,
  },
  txTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
    marginBottom: 2,
  },
  txDate: {
    fontSize: 11.5,
    color: '#64748B',
  },
  txAmountCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  txAmountText: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.3,
  },

  /* ── Helpers ────────────────────────────────── */
  textWhite: {
    color: '#FFFFFF',
  },
  textMuted: {
    color: '#94A3B8',
  },
});
