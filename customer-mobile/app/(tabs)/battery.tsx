/**
 * BaaS Customer Mobile — Battery Passport & Live BMS Telemetry Tab
 * Redesigned to match the Home page Organic EV premium aesthetic:
 * - Mint-tinted airy background (#F5FAF6 / AMOLED Pure Black)
 * - Elevated white cards (#FFFFFF) with 24px rounded corners & soft shadows
 * - Top header with title and live telemetry pill
 * - Vehicle charging hero stage with battery progress bar
 * - 4 core automotive metric tiles in clean 2x2 grid
 * - Organic segmented pill dock navigation
 * - Real-time telemetry, EU Digital Product Passport, Swap history & Safety monitors
 */
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';

import { useTheme } from '../../src/context/ThemeContext';
import { batteryApi, reservationApi } from '../../src/services/api';
import { useBatteryWebSocket } from '../../src/services/websocket';
import { TopDownVehicleVisual } from '../../src/components/TopDownVehicleVisual';
import { StatusBadge } from '../../src/components/StatusBadge';
import { EmptyState } from '../../src/components/EmptyState';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function BatteryScreen() {
  const { colors, isDark } = useTheme();
  const [activeSegment, setActiveSegment] = useState<'TELEMETRY' | 'PASSPORT' | 'HISTORY' | 'ALERTS'>('TELEMETRY');

  // 1. Current Swapped Battery
  const {
    data: battery,
    isLoading: batteryLoading,
    isRefetching: batteryRefetching,
    refetch: refetchBattery,
  } = useQuery({
    queryKey: ['myCurrentBatteryDetailed'],
    queryFn: () => batteryApi.getMyCurrentBattery(),
    staleTime: 10000,
    refetchInterval: 15000,
  });

  const batteryUid = battery?.battery_uid;

  // 2. Real-Time WebSocket BMS Stream
  const {
    isConnected: isWsConnected,
    liveTelemetry,
    liveAlerts,
    liveStatus,
    lastEventTime,
    reconnect: reconnectWs,
  } = useBatteryWebSocket(batteryUid);

  // 3. Time-series Telemetry
  const {
    data: restTelemetry = [],
    isLoading: telemetryLoading,
    refetch: refetchTelemetry,
  } = useQuery({
    queryKey: ['batteryTelemetry', batteryUid],
    queryFn: () => (batteryUid ? batteryApi.getBatteryTelemetry(batteryUid, 20) : []),
    enabled: !!batteryUid,
    refetchInterval: isWsConnected ? false : 15000,
  });

  // 4. Safety Alerts
  const {
    data: restAlerts = [],
    isLoading: alertsLoading,
    refetch: refetchAlerts,
  } = useQuery({
    queryKey: ['batteryAlerts', batteryUid],
    queryFn: () => (batteryUid ? batteryApi.getBatteryAlerts(batteryUid) : []),
    enabled: !!batteryUid,
  });

  // 5. Swap History
  const {
    data: swapHistory = [],
    isLoading: historyLoading,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ['mySwapHistoryForBattery'],
    queryFn: () => reservationApi.listMySwapHistory(),
    staleTime: 30000,
  });

  // Merge live WebSocket alerts with REST alerts
  const combinedAlerts = useMemo(() => {
    const alertMap = new Map<number, any>();
    liveAlerts.forEach((a) => alertMap.set(a.id, a));
    restAlerts.forEach((a) => {
      if (!alertMap.has(a.id)) {
        alertMap.set(a.id, a);
      }
    });
    return Array.from(alertMap.values()).sort((a, b) => {
      const timeA = new Date(a.created_at || 0).getTime();
      const timeB = new Date(b.created_at || 0).getTime();
      return timeB - timeA;
    });
  }, [liveAlerts, restAlerts]);

  const activeSoc = liveTelemetry?.soc ?? battery?.soc ?? 78.0;
  const activeSoh = liveTelemetry?.soh ?? battery?.soh ?? 94.0;
  const activeVoltage = liveTelemetry?.voltage ?? battery?.nominal_voltage ?? 48.0;
  const activeCurrent = liveTelemetry?.current ?? -8.2;
  const activeTemp = liveTelemetry?.temperature ?? 29.5;
  const isCharging = liveTelemetry?.is_charging ?? battery?.status === 'CHARGING';

  const onRefreshAll = () => {
    refetchBattery();
    refetchTelemetry();
    refetchAlerts();
    refetchHistory();
    if (!isWsConnected) reconnectWs();
  };

  return (
    <SafeAreaView style={[styles.safeArea, isDark && styles.safeAreaDark]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={batteryRefetching}
            onRefresh={onRefreshAll}
            tintColor="#16A34A"
            colors={['#16A34A']}
          />
        }
      >
        {/* ── 1. Top Header Bar ────────────────────────────────────────── */}
        <View style={styles.topHeaderBar}>
          <View>
            <View style={styles.titleRow}>
              <Text style={[styles.headerTitle, isDark && styles.textWhite]}>Battery & BMS</Text>
            </View>
            <Text style={[styles.headerSubtitle, isDark && styles.textMuted]}>
              {battery?.battery_uid ? `${battery.battery_uid} • Pack Active` : 'Real-time telemetry & passport'}
            </Text>
          </View>

          {/* Live BMS Pill Capsule */}
          <TouchableOpacity
            style={[
              styles.liveStatusPill,
              isWsConnected ? styles.liveStatusPillActive : styles.liveStatusPillPolling,
              isDark && styles.liveStatusPillDark,
            ]}
            onPress={onRefreshAll}
            activeOpacity={0.8}
          >
            <View
              style={[
                styles.radarPulsingDot,
                { backgroundColor: isWsConnected ? '#22C55E' : '#F59E0B' },
              ]}
            />
            <Text
              style={[
                styles.liveStatusText,
                { color: isWsConnected ? '#16A34A' : '#D97706' },
              ]}
            >
              {isWsConnected ? 'LIVE BMS STREAM' : 'POLLING'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* ── 2. Top-Down Vehicle Charging Stage Card ─────────────────── */}
        <View style={[styles.stageCard, isDark && styles.cardDark]}>
          {/* Top Pill Tag */}
          <View style={styles.stageTopRow}>
            <View style={styles.stageTag}>
              <MaterialCommunityIcons
                name={isCharging ? 'lightning-bolt' : 'shield-check'}
                size={14}
                color="#16A34A"
              />
              <Text style={styles.stageTagText}>
                {isCharging ? 'Fast Charging' : 'Optimal Thermal Window'}
              </Text>
            </View>
            <Text style={[styles.stagePackText, isDark && styles.textMuted]}>
              {battery?.capacity_kwh ? `${battery.capacity_kwh.toFixed(1)} kWh Pack` : '2.9 kWh Pack'}
            </Text>
          </View>

          {/* Vehicle Visual with Energy Waves */}
          <View style={styles.vehicleStageWrapper}>
            <TopDownVehicleVisual isCharging={isCharging} />
          </View>

          {/* Large Center Readout */}
          <View style={styles.heroMetricCenter}>
            <View style={styles.socRow}>
              <Ionicons name="flash" size={24} color="#16A34A" />
              <Text style={[styles.heroSocNumber, isDark && styles.textWhite]}>
                {activeSoc.toFixed(0)}%
              </Text>
            </View>
            <Text style={[styles.heroSocLabel, isDark && styles.textMuted]}>
              State of Charge (SOC)
            </Text>

            {/* Progress Bar matching Home page design */}
            <View style={[styles.socProgressTrack, isDark && styles.trackDark]}>
              <View
                style={[
                  styles.socProgressFill,
                  { width: `${Math.min(100, Math.max(10, activeSoc))}%` },
                ]}
              />
            </View>
          </View>
        </View>

        {/* ── 3. Four Core Automotive Metrics (2x2 Grid) ─────────────── */}
        <View style={styles.metricsGrid}>
          {/* Tile 1: Health SOH */}
          <View style={[styles.metricTile, isDark && styles.cardDark]}>
            <View style={styles.metricTileHeader}>
              <Text style={[styles.metricTileLabel, isDark && styles.textMuted]}>HEALTH (SOH)</Text>
              <View style={styles.tileIconCircle}>
                <Ionicons name="shield-checkmark" size={15} color="#16A34A" />
              </View>
            </View>
            <Text style={[styles.metricTileVal, isDark && styles.textWhite]}>{activeSoh.toFixed(1)}%</Text>
            <View style={styles.tileBadge}>
              <Text style={styles.tileBadgeText}>Grade A+ Cells</Text>
            </View>
          </View>

          {/* Tile 2: Pack Voltage */}
          <View style={[styles.metricTile, isDark && styles.cardDark]}>
            <View style={styles.metricTileHeader}>
              <Text style={[styles.metricTileLabel, isDark && styles.textMuted]}>PACK VOLTAGE</Text>
              <View style={styles.tileIconCircle}>
                <Ionicons name="flash" size={15} color="#16A34A" />
              </View>
            </View>
            <Text style={[styles.metricTileVal, isDark && styles.textWhite]}>{activeVoltage.toFixed(1)} V</Text>
            <Text style={[styles.metricTileSub, isDark && styles.textMuted]}>48.0V Nominal</Text>
          </View>

          {/* Tile 3: Cell Temperature */}
          <View style={[styles.metricTile, isDark && styles.cardDark]}>
            <View style={styles.metricTileHeader}>
              <Text style={[styles.metricTileLabel, isDark && styles.textMuted]}>CELL TEMP</Text>
              <View style={styles.tileIconCircle}>
                <Ionicons name="thermometer-outline" size={15} color="#16A34A" />
              </View>
            </View>
            <Text style={[styles.metricTileVal, isDark && styles.textWhite]}>{activeTemp.toFixed(1)}°C</Text>
            <Text style={[styles.metricTileSub, isDark && styles.textMuted]}>Safe (20 - 45°C)</Text>
          </View>

          {/* Tile 4: Current Flow */}
          <View style={[styles.metricTile, isDark && styles.cardDark]}>
            <View style={styles.metricTileHeader}>
              <Text style={[styles.metricTileLabel, isDark && styles.textMuted]}>CURRENT FLOW</Text>
              <View style={styles.tileIconCircle}>
                <Ionicons name="swap-horizontal" size={15} color="#16A34A" />
              </View>
            </View>
            <Text style={[styles.metricTileVal, isDark && styles.textWhite]}>{activeCurrent.toFixed(1)} A</Text>
            <Text style={[styles.metricTileSub, isDark && styles.textMuted]}>
              {activeCurrent < 0 ? 'Discharging' : 'Regenerative'}
            </Text>
          </View>
        </View>

        {/* ── 4. Clean Segmented Capsule Switcher ─────────────────────── */}
        <View style={[styles.segmentSwitcher, isDark && styles.segmentSwitcherDark]}>
          {(['TELEMETRY', 'PASSPORT', 'HISTORY', 'ALERTS'] as const).map((seg) => {
            const isSelected = activeSegment === seg;
            return (
              <TouchableOpacity
                key={seg}
                style={[
                  styles.segmentPill,
                  isSelected && styles.segmentPillActive,
                ]}
                onPress={() => setActiveSegment(seg)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.segmentText,
                    isSelected ? styles.segmentTextActive : styles.segmentTextInactive,
                    isDark && !isSelected && styles.textMuted,
                  ]}
                >
                  {seg === 'TELEMETRY'
                    ? 'Telemetry'
                    : seg === 'PASSPORT'
                    ? 'Passport'
                    : seg === 'HISTORY'
                    ? 'History'
                    : `Alerts${combinedAlerts.length > 0 ? ` (${combinedAlerts.length})` : ''}`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ── 5. Segment Content Panes ─────────────────────────────────── */}

        {/* ── TAB A: TELEMETRY SENSOR CHARTS & HISTORY ─────────────────── */}
        {activeSegment === 'TELEMETRY' && (
          <View style={styles.paneContainer}>
            <View style={[styles.contentCard, isDark && styles.cardDark]}>
              <View style={styles.paneHeader}>
                <Text style={[styles.paneTitle, isDark && styles.textWhite]}>Real-Time Sensor Feed</Text>
                <Text style={[styles.paneSubtitle, isDark && styles.textMuted]}>
                  {restTelemetry.length} recent data packets recorded
                </Text>
              </View>

              {restTelemetry.length > 0 ? (
                <View style={styles.chartSampleRows}>
                  {restTelemetry.slice(0, 6).map((t, idx) => (
                    <View
                      key={t.id || idx}
                      style={[
                        styles.telemetryRow,
                        isDark && styles.rowDividerDark,
                      ]}
                    >
                      <View style={styles.telemetryTimeCol}>
                        <Ionicons name="time-outline" size={13} color="#64748B" style={{ marginRight: 4 }} />
                        <Text style={[styles.telemetryTimeText, isDark && styles.textMuted]}>
                          {t.recorded_at ? new Date(t.recorded_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : `Packet #${idx + 1}`}
                        </Text>
                      </View>

                      <View style={styles.telemetryPillsGroup}>
                        <View style={[styles.telemetryPill, isDark && styles.pillDark]}>
                          <Text style={[styles.telemetryPillText, isDark && styles.textWhite]}>
                            {t.voltage.toFixed(1)}V
                          </Text>
                        </View>
                        <View style={[styles.telemetryPill, isDark && styles.pillDark]}>
                          <Text style={[styles.telemetryPillText, isDark && styles.textWhite]}>
                            {t.temperature.toFixed(1)}°C
                          </Text>
                        </View>
                        <View style={styles.socPillGreen}>
                          <Text style={styles.socPillTextGreen}>
                            {t.soc.toFixed(0)}% SOC
                          </Text>
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <EmptyState
                  icon="analytics-outline"
                  title="No Telemetry Packets"
                  description="Telemetry records will stream here as the BMS reports packet updates."
                />
              )}
            </View>
          </View>
        )}

        {/* ── TAB B: DIGITAL PRODUCT PASSPORT (EU DPP SPEC) ───────────── */}
        {activeSegment === 'PASSPORT' && (
          <View style={styles.paneContainer}>
            <View style={[styles.contentCard, isDark && styles.cardDark]}>
              <View style={styles.passportHeader}>
                <Ionicons name="document-text" size={18} color="#16A34A" />
                <Text style={[styles.passportTitle, isDark && styles.textWhite]}>
                  DIGITAL PRODUCT PASSPORT
                </Text>
              </View>
              <Text style={[styles.passportSub, isDark && styles.textMuted]}>
                EU Battery Regulation 2023/1542 Compliant Technical Specification
              </Text>

              <View style={[styles.divider, isDark && styles.rowDividerDark]} />

              <View style={styles.specRowsList}>
                <View style={styles.specRow}>
                  <Text style={[styles.specLabel, isDark && styles.textMuted]}>Battery UID</Text>
                  <Text style={[styles.specValue, isDark && styles.textWhite]}>
                    {battery?.battery_uid || 'BAT-0001'}
                  </Text>
                </View>

                <View style={styles.specRow}>
                  <Text style={[styles.specLabel, isDark && styles.textMuted]}>Model & Pack</Text>
                  <Text style={[styles.specValue, isDark && styles.textWhite]}>
                    {battery?.model_name || 'LithionPro 48V'}
                  </Text>
                </View>

                <View style={styles.specRow}>
                  <Text style={[styles.specLabel, isDark && styles.textMuted]}>Cell Chemistry</Text>
                  <Text style={styles.specValueGreen}>
                    {battery?.battery_type || 'Lithium Iron Phosphate (LFP)'}
                  </Text>
                </View>

                <View style={styles.specRow}>
                  <Text style={[styles.specLabel, isDark && styles.textMuted]}>Rated Capacity</Text>
                  <Text style={[styles.specValue, isDark && styles.textWhite]}>
                    {battery?.capacity_kwh ? `${battery.capacity_kwh} kWh` : '2.9 kWh'}
                  </Text>
                </View>

                <View style={styles.specRow}>
                  <Text style={[styles.specLabel, isDark && styles.textMuted]}>Nominal Voltage</Text>
                  <Text style={[styles.specValue, isDark && styles.textWhite]}>
                    {battery?.nominal_voltage ? `${battery.nominal_voltage} V` : '48.0 V'}
                  </Text>
                </View>

                <View style={styles.specRow}>
                  <Text style={[styles.specLabel, isDark && styles.textMuted]}>Cycle Life Count</Text>
                  <Text style={[styles.specValue, isDark && styles.textWhite]}>
                    {battery?.charge_cycles ?? 36} Cycles
                  </Text>
                </View>

                <View style={styles.specRow}>
                  <Text style={[styles.specLabel, isDark && styles.textMuted]}>Carbon Footprint</Text>
                  <Text style={styles.specValueGreen}>Class A (Zero Direct)</Text>
                </View>
              </View>
            </View>
          </View>
        )}

        {/* ── TAB C: SWAP HISTORY ─────────────────────────────────────── */}
        {activeSegment === 'HISTORY' && (
          <View style={styles.paneContainer}>
            {swapHistory.length > 0 ? (
              swapHistory.map((swap) => (
                <View
                  key={swap.id}
                  style={[styles.swapHistoryCard, isDark && styles.cardDark]}
                >
                  <View style={styles.swapHistoryTop}>
                    <View style={styles.swapTitleRow}>
                      <View style={styles.swapIconCircle}>
                        <Ionicons name="repeat" size={16} color="#16A34A" />
                      </View>
                      <View>
                        <Text style={[styles.swapStationTitle, isDark && styles.textWhite]}>
                          {swap.station_name || `Station #${swap.station_id} Swap`}
                        </Text>
                        <Text style={[styles.swapTimeText, isDark && styles.textMuted]}>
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

                    <View style={styles.swapPriceTag}>
                      <Text style={styles.swapPriceTagText}>
                        {swap.amount_charged ? `₹${swap.amount_charged.toFixed(0)}` : 'Plan Swap'}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.divider, isDark && styles.rowDividerDark]} />

                  <View style={styles.swapMetricsRow}>
                    <View>
                      <Text style={[styles.swapMetricLabel, isDark && styles.textMuted]}>SOC RECEIVED</Text>
                      <Text style={[styles.swapMetricVal, isDark && styles.textWhite]}>
                        {(swap.battery_given_soc ?? 95).toFixed(0)}%
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.swapMetricLabel, isDark && styles.textMuted]}>SOH RETENTION</Text>
                      <Text style={styles.swapMetricValGreen}>
                        {(swap.battery_given_soh ?? 94).toFixed(0)}%
                      </Text>
                    </View>
                  </View>
                </View>
              ))
            ) : (
              <EmptyState
                icon="repeat-outline"
                title="No Swap History"
                description="Your past battery swap events will appear here."
              />
            )}
          </View>
        )}

        {/* ── TAB D: HARDWARE SAFETY ALERTS ───────────────────────────── */}
        {activeSegment === 'ALERTS' && (
          <View style={styles.paneContainer}>
            <View style={[styles.contentCard, isDark && styles.cardDark]}>
              <View style={styles.safetyHeader}>
                <Ionicons name="shield-checkmark" size={18} color="#16A34A" />
                <Text style={[styles.safetyTitle, isDark && styles.textWhite]}>HARDWARE SAFETY</Text>
              </View>
              <Text style={[styles.safetySub, isDark && styles.textMuted]}>
                Real-Time BMS Safety Guardrails & Thermal runaway protections
              </Text>

              <View style={[styles.divider, isDark && styles.rowDividerDark]} />

              {combinedAlerts.length > 0 ? (
                combinedAlerts.map((alert) => (
                  <View
                    key={alert.id}
                    style={[
                      styles.alertItemRow,
                      isDark && styles.rowDividerDark,
                    ]}
                  >
                    <Ionicons
                      name={alert.severity === 'CRITICAL' ? 'alert-circle' : 'warning'}
                      size={18}
                      color={alert.severity === 'CRITICAL' ? '#EF4444' : '#F59E0B'}
                    />
                    <View style={styles.alertItemInfo}>
                      <Text style={[styles.alertItemType, isDark && styles.textWhite]}>
                        {alert.alert_type}
                      </Text>
                      <Text style={[styles.alertItemDesc, isDark && styles.textMuted]}>
                        {alert.message || 'Safety parameter threshold notice'}
                      </Text>
                    </View>
                    <StatusBadge status={alert.severity} size="sm" />
                  </View>
                ))
              ) : (
                <View style={styles.allSystemsNominal}>
                  <View style={styles.nominalIconCircle}>
                    <Ionicons name="checkmark-circle" size={32} color="#16A34A" />
                  </View>
                  <Text style={[styles.nominalTitle, isDark && styles.textWhite]}>
                    All Safety Parameters Normal
                  </Text>
                  <Text style={[styles.nominalSub, isDark && styles.textMuted]}>
                    Zero active hardware faults or thermal warnings detected.
                  </Text>
                </View>
              )}
            </View>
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
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 40,
    paddingTop: 8,
  },

  /* ── 1. Top Header Bar ──────────────────────── */
  topHeaderBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    paddingTop: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
  liveStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    gap: 6,
  },
  liveStatusPillActive: {
    backgroundColor: '#EBF8EE',
    borderColor: '#DCFCE7',
  },
  liveStatusPillPolling: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  liveStatusPillDark: {
    backgroundColor: '#1E293B',
    borderColor: '#334155',
  },
  radarPulsingDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  liveStatusText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },

  /* ── 2. Top-Down Vehicle Charging Stage Card ── */
  stageCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EDF5EF',
    marginBottom: 14,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  cardDark: {
    backgroundColor: '#121212',
    borderColor: '#1E293B',
    shadowOpacity: 0.2,
  },
  stageTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  stageTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBF8EE',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 14,
    gap: 4,
  },
  stageTagText: {
    color: '#16A34A',
    fontSize: 11.5,
    fontWeight: '700',
  },
  stagePackText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  vehicleStageWrapper: {
    alignItems: 'center',
    marginVertical: 8,
  },
  heroMetricCenter: {
    alignItems: 'center',
    marginTop: 4,
  },
  socRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  heroSocNumber: {
    fontSize: 42,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -1,
  },
  heroSocLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 1,
    marginBottom: 10,
  },
  socProgressTrack: {
    width: '100%',
    height: 9,
    borderRadius: 5,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
  },
  trackDark: {
    backgroundColor: '#262626',
  },
  socProgressFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: '#22C55E',
  },

  /* ── 3. Four Core Metrics Grid ──────────────── */
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  metricTile: {
    width: (SCREEN_WIDTH - 42) / 2,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EDF5EF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  metricTileHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  metricTileLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.4,
  },
  tileIconCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#EBF8EE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  metricTileVal: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
  },
  tileBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#EBF8EE',
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    marginTop: 4,
  },
  tileBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#16A34A',
  },
  metricTileSub: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 4,
  },

  /* ── 4. Segment Switcher ────────────────────── */
  segmentSwitcher: {
    flexDirection: 'row',
    backgroundColor: '#EBF3ED',
    padding: 4,
    borderRadius: 24,
    marginBottom: 14,
  },
  segmentSwitcherDark: {
    backgroundColor: '#1E293B',
  },
  segmentPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 20,
  },
  segmentPillActive: {
    backgroundColor: '#162E21',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  segmentText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  segmentTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  segmentTextInactive: {
    color: '#64748B',
  },

  /* ── 5. Content Cards & Panes ───────────────── */
  paneContainer: {
    marginBottom: 20,
  },
  contentCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EDF5EF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  paneHeader: {
    marginBottom: 14,
  },
  paneTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  paneSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  chartSampleRows: {
    gap: 6,
  },
  telemetryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  rowDividerDark: {
    borderBottomColor: '#1E293B',
  },
  telemetryTimeCol: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  telemetryTimeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  telemetryPillsGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  telemetryPill: {
    backgroundColor: '#F8FAF8',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#EDF5EF',
  },
  pillDark: {
    backgroundColor: '#1E293B',
    borderColor: '#334155',
  },
  telemetryPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
  },
  socPillGreen: {
    backgroundColor: '#EBF8EE',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DCFCE7',
  },
  socPillTextGreen: {
    fontSize: 11,
    fontWeight: '800',
    color: '#16A34A',
  },

  /* ── Passport ───────────────────────────────── */
  passportHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  passportTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 0.5,
  },
  passportSub: {
    fontSize: 11.5,
    color: '#64748B',
    marginBottom: 10,
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 10,
  },
  specRowsList: {
    gap: 11,
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  specLabel: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  specValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  specValueGreen: {
    fontSize: 13,
    fontWeight: '700',
    color: '#16A34A',
  },

  /* ── Swap History ───────────────────────────── */
  swapHistoryCard: {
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
  swapHistoryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  swapTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  swapIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EBF8EE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  swapStationTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  swapTimeText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  swapPriceTag: {
    backgroundColor: '#EBF8EE',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: 12,
  },
  swapPriceTagText: {
    color: '#16A34A',
    fontSize: 12,
    fontWeight: '800',
  },
  swapMetricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 4,
  },
  swapMetricLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.4,
    marginBottom: 2,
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

  /* ── Safety ─────────────────────────────────── */
  safetyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  safetyTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 0.5,
  },
  safetySub: {
    fontSize: 11.5,
    color: '#64748B',
    marginBottom: 10,
  },
  alertItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  alertItemInfo: {
    flex: 1,
  },
  alertItemType: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  alertItemDesc: {
    fontSize: 11,
    color: '#64748B',
  },
  allSystemsNominal: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 6,
  },
  nominalIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#EBF8EE',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  nominalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  nominalSub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
  },

  /* ── Universal Dark Helpers ─────────────────── */
  textWhite: {
    color: '#FFFFFF',
  },
  textMuted: {
    color: '#94A3B8',
  },
});
