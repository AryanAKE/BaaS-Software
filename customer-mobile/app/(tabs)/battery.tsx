/**
 * BaaS Customer Mobile — Professional & Minimal Battery Monitor Tab
 * - Clean precision SOC summary card (no bulky graphics)
 * - 2x2 executive BMS metrics grid (SOH, Voltage, Temp, Current)
 * - Clean segmented tabs: Telemetry | Passport | History | Alerts
 * - Live WebSocket telemetry stream with manual refresh/reconnect
 */
import React, { useState, useMemo } from 'react';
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
import { useQuery } from '@tanstack/react-query';

import { batteryApi, reservationApi } from '../../src/services/api';
import { useBatteryWebSocket } from '../../src/services/websocket';
import { StatusBadge } from '../../src/components/StatusBadge';
import { EmptyState } from '../../src/components/EmptyState';
import { AnimatedGaugeBar, useSmoothNumber } from '../../src/components/AnimatedTelemetry';
import { estimateRangeKm, resolveEvSpecBand } from '../../src/utils/evSpecs';

export default function BatteryScreen() {
  const [activeSegment, setActiveSegment] = useState<'TELEMETRY' | 'PASSPORT' | 'HISTORY' | 'ALERTS'>('TELEMETRY');
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);

  const {
    data: battery,
    refetch: refetchBattery,
  } = useQuery({
    queryKey: ['myCurrentBatteryDetailed'],
    queryFn: () => batteryApi.getMyCurrentBattery(),
    staleTime: 10000,
    refetchInterval: 15000,
  });

  const batteryUid = battery?.battery_uid;

  const {
    isConnected: isWsConnected,
    liveTelemetry,
    liveAlerts,
    reconnect: reconnectWs,
  } = useBatteryWebSocket(batteryUid);

  const {
    data: restTelemetry = [],
    refetch: refetchTelemetry,
  } = useQuery({
    queryKey: ['batteryTelemetry', batteryUid],
    queryFn: () => (batteryUid ? batteryApi.getBatteryTelemetry(batteryUid, 20) : []),
    enabled: !!batteryUid,
    refetchInterval: isWsConnected ? false : 15000,
  });

  const {
    data: restAlerts = [],
    refetch: refetchAlerts,
  } = useQuery({
    queryKey: ['batteryAlerts', batteryUid],
    queryFn: () => (batteryUid ? batteryApi.getBatteryAlerts(batteryUid) : []),
    enabled: !!batteryUid,
  });

  const {
    data: swapHistory = [],
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ['mySwapHistoryForBattery'],
    queryFn: () => reservationApi.listMySwapHistory(),
    staleTime: 30000,
  });

  const combinedAlerts = useMemo(() => {
    const map = new Map<number, any>();
    liveAlerts.forEach((a) => map.set(a.id, a));
    restAlerts.forEach((a) => {
      if (!map.has(a.id)) map.set(a.id, a);
    });
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
  }, [liveAlerts, restAlerts]);

  const rawSoc = liveTelemetry?.soc ?? battery?.soc ?? null;
  const rawSoh = liveTelemetry?.soh ?? battery?.soh ?? null;
  const rawVoltage = liveTelemetry?.voltage ?? battery?.nominal_voltage ?? null;
  const rawCurrent = liveTelemetry?.current ?? null;
  const rawTemp = liveTelemetry?.temperature ?? null;
  const rawCycles = battery?.charge_cycles ?? null;

  const smoothSoc = useSmoothNumber(rawSoc);
  const smoothSoh = useSmoothNumber(rawSoh);
  const smoothVoltage = useSmoothNumber(rawVoltage);
  const smoothTemp = useSmoothNumber(rawTemp);
  const smoothCycles = useSmoothNumber(rawCycles);

  const isCharging = liveTelemetry?.is_charging ?? battery?.status === 'CHARGING';
  const packCapacityKwh = battery?.capacity_kwh ?? 2.9;
  const evSpecBand = resolveEvSpecBand(packCapacityKwh);
  const estRangeKm = smoothSoc !== null ? estimateRangeKm(smoothSoc, packCapacityKwh) : null;

  const onRefreshAll = async () => {
    setIsManualRefreshing(true);
    try {
      await Promise.allSettled([
        refetchBattery(),
        refetchTelemetry(),
        refetchAlerts(),
        refetchHistory(),
      ]);
      if (!isWsConnected) reconnectWs();
    } finally {
      setIsManualRefreshing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isManualRefreshing} onRefresh={onRefreshAll} tintColor="#16A34A" colors={['#16A34A']} />
        }
      >
        {/* ── 1. Clean Executive Header ── */}
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.pageTitle}>Battery</Text>
            <Text style={styles.pageSub}>
              {battery?.battery_uid || 'BAT-0001'} • {battery?.battery_type || 'LFP_48V_30AH'}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.streamPill, isWsConnected ? styles.streamLive : styles.streamPoll]}
            onPress={onRefreshAll}
            activeOpacity={0.8}
          >
            <View style={[styles.streamDot, { backgroundColor: isWsConnected ? '#16A34A' : '#D97706' }]} />
            <Text style={[styles.streamText, { color: isWsConnected ? '#15803D' : '#B45309' }]}>
              {isWsConnected ? 'LIVE BMS STREAM' : 'POLLING'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* ── 2. Minimal SOC Hero Card ── */}
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View>
              <Text style={styles.heroLabel}>STATE OF CHARGE</Text>
              <View style={styles.socLine}>
                <Text style={styles.socNumber}>
                  {smoothSoc !== null ? smoothSoc.toFixed(0) : '--'}
                </Text>
                <Text style={styles.socPercent}>%</Text>
              </View>
            </View>
            <StatusBadge status={battery?.status || (isCharging ? 'CHARGING' : 'IN_USE')} />
          </View>

          <AnimatedGaugeBar
            percent={smoothSoc ?? 0}
            fillColor="#16A34A"
            trackStyle={styles.progressTrack}
            fillStyle={styles.progressFill}
            minPercent={6}
          />

          <View style={styles.heroFooter}>
            <Text style={styles.heroFooterText}>
              Est. Range: <Text style={styles.heroFooterBold}>{estRangeKm !== null ? `${estRangeKm} km` : '--'}</Text>
            </Text>
            <Text style={styles.heroFooterText}>
              Capacity: <Text style={styles.heroFooterBold}>{battery?.capacity_kwh !== undefined ? `${battery.capacity_kwh.toFixed(1)} kWh` : '--'}</Text>
            </Text>
          </View>
        </View>

        {/* ── 3. Clean 2x2 BMS Telemetry Grid (Voltage, Temp, SOH, Charge Cycles) ── */}
        <View style={styles.gridRow}>
          <View style={styles.metricCard}>
            <Text style={styles.metricLabel}>VOLTAGE</Text>
            <Text style={styles.metricVal}>
              {smoothVoltage !== null ? `${smoothVoltage.toFixed(1)} V` : '--'}
            </Text>
            <Text style={styles.metricNote}>
              {battery?.nominal_voltage !== undefined
                ? `${battery.nominal_voltage.toFixed(0)}V nominal (${evSpecBand.voltageRange})`
                : `Band ${evSpecBand.voltageRange}`}
            </Text>
          </View>
          <View style={styles.metricCard}>
            <Text style={styles.metricLabel}>TEMPERATURE</Text>
            <Text style={[styles.metricVal, smoothTemp !== null && smoothTemp >= 45 && { color: '#DC2626' }]}>
              {smoothTemp !== null ? `${smoothTemp.toFixed(1)}°C` : '--'}
            </Text>
            <Text style={styles.metricNote}>Safe 20–45°C</Text>
          </View>
        </View>

        <View style={[styles.gridRow, { marginBottom: 18 }]}>
          <View style={styles.metricCard}>
            <Text style={styles.metricLabel}>BATTERY HEALTH (SOH)</Text>
            <Text style={styles.metricVal}>
              {smoothSoh !== null ? `${smoothSoh.toFixed(1)}%` : '--'}
            </Text>
            <Text style={styles.metricNote}>Optimal grade</Text>
          </View>
          <View style={styles.metricCard}>
            <Text style={styles.metricLabel}>CHARGE CYCLES</Text>
            <Text style={styles.metricVal}>
              {smoothCycles !== null ? `${Math.round(smoothCycles)}` : '--'}
            </Text>
            <Text style={styles.metricNote}>Lifetime cycles</Text>
          </View>
        </View>

        {/* ── 4. Segmented Tab Bar ── */}
        <View style={styles.segmentBar}>
          {(['TELEMETRY', 'PASSPORT', 'HISTORY', 'ALERTS'] as const).map((seg) => {
            const active = activeSegment === seg;
            const label =
              seg === 'TELEMETRY'
                ? 'Telemetry'
                : seg === 'PASSPORT'
                ? 'Passport'
                : seg === 'HISTORY'
                ? 'History'
                : `Alerts${combinedAlerts.length > 0 ? ` (${combinedAlerts.length})` : ''}`;
            return (
              <TouchableOpacity
                key={seg}
                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                onPress={() => setActiveSegment(seg)}
                activeOpacity={0.8}
              >
                <Text style={[styles.segmentBtnText, active && styles.segmentBtnTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ── 5. Section Content ── */}
        {activeSegment === 'TELEMETRY' && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Recent BMS Packets</Text>
              <Text style={styles.sectionMeta}>{restTelemetry.length} logged</Text>
            </View>
            {restTelemetry.length > 0 ? (
              restTelemetry.slice(0, 8).map((t, idx) => (
                <View key={t.id || idx} style={[styles.dataRow, idx > 0 && styles.dataRowBorder]}>
                  <Text style={styles.rowTime}>
                    {t.recorded_at
                      ? new Date(t.recorded_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : `#${idx + 1}`}
                  </Text>
                  <Text style={styles.rowReading}>{t.voltage.toFixed(1)}V</Text>
                  <Text style={styles.rowReading}>{t.temperature.toFixed(1)}°C</Text>
                  <View style={styles.socBadge}>
                    <Text style={styles.socBadgeText}>{t.soc.toFixed(0)}%</Text>
                  </View>
                </View>
              ))
            ) : (
              <EmptyState
                icon="analytics-outline"
                title="No Telemetry Yet"
                description="Sensor readings stream automatically once the BMS simulator runs."
              />
            )}
          </View>
        )}

        {activeSegment === 'PASSPORT' && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>DIGITAL PRODUCT PASSPORT</Text>
              <Ionicons name="shield-checkmark" size={17} color="#16A34A" />
            </View>
            {[
              ['Battery UID', battery?.battery_uid || '--'],
              ['Manufacturer', battery?.manufacturer || '--'],
              ['Model', battery?.model_name || '--'],
              ['Chemistry', battery?.battery_type || '--'],
              ['Capacity', battery?.capacity_kwh !== undefined ? `${battery.capacity_kwh.toFixed(2)} kWh` : '--'],
              ['Nominal Voltage', battery?.nominal_voltage !== undefined ? `${battery.nominal_voltage.toFixed(1)} V` : '--'],
              ['Current Draw', rawCurrent !== null ? `${rawCurrent.toFixed(1)} A` : '--'],
              ['Charge Cycles', rawCycles !== null ? `${rawCycles} cycles` : '--'],
            ].map(([label, val], idx) => (
              <View key={label} style={[styles.specRow, idx > 0 && styles.dataRowBorder]}>
                <Text style={styles.specLabel}>{label}</Text>
                <Text style={styles.specVal}>{val}</Text>
              </View>
            ))}
          </View>
        )}

        {activeSegment === 'HISTORY' && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Swap History</Text>
              <Text style={styles.sectionMeta}>{swapHistory.length} swaps</Text>
            </View>
            {swapHistory.length > 0 ? (
              swapHistory.map((swap, idx) => (
                <View key={swap.id} style={[styles.dataRow, idx > 0 && styles.dataRowBorder]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.swapTitle}>{swap.station_name || `Station #${swap.station_id}`}</Text>
                    <Text style={styles.swapDate}>
                      {new Date(swap.created_at).toLocaleDateString('en-IN', {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  </View>
                  <Text style={styles.rowReading}>{(swap.battery_given_soc ?? 95).toFixed(0)}% SOC</Text>
                  <Text style={styles.swapPrice}>
                    {swap.amount_charged ? `₹${swap.amount_charged.toFixed(0)}` : 'Plan'}
                  </Text>
                </View>
              ))
            ) : (
              <EmptyState
                icon="repeat-outline"
                title="No Swaps Yet"
                description="Completed battery swaps appear here."
              />
            )}
          </View>
        )}

        {activeSegment === 'ALERTS' && (
          <View style={styles.sectionCard}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>HARDWARE SAFETY</Text>
              <Ionicons name="shield-outline" size={17} color="#16A34A" />
            </View>
            {combinedAlerts.length > 0 ? (
              combinedAlerts.map((alert, idx) => (
                <View key={alert.id} style={[styles.dataRow, idx > 0 && styles.dataRowBorder]}>
                  <View style={{ flex: 1, marginRight: 8 }}>
                    <Text style={styles.swapTitle}>{alert.alert_type}</Text>
                    <Text style={styles.swapDate}>{alert.message}</Text>
                  </View>
                  <StatusBadge status={alert.severity} size="sm" />
                </View>
              ))
            ) : (
              <View style={styles.nominalBox}>
                <Ionicons name="checkmark-circle" size={28} color="#16A34A" />
                <Text style={styles.nominalTitle}>All Safety Parameters Normal</Text>
                <Text style={styles.nominalSub}>No thermal or voltage faults detected.</Text>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F6F8F7' },
  scrollContent: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 112 },

  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  pageTitle: { fontSize: 26, fontWeight: '900', color: '#0F172A', letterSpacing: -0.5 },
  pageSub: { fontSize: 12.5, fontWeight: '600', color: '#64748B', marginTop: 2 },
  streamPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  streamLive: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
  streamPoll: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  streamDot: { width: 7, height: 7, borderRadius: 4 },
  streamText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.4 },

  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  heroLabel: { fontSize: 11, fontWeight: '800', color: '#64748B', letterSpacing: 0.6 },
  socLine: { flexDirection: 'row', alignItems: 'baseline', marginTop: 2 },
  socNumber: { fontSize: 42, fontWeight: '900', color: '#0F172A', letterSpacing: -1.5 },
  socPercent: { fontSize: 20, fontWeight: '700', color: '#16A34A', marginLeft: 2 },
  progressTrack: { height: 7, borderRadius: 999, backgroundColor: '#E2E8F0', overflow: 'hidden', marginBottom: 12 },
  progressFill: { height: '100%', backgroundColor: '#16A34A', borderRadius: 999 },
  heroFooter: { flexDirection: 'row', justifyContent: 'space-between' },
  heroFooterText: { fontSize: 12.5, color: '#64748B', fontWeight: '500' },
  heroFooterBold: { fontWeight: '800', color: '#0F172A' },

  gridRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  metricCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  metricLabel: { fontSize: 10.5, fontWeight: '800', color: '#64748B', letterSpacing: 0.5 },
  metricVal: { fontSize: 22, fontWeight: '900', color: '#0F172A', marginTop: 4, marginBottom: 2 },
  metricNote: { fontSize: 11.5, color: '#64748B', fontWeight: '500' },

  segmentBar: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 3,
    marginBottom: 14,
  },
  segmentBtn: { flex: 1, paddingVertical: 8, borderRadius: 11, alignItems: 'center' },
  segmentBtnActive: { backgroundColor: '#FFFFFF' },
  segmentBtnText: { fontSize: 12, fontWeight: '700', color: '#64748B' },
  segmentBtnTextActive: { color: '#0F172A', fontWeight: '800' },

  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  sectionTitle: { fontSize: 13.5, fontWeight: '800', color: '#0F172A', letterSpacing: 0.3 },
  sectionMeta: { fontSize: 12, fontWeight: '600', color: '#64748B' },

  dataRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 11 },
  dataRowBorder: { borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  rowTime: { fontSize: 12.5, fontWeight: '600', color: '#64748B', width: 70 },
  rowReading: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  socBadge: { backgroundColor: '#DCFCE7', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  socBadgeText: { fontSize: 11.5, fontWeight: '800', color: '#15803D' },

  specRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 11 },
  specLabel: { fontSize: 13, color: '#64748B', fontWeight: '500' },
  specVal: { fontSize: 13, color: '#0F172A', fontWeight: '700' },

  swapTitle: { fontSize: 13.5, fontWeight: '700', color: '#0F172A' },
  swapDate: { fontSize: 11.5, color: '#64748B', marginTop: 2 },
  swapPrice: { fontSize: 13, fontWeight: '800', color: '#16A34A', marginLeft: 10 },

  nominalBox: { alignItems: 'center', paddingVertical: 20 },
  nominalTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A', marginTop: 8 },
  nominalSub: { fontSize: 12.5, color: '#64748B', marginTop: 3 },
});
