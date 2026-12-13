/**
 * BaaS Customer Mobile — Activity, Bookings & Fast-Delivery Tracker Tab
 * - Cohesive #F6F8F7 canvas, #FFFFFF cards, #16A34A emerald accents
 * - 4 clear tabs: Bookings, Deliveries (live stepper + post-delivery receipts), Swaps, Billing
 */
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

import {
  reservationApi,
  serviceRequestApi,
  subscriptionApi,
} from '../../src/services/api';
import { ReservationCard } from '../../src/components/ReservationCard';
import { StatusBadge } from '../../src/components/StatusBadge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { EmptyState } from '../../src/components/EmptyState';
import { ServiceRequest } from '../../src/types/api';

const PALETTE = {
  bg: '#F6F8F7',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  border: '#E2E8F0',
  divider: '#F1F5F9',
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

type ActivityTab = 'ALL' | 'SWAPS' | 'RESERVATIONS' | 'DELIVERIES' | 'TRANSACTIONS';

type SelectedActivity =
  | { kind: 'SWAP'; data: any }
  | { kind: 'BOOKING'; data: any }
  | { kind: 'DELIVERY'; data: ServiceRequest }
  | null;

function formatWhen(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ActivityScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<ActivityTab>('ALL');
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [selectedActivity, setSelectedActivity] = useState<SelectedActivity>(null);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);

  const {
    data: reservations = [],
    isLoading: resLoading,
    refetch: refetchRes,
  } = useQuery({
    queryKey: ['myReservationsActivity'],
    queryFn: () => reservationApi.listMyReservations(),
    staleTime: 10000,
    refetchInterval: 8000,
  });

  const {
    data: deliveries = [],
    isLoading: deliveriesLoading,
    refetch: refetchDeliveries,
  } = useQuery<ServiceRequest[]>({
    queryKey: ['myServiceRequestsActivity'],
    queryFn: () => serviceRequestApi.listMy(),
    staleTime: 8000,
    refetchInterval: 6000,
  });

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

  const {
    data: transactions = [],
    isLoading: txLoading,
    refetch: refetchTx,
  } = useQuery({
    queryKey: ['myTransactionsActivity'],
    queryFn: () => subscriptionApi.listTransactions(),
    staleTime: 20000,
  });

  const cancelDeliveryMutation = useMutation({
    mutationFn: (id: number) => serviceRequestApi.cancel(id),
    onSuccess: async () => {
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['myServiceRequestsActivity'] }),
        queryClient.invalidateQueries({ queryKey: ['myServiceRequests'] }),
      ]);
      Alert.alert('Cancelled', 'Emergency battery delivery request cancelled.');
    },
    onError: (err: any) => {
      Alert.alert(
        'Cannot Cancel',
        err?.response?.data?.detail || 'Unable to cancel delivery request.'
      );
    },
  });

  const onRefresh = async () => {
    setIsManualRefreshing(true);
    try {
      await Promise.allSettled([
        refetchRes(),
        refetchDeliveries(),
        refetchSwaps(),
        refetchTx(),
      ]);
    } finally {
      setIsManualRefreshing(false);
    }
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

      Alert.alert(
        'Booking Cancelled',
        'Your reservation has been cancelled and the station slot is released.'
      );
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        'Could not cancel reservation.';
      Alert.alert('Cancellation Failed', msg);
    } finally {
      setCancellingId(null);
    }
  };

  const allFeedItems = useMemo(() => {
    const items: Array<{ key: string; sortTs: number; kind: 'SWAP' | 'BOOKING' | 'DELIVERY'; data: any }> = [];
    swaps.forEach((s: any) => {
      const ts = new Date(s.swap_completed_at || s.created_at || 0).getTime() || 0;
      items.push({ key: `swap-${s.id}`, sortTs: ts, kind: 'SWAP', data: s });
    });
    reservations.forEach((r: any) => {
      const ts = new Date(r.scheduled_time || r.created_at || 0).getTime() || 0;
      items.push({ key: `res-${r.id}`, sortTs: ts, kind: 'BOOKING', data: r });
    });
    deliveries.forEach((d: ServiceRequest) => {
      const ts = new Date(d.created_at || 0).getTime() || 0;
      items.push({ key: `del-${d.id}`, sortTs: ts, kind: 'DELIVERY', data: d });
    });
    return items.sort((a, b) => b.sortTs - a.sortTs);
  }, [swaps, reservations, deliveries]);

  const renderSwapCard = (swap: any) => (
    <TouchableOpacity
      key={`swap-card-${swap.id}`}
      style={styles.swapItemCard}
      onPress={() => setSelectedActivity({ kind: 'SWAP', data: swap })}
      activeOpacity={0.82}
    >
      <View style={styles.swapCardHeader}>
        <View style={styles.swapStationRow}>
          <View style={styles.swapIconBubble}>
            <Ionicons name="repeat" size={17} color={PALETTE.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.swapStationName} numberOfLines={1}>
              {swap.station_name || `Station #${swap.station_id} Swap`}
            </Text>
            <Text style={styles.swapDateText}>
              {formatWhen(swap.swap_completed_at || swap.created_at)}
            </Text>
          </View>
        </View>

        <View style={styles.energyDispensedBadge}>
          <Ionicons name="flash" size={12} color={PALETTE.primary} />
          <Text style={styles.energyDispensedText}>
            {swap.amount_charged ? `₹${swap.amount_charged.toFixed(0)}` : 'Plan Swap'}
          </Text>
        </View>
      </View>

      <View style={styles.swapCardDivider} />

      <View style={styles.swapMetricsRow}>
        <View style={styles.swapMetricCol}>
          <Text style={styles.swapMetricSub}>SOC RECEIVED</Text>
          <Text style={styles.swapMetricVal}>{swap.battery_given_soc ?? 95}%</Text>
        </View>

        <View style={styles.swapMetricCol}>
          <Text style={styles.swapMetricSub}>SOH RETENTION</Text>
          <Text style={styles.swapMetricValGreen}>{swap.battery_given_soh ?? 94}%</Text>
        </View>

        <View style={styles.swapMetricCol}>
          <Text style={styles.swapMetricSub}>BATTERY ISSUED</Text>
          <Text style={styles.swapMetricVal}>#{swap.battery_given_id || 'Pack'}</Text>
        </View>
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: 10, gap: 4 }}>
        <Text style={{ fontSize: 11.5, fontWeight: '700', color: PALETTE.primaryDark }}>
          Tap for full swap details
        </Text>
        <Ionicons name="chevron-forward" size={13} color={PALETTE.primaryDark} />
      </View>
    </TouchableOpacity>
  );

  const renderDeliveryCard = (d: ServiceRequest) => {
    const isDisaster = d.request_type === 'DISASTER_EMERGENCY';
    const isDelivered = d.status === 'DELIVERED';
    const isDispatched = d.status === 'DISPATCHED';
    const isCancelled = d.status === 'CANCELLED';

    const statusBadgeBg = isDelivered
      ? PALETTE.primarySoft
      : isCancelled
      ? PALETTE.dangerSoft
      : PALETTE.amberSoft;
    const statusBadgeBorder = isDelivered
      ? PALETTE.primaryBorder
      : isCancelled
      ? PALETTE.dangerBorder
      : PALETTE.amberBorder;
    const statusBadgeColor = isDelivered
      ? PALETTE.primaryDark
      : isCancelled
      ? PALETTE.danger
      : PALETTE.amber;

    return (
      <View key={d.id} style={styles.deliveryCard}>
        {/* Header Row */}
        <View style={styles.deliveryTopRow}>
          <View style={styles.deliveryTitleWrap}>
            <View
              style={[
                styles.deliveryIconBox,
                {
                  backgroundColor: isDelivered
                    ? PALETTE.primarySoft
                    : isDisaster
                    ? PALETTE.dangerSoft
                    : PALETTE.amberSoft,
                },
              ]}
            >
              <Ionicons
                name={isDelivered ? 'checkmark-done' : 'medkit-outline'}
                size={18}
                color={
                  isDelivered
                    ? PALETTE.primary
                    : isDisaster
                    ? PALETTE.danger
                    : PALETTE.amber
                }
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.deliveryTypeTitle}>
                {isDisaster ? 'Disaster Rescue' : 'Roadside Breakdown'} • #{d.id}
              </Text>
              <Text style={styles.deliveryDateSub}>{formatWhen(d.created_at)}</Text>
            </View>
          </View>

          <View
            style={[
              styles.deliveryStatusPill,
              {
                backgroundColor: statusBadgeBg,
                borderColor: statusBadgeBorder,
              },
            ]}
          >
            <Text style={[styles.deliveryStatusText, { color: statusBadgeColor }]}>
              {isDelivered ? 'DELIVERED ✓' : d.status}
            </Text>
          </View>
        </View>

        {/* Fast-Delivery Progress Stepper (shown for Active and Delivered) */}
        {!isCancelled && (
          <View style={styles.stepperBox}>
            <View style={styles.stepCol}>
              <View style={[styles.stepCircle, styles.stepCircleDone]}>
                <Ionicons name="checkmark" size={11} color="#FFFFFF" />
              </View>
              <Text style={styles.stepLabelDone}>Requested</Text>
            </View>

            <View
              style={[
                styles.stepConnector,
                (isDispatched || isDelivered) && styles.stepConnectorDone,
              ]}
            />

            <View style={styles.stepCol}>
              <View
                style={[
                  styles.stepCircle,
                  isDelivered
                    ? styles.stepCircleDone
                    : isDispatched
                    ? styles.stepCircleActive
                    : null,
                ]}
              >
                {isDelivered ? (
                  <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                ) : (
                  <Ionicons
                    name="bicycle-outline"
                    size={11}
                    color={isDispatched ? '#FFFFFF' : PALETTE.textMuted}
                  />
                )}
              </View>
              <Text
                style={
                  isDelivered
                    ? styles.stepLabelDone
                    : isDispatched
                    ? styles.stepLabelActive
                    : styles.stepLabelIdle
                }
              >
                Dispatched
              </Text>
            </View>

            <View
              style={[
                styles.stepConnector,
                isDelivered && styles.stepConnectorDone,
              ]}
            />

            <View style={styles.stepCol}>
              <View
                style={[styles.stepCircle, isDelivered && styles.stepCircleDone]}
              >
                <Ionicons
                  name="flash"
                  size={11}
                  color={isDelivered ? '#FFFFFF' : PALETTE.textMuted}
                />
              </View>
              <Text
                style={isDelivered ? styles.stepLabelDone : styles.stepLabelIdle}
              >
                Delivered
              </Text>
            </View>
          </View>
        )}

        {/* Full Delivery Details */}
        <View style={styles.detailsWell}>
          <View style={styles.detailLine}>
            <Ionicons name="location-outline" size={15} color={PALETTE.textMuted} />
            <Text style={styles.detailText}>{d.location_address}</Text>
          </View>
          <View style={styles.detailLine}>
            <Ionicons name="business-outline" size={15} color={PALETTE.textMuted} />
            <Text style={styles.detailText}>
              Dispatch Hub: {d.station_name || 'Nearest Sonitpur Station'}
            </Text>
          </View>
          {d.vehicle_label ? (
            <View style={styles.detailLine}>
              <Ionicons name="car-sport-outline" size={15} color={PALETTE.textMuted} />
              <Text style={styles.detailText}>{d.vehicle_label}</Text>
            </View>
          ) : null}
          {d.contact_phone ? (
            <View style={styles.detailLine}>
              <Ionicons name="call-outline" size={15} color={PALETTE.textMuted} />
              <Text style={styles.detailText}>{d.contact_phone}</Text>
            </View>
          ) : null}
          {d.notes ? (
            <View style={styles.detailLine}>
              <Ionicons
                name="document-text-outline"
                size={15}
                color={PALETTE.textMuted}
              />
              <Text style={styles.detailText}>{d.notes}</Text>
            </View>
          ) : null}
        </View>

        {/* Footer Meta + Cancel */}
        <View style={styles.deliveryFooter}>
          <View style={styles.deliveryMetaPills}>
            <View style={styles.metaChip}>
              <Text style={styles.metaChipText}>
                Fee: {d.fee_inr > 0 ? `₹${Math.round(d.fee_inr)}` : 'FREE Rescue'}
              </Text>
            </View>
            {!isDelivered && !isCancelled && (
              <View style={styles.metaChip}>
                <Text style={styles.metaChipText}>
                  ETA ~{d.estimated_eta_minutes} min
                </Text>
              </View>
            )}
          </View>

          {d.status === 'PENDING' && (
            <TouchableOpacity
              style={styles.cancelSmallBtn}
              onPress={() => cancelDeliveryMutation.mutate(d.id)}
              disabled={cancelDeliveryMutation.isPending}
            >
              <Text style={styles.cancelSmallText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Header */}
      <View style={styles.topHeaderContainer}>
        <View style={styles.headerLeftCol}>
          <Text style={styles.headerTitle}>Activity</Text>
          <Text style={styles.headerSubtitle}>
            All swaps, bookings, deliveries &amp; billing
          </Text>
        </View>

        <TouchableOpacity
          style={styles.refreshBtn}
          onPress={onRefresh}
          activeOpacity={0.75}
        >
          <Ionicons name="refresh-outline" size={19} color={PALETTE.text} />
        </TouchableOpacity>
      </View>

      {/* Segmented Tabs */}
      <View style={styles.segmentedContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.segmentedSwitcher}
        >
          {(
            [
              { key: 'ALL', label: 'All', count: allFeedItems.length },
              { key: 'SWAPS', label: 'Swaps', count: swaps.length },
              { key: 'RESERVATIONS', label: 'Bookings', count: reservations.length },
              { key: 'DELIVERIES', label: 'Deliveries', count: deliveries.length },
              { key: 'TRANSACTIONS', label: 'Billing', count: transactions.length },
            ] as const
          ).map((tab) => {
            const isSelected = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tabPill, isSelected && styles.tabPillActive]}
                onPress={() => setActiveTab(tab.key)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.tabPillText,
                    isSelected && styles.tabPillTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {tab.label}
                  {tab.count > 0 ? ` (${tab.count})` : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isManualRefreshing}
            onRefresh={onRefresh}
            tintColor={PALETTE.primary}
            colors={[PALETTE.primary]}
          />
        }
      >
        {/* Tab 0: Unified All Feed (Every Swap, Booking & Delivery) */}
        {activeTab === 'ALL' && (
          <View>
            {resLoading || deliveriesLoading || swapsLoading ? (
              <View>
                <SkeletonLoader height={140} borderRadiusValue={20} style={{ marginBottom: 12 }} />
                <SkeletonLoader height={140} borderRadiusValue={20} />
              </View>
            ) : allFeedItems.length > 0 ? (
              allFeedItems.map((item) => {
                if (item.kind === 'SWAP') {
                  return renderSwapCard(item.data);
                }
                if (item.kind === 'DELIVERY') {
                  return (
                    <TouchableOpacity
                      key={item.key}
                      activeOpacity={0.85}
                      onPress={() => setSelectedActivity({ kind: 'DELIVERY', data: item.data })}
                    >
                      {renderDeliveryCard(item.data)}
                    </TouchableOpacity>
                  );
                }
                return (
                  <TouchableOpacity
                    key={item.key}
                    activeOpacity={0.85}
                    onPress={() => setSelectedActivity({ kind: 'BOOKING', data: item.data })}
                  >
                    <ReservationCard
                      reservation={item.data}
                      onCancel={() => handleCancelReservation(item.data.id)}
                      cancelling={cancellingId === item.data.id}
                    />
                  </TouchableOpacity>
                );
              })
            ) : (
              <EmptyState
                icon="pulse-outline"
                title="No Activity Yet"
                description="Your battery swaps, station bookings, and roadside deliveries will appear here."
                actionTitle="Find a Station"
                onActionPress={() => router.push('/(tabs)/stations')}
              />
            )}
          </View>
        )}

        {/* Tab 1: Reservations */}
        {activeTab === 'RESERVATIONS' && (
          <View>
            {resLoading ? (
              <View>
                <SkeletonLoader
                  height={140}
                  borderRadiusValue={20}
                  style={{ marginBottom: 12 }}
                />
                <SkeletonLoader height={140} borderRadiusValue={20} />
              </View>
            ) : reservations.length > 0 ? (
              reservations.map((reservation) => (
                <TouchableOpacity
                  key={reservation.id}
                  activeOpacity={0.85}
                  onPress={() => setSelectedActivity({ kind: 'BOOKING', data: reservation })}
                >
                  <ReservationCard
                    reservation={reservation}
                    onCancel={() => handleCancelReservation(reservation.id)}
                    cancelling={cancellingId === reservation.id}
                  />
                </TouchableOpacity>
              ))
            ) : (
              <EmptyState
                icon="calendar-outline"
                title="No Station Bookings Yet"
                description="Reserve a battery slot at any Sonitpur hub to guarantee instant swap availability."
                actionTitle="Find a Station"
                onActionPress={() => router.push('/(tabs)/stations')}
              />
            )}
          </View>
        )}

        {/* Tab 2: Deliveries (Live & Completed) */}
        {activeTab === 'DELIVERIES' && (
          <View>
            {deliveriesLoading ? (
              <View>
                <SkeletonLoader
                  height={170}
                  borderRadiusValue={20}
                  style={{ marginBottom: 12 }}
                />
                <SkeletonLoader height={170} borderRadiusValue={20} />
              </View>
            ) : deliveries.length > 0 ? (
              deliveries.map((d) => (
                <TouchableOpacity
                  key={`del-wrap-${d.id}`}
                  activeOpacity={0.85}
                  onPress={() => setSelectedActivity({ kind: 'DELIVERY', data: d })}
                >
                  {renderDeliveryCard(d)}
                </TouchableOpacity>
              ))
            ) : (
              <EmptyState
                icon="medkit-outline"
                title="No Delivery Requests"
                description="Need roadside battery rescue or disaster support? Request instant battery delivery from the Home tab."
                actionTitle="Go to Home"
                onActionPress={() => router.push('/(tabs)')}
              />
            )}
          </View>
        )}

        {/* Tab 3: Completed Swaps */}
        {activeTab === 'SWAPS' && (
          <View>
            {swapsLoading ? (
              <View>
                <SkeletonLoader
                  height={120}
                  borderRadiusValue={20}
                  style={{ marginBottom: 12 }}
                />
                <SkeletonLoader height={120} borderRadiusValue={20} />
              </View>
            ) : swaps.length > 0 ? (
              swaps.map((swap) => renderSwapCard(swap))
            ) : (
              <EmptyState
                icon="repeat-outline"
                title="No Swap Records"
                description="Completed battery swaps at Sonitpur hubs will appear here with energy and billing receipts."
                actionTitle="Explore Stations"
                onActionPress={() => router.push('/(tabs)/stations')}
              />
            )}
          </View>
        )}

        {/* Tab 4: Billing & Transactions */}
        {activeTab === 'TRANSACTIONS' && (
          <View>
            {txLoading ? (
              <View>
                <SkeletonLoader
                  height={96}
                  borderRadiusValue={20}
                  style={{ marginBottom: 12 }}
                />
                <SkeletonLoader height={96} borderRadiusValue={20} />
              </View>
            ) : transactions.length > 0 ? (
              transactions.map((tx) => (
                <View key={tx.id} style={styles.txCard}>
                  <View style={styles.txCardTop}>
                    <View style={styles.txIconBubble}>
                      <Ionicons
                        name="receipt-outline"
                        size={18}
                        color={PALETTE.primary}
                      />
                    </View>

                    <View style={styles.txInfoCol}>
                      <Text style={styles.txTitle} numberOfLines={1}>
                        {tx.description || tx.transaction_type.replace(/_/g, ' ')}
                      </Text>
                      <Text style={styles.txDate}>
                        {formatWhen(tx.created_at)} • Ref #
                        {tx.gateway_reference
                          ? tx.gateway_reference.slice(-8)
                          : `TX-${tx.id}`}
                      </Text>
                    </View>

                    <View style={styles.txAmountCol}>
                      <Text style={styles.txAmountText}>
                        ₹{tx.amount_inr.toFixed(0)}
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
                description="Invoices and payment receipts appear here when you book swaps or subscribe to a plan."
                actionTitle="View Plans"
                onActionPress={() => router.push('/(tabs)/account')}
              />
            )}
          </View>
        )}
      </ScrollView>

      {/* Activity Detail Modal (Swap, Booking, Delivery) */}
      <Modal
        visible={Boolean(selectedActivity)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedActivity(null)}
      >
        <View style={styles.detailBackdrop}>
          <Pressable style={{ flex: 1 }} onPress={() => setSelectedActivity(null)} />
          <View style={styles.detailSheet}>
            <View style={styles.detailHandle} />

            {selectedActivity?.kind === 'SWAP' && (
              <View>
                <View style={styles.detailHeader}>
                  <View style={styles.swapIconBubble}>
                    <Ionicons name="repeat" size={20} color={PALETTE.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.detailTitle}>
                      {selectedActivity.data.station_name || `Station #${selectedActivity.data.station_id} Swap`}
                    </Text>
                    <Text style={styles.detailSub}>
                      Swap ID: SWP-{selectedActivity.data.id} • {formatWhen(selectedActivity.data.swap_completed_at || selectedActivity.data.created_at)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.detailCloseBtn}
                    onPress={() => setSelectedActivity(null)}
                  >
                    <Ionicons name="close" size={19} color={PALETTE.text} />
                  </TouchableOpacity>
                </View>

                <View style={styles.detailGrid}>
                  <View style={styles.detailStatBox}>
                    <Text style={styles.detailStatLabel}>SOC RECEIVED</Text>
                    <Text style={styles.detailStatVal}>
                      {selectedActivity.data.battery_given_soc ?? 95}%
                    </Text>
                  </View>
                  <View style={styles.detailStatBox}>
                    <Text style={styles.detailStatLabel}>SOH HEALTH</Text>
                    <Text style={[styles.detailStatVal, { color: PALETTE.primaryDark }]}>
                      {selectedActivity.data.battery_given_soh ?? 94}%
                    </Text>
                  </View>
                  <View style={styles.detailStatBox}>
                    <Text style={styles.detailStatLabel}>CHARGED</Text>
                    <Text style={styles.detailStatVal}>
                      {selectedActivity.data.amount_charged
                        ? `₹${selectedActivity.data.amount_charged.toFixed(0)}`
                        : 'Plan'}
                    </Text>
                  </View>
                </View>

                <View style={styles.detailRowsCard}>
                  <View style={styles.detailRowItem}>
                    <Text style={styles.detailRowKey}>Battery Issued</Text>
                    <Text style={styles.detailRowVal}>
                      Pack #{selectedActivity.data.battery_given_id || '—'}
                    </Text>
                  </View>
                  <View style={styles.detailRowItem}>
                    <Text style={styles.detailRowKey}>Battery Returned</Text>
                    <Text style={styles.detailRowVal}>
                      {selectedActivity.data.battery_returned_id
                        ? `Pack #${selectedActivity.data.battery_returned_id}${
                            selectedActivity.data.battery_returned_soc !== undefined &&
                            selectedActivity.data.battery_returned_soc !== null
                              ? ` (${selectedActivity.data.battery_returned_soc}% SOC)`
                              : ''
                          }`
                        : 'Walk-in / First issue'}
                    </Text>
                  </View>
                  <View style={styles.detailRowItem}>
                    <Text style={styles.detailRowKey}>Status</Text>
                    <StatusBadge status={selectedActivity.data.status || 'COMPLETED'} size="sm" />
                  </View>
                  {selectedActivity.data.vehicle_id ? (
                    <View style={styles.detailRowItem}>
                      <Text style={styles.detailRowKey}>Vehicle ID</Text>
                      <Text style={styles.detailRowVal}>EV #{selectedActivity.data.vehicle_id}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            )}

            {selectedActivity?.kind === 'BOOKING' && (
              <View>
                <View style={styles.detailHeader}>
                  <View style={styles.swapIconBubble}>
                    <Ionicons name="calendar" size={20} color={PALETTE.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.detailTitle}>
                      {selectedActivity.data.station_name || `Station #${selectedActivity.data.station_id}`}
                    </Text>
                    <Text style={styles.detailSub}>
                      Booking ID: RES-{selectedActivity.data.id}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.detailCloseBtn}
                    onPress={() => setSelectedActivity(null)}
                  >
                    <Ionicons name="close" size={19} color={PALETTE.text} />
                  </TouchableOpacity>
                </View>

                <View style={styles.detailRowsCard}>
                  <View style={styles.detailRowItem}>
                    <Text style={styles.detailRowKey}>Scheduled Time</Text>
                    <Text style={styles.detailRowVal}>
                      {formatWhen(selectedActivity.data.scheduled_time)}
                    </Text>
                  </View>
                  <View style={styles.detailRowItem}>
                    <Text style={styles.detailRowKey}>Status</Text>
                    <StatusBadge status={selectedActivity.data.status || 'CONFIRMED'} size="sm" />
                  </View>
                  <View style={styles.detailRowItem}>
                    <Text style={styles.detailRowKey}>Payment</Text>
                    <Text style={styles.detailRowVal}>
                      {selectedActivity.data.price_amount > 0
                        ? `₹${Math.round(selectedActivity.data.price_amount)} (${selectedActivity.data.payment_status || 'PENDING'})`
                        : 'Plan Covered'}
                    </Text>
                  </View>
                  {selectedActivity.data.notes ? (
                    <View style={styles.detailRowItem}>
                      <Text style={styles.detailRowKey}>Notes</Text>
                      <Text style={styles.detailRowVal}>{selectedActivity.data.notes}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            )}

            {selectedActivity?.kind === 'DELIVERY' && (
              <View>
                <View style={styles.detailHeader}>
                  <View style={styles.swapIconBubble}>
                    <Ionicons name="flash" size={20} color={PALETTE.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.detailTitle}>
                      {selectedActivity.data.request_type === 'DISASTER_EMERGENCY'
                        ? 'Disaster Emergency Battery Rescue'
                        : 'Roadside Battery Delivery'}
                    </Text>
                    <Text style={styles.detailSub}>
                      Dispatch ID: SOS-{selectedActivity.data.id} • {formatWhen(selectedActivity.data.created_at)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.detailCloseBtn}
                    onPress={() => setSelectedActivity(null)}
                  >
                    <Ionicons name="close" size={19} color={PALETTE.text} />
                  </TouchableOpacity>
                </View>

                <View style={styles.detailRowsCard}>
                  <View style={styles.detailRowItem}>
                    <Text style={styles.detailRowKey}>Location</Text>
                    <Text style={styles.detailRowVal}>{selectedActivity.data.location_address}</Text>
                  </View>
                  <View style={styles.detailRowItem}>
                    <Text style={styles.detailRowKey}>Dispatch Hub</Text>
                    <Text style={styles.detailRowVal}>
                      {selectedActivity.data.station_name || 'Nearest Sonitpur Station'}
                    </Text>
                  </View>
                  <View style={styles.detailRowItem}>
                    <Text style={styles.detailRowKey}>Status</Text>
                    <StatusBadge status={selectedActivity.data.status} size="sm" />
                  </View>
                  <View style={styles.detailRowItem}>
                    <Text style={styles.detailRowKey}>Delivery Fee</Text>
                    <Text style={styles.detailRowVal}>
                      {selectedActivity.data.fee_inr > 0
                        ? `₹${Math.round(selectedActivity.data.fee_inr)}`
                        : 'FREE Rescue'}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            <TouchableOpacity
              style={styles.detailDoneBtn}
              onPress={() => setSelectedActivity(null)}
            >
              <Text style={styles.detailDoneText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  detailBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  detailSheet: {
    backgroundColor: PALETTE.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
  },
  detailHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    marginBottom: 14,
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  detailTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: PALETTE.text,
  },
  detailSub: {
    fontSize: 12,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  detailCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  detailStatBox: {
    flex: 1,
    backgroundColor: PALETTE.primarySoft,
    borderWidth: 1,
    borderColor: PALETTE.primaryBorder,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  detailStatLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: PALETTE.textMuted,
    marginBottom: 2,
  },
  detailStatVal: {
    fontSize: 18,
    fontWeight: '900',
    color: PALETTE.text,
  },
  detailRowsCard: {
    backgroundColor: PALETTE.surfaceMuted,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 16,
  },
  detailRowItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.divider,
    gap: 12,
  },
  detailRowKey: {
    fontSize: 12.5,
    fontWeight: '600',
    color: PALETTE.textMuted,
  },
  detailRowVal: {
    fontSize: 13,
    fontWeight: '700',
    color: PALETTE.text,
    flexShrink: 1,
    textAlign: 'right',
  },
  detailDoneBtn: {
    backgroundColor: PALETTE.primary,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  detailDoneText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  safeArea: {
    flex: 1,
    backgroundColor: PALETTE.bg,
  },
  topHeaderContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
  },
  headerLeftCol: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 25,
    fontWeight: '900',
    color: PALETTE.text,
    letterSpacing: -0.5,
  },
  headerSubtitle: {
    fontSize: 12.5,
    color: PALETTE.textMuted,
    fontWeight: '500',
    marginTop: 2,
  },
  refreshBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.border,
    justifyContent: 'center',
    alignItems: 'center',
  },

  segmentedContainer: {
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  segmentedSwitcher: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    padding: 3,
    borderRadius: 14,
  },
  tabPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 11,
  },
  tabPillActive: {
    backgroundColor: PALETTE.surface,
  },
  tabPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: PALETTE.textMuted,
  },
  tabPillTextActive: {
    color: PALETTE.text,
    fontWeight: '800',
  },

  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 112,
  },

  // Delivery Cards
  deliveryCard: {
    backgroundColor: PALETTE.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: PALETTE.border,
    marginBottom: 14,
    gap: 12,
  },
  deliveryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  deliveryTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  deliveryIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deliveryTypeTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: PALETTE.text,
  },
  deliveryDateSub: {
    fontSize: 11.5,
    color: PALETTE.textMuted,
    marginTop: 1,
  },
  deliveryStatusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  deliveryStatusText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PALETTE.surfaceMuted,
    borderWidth: 1,
    borderColor: PALETTE.divider,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  stepCol: {
    alignItems: 'center',
    gap: 4,
  },
  stepCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepCircleDone: {
    backgroundColor: PALETTE.primary,
  },
  stepCircleActive: {
    backgroundColor: PALETTE.amber,
  },
  stepConnector: {
    flex: 1,
    height: 2,
    backgroundColor: '#E2E8F0',
    marginBottom: 14,
    marginHorizontal: 4,
  },
  stepConnectorDone: {
    backgroundColor: PALETTE.primary,
  },
  stepLabelDone: {
    fontSize: 10.5,
    fontWeight: '700',
    color: PALETTE.primaryDark,
  },
  stepLabelActive: {
    fontSize: 10.5,
    fontWeight: '800',
    color: PALETTE.amber,
  },
  stepLabelIdle: {
    fontSize: 10.5,
    fontWeight: '600',
    color: PALETTE.textMuted,
  },

  detailsWell: {
    backgroundColor: PALETTE.surfaceMuted,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: PALETTE.divider,
    gap: 7,
  },
  detailLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  detailText: {
    flex: 1,
    fontSize: 12.5,
    color: PALETTE.textSecondary,
    fontWeight: '500',
  },
  deliveryFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  deliveryMetaPills: {
    flexDirection: 'row',
    gap: 8,
  },
  metaChip: {
    backgroundColor: PALETTE.surfaceMuted,
    borderWidth: 1,
    borderColor: PALETTE.border,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  metaChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: PALETTE.textSecondary,
  },
  cancelSmallBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: PALETTE.dangerSoft,
    borderWidth: 1,
    borderColor: PALETTE.dangerBorder,
  },
  cancelSmallText: {
    fontSize: 12,
    fontWeight: '700',
    color: PALETTE.danger,
  },

  // Swap Cards
  swapItemCard: {
    backgroundColor: PALETTE.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: PALETTE.border,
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
    flex: 1,
  },
  swapIconBubble: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: PALETTE.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  swapStationName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: PALETTE.text,
  },
  swapDateText: {
    fontSize: 11.5,
    color: PALETTE.textMuted,
    marginTop: 2,
  },
  energyDispensedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PALETTE.primarySoft,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  energyDispensedText: {
    fontSize: 12,
    fontWeight: '800',
    color: PALETTE.primaryDark,
  },
  swapCardDivider: {
    height: 1,
    backgroundColor: PALETTE.divider,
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
    color: PALETTE.textMuted,
    letterSpacing: 0.4,
    marginBottom: 3,
  },
  swapMetricVal: {
    fontSize: 14.5,
    fontWeight: '800',
    color: PALETTE.text,
  },
  swapMetricValGreen: {
    fontSize: 14.5,
    fontWeight: '800',
    color: PALETTE.primary,
  },

  // Transactions Card
  txCard: {
    backgroundColor: PALETTE.surface,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: PALETTE.border,
    marginBottom: 12,
  },
  txCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  txIconBubble: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: PALETTE.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  txInfoCol: {
    flex: 1,
    marginRight: 8,
  },
  txTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PALETTE.text,
    marginBottom: 2,
  },
  txDate: {
    fontSize: 11.5,
    color: PALETTE.textMuted,
  },
  txAmountCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  txAmountText: {
    fontSize: 15.5,
    fontWeight: '900',
    color: PALETTE.text,
  },
});
