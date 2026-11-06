/**
 * BaaS Customer Mobile — Battery Passport & Live BMS Telemetry Tab
 * Visual style inspired by high-end modern EV automotive reference:
 * - Live BMS stream indicator banner with radar dot.
 * - Hero vertical battery capsule with animated EV green fill.
 * - 4-tile automotive metric cards (Health, Voltage, Temp, Current).
 * - Segmented capsule pill tab switcher (Telemetry, Passport, History, Alerts).
 * - Real-time WebSocket packet stream and Digital Product Passport specifications.
 * Modern Organic EV design (AMOLED Pure Black & Clean White).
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

import { useTheme } from '../../src/context/ThemeContext';
import { batteryApi, reservationApi } from '../../src/services/api';
import { useBatteryWebSocket } from '../../src/services/websocket';
import { BatteryGauge } from '../../src/components/BatteryGauge';
import { StatusBadge } from '../../src/components/StatusBadge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { EmptyState } from '../../src/components/EmptyState';
import { spacing, borderRadius } from '../../src/constants/theme';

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

  // 3. Time-series Telemetry (REST fallback & history)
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

  // 4. Safety Alerts (REST + WebSocket combined)
  const {
    data: restAlerts = [],
    isLoading: alertsLoading,
    refetch: refetchAlerts,
  } = useQuery({
    queryKey: ['batteryAlerts', batteryUid],
    queryFn: () => (batteryUid ? batteryApi.getBatteryAlerts(batteryUid) : []),
    enabled: !!batteryUid,
  });

  // 5. Swap History for Battery
  const {
    data: swapHistory = [],
    isLoading: historyLoading,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ['mySwapHistoryForBattery'],
    queryFn: () => reservationApi.listMySwapHistory(),
    staleTime: 30000,
  });

  // Merge live WebSocket alerts with REST alerts (avoid duplicate IDs)
  const combinedAlerts = useMemo(() => {
    const alertMap = new Map<number, any>();
    liveAlerts.forEach((a) => alertMap.set(a.id, a));
    restAlerts.forEach((a) => {
      if (!alertMap.has(a.id)) alertMap.set(a.id, a);
    });
    return Array.from(alertMap.values());
  }, [liveAlerts, restAlerts]);

  // Combined telemetry records: prepend live record if available
  const combinedTelemetry = useMemo(() => {
    if (liveTelemetry) {
      return [liveTelemetry, ...restTelemetry.filter((r) => r.id !== liveTelemetry.id)];
    }
    return restTelemetry;
  }, [liveTelemetry, restTelemetry]);

  const onRefresh = async () => {
    await Promise.allSettled([
      refetchBattery(),
      refetchTelemetry(),
      refetchAlerts(),
      refetchHistory(),
    ]);
    if (!isWsConnected) reconnectWs();
  };

  const formatTime = (isoString?: string) => {
    if (!isoString) return '--:--';
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return isoString;
    }
  };

  const formatDate = (isoString?: string) => {
    if (!isoString) return 'N/A';
    try {
      return new Date(isoString).toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return isoString;
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Top Header */}
      <View style={styles.topHeader}>
        <View>
          <Text style={[styles.screenTitle, { color: colors.text }]}>Battery BMS</Text>
          <Text style={[styles.screenSubtitle, { color: colors.textSecondary }]}>
            Live telemetry, passport specs and thermal safety monitoring
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={batteryRefetching}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* ── Real-Time Connection Status Indicator Banner ───────────────────── */}
        <TouchableOpacity
          style={[
            styles.streamStatusCard,
            {
              backgroundColor: isWsConnected ? colors.primarySubtle : colors.card,
              borderColor: isWsConnected ? colors.primary : colors.border,
            },
          ]}
          onPress={reconnectWs}
          activeOpacity={0.8}
        >
          <View style={styles.bannerLeft}>
            <View
              style={[
                styles.pulsingDot,
                { backgroundColor: isWsConnected ? colors.primary : colors.textMuted },
              ]}
            />
            <View>
              <Text
                style={[
                  styles.streamHeading,
                  { color: isWsConnected ? colors.primary : colors.text },
                ]}
              >
                {isWsConnected
                  ? 'LIVE BMS STREAM (WebSocket Active)'
                  : 'REST TELEMETRY (Periodic Polling)'}
              </Text>
              <Text style={[styles.streamTimestamp, { color: colors.textSecondary }]}>
                {isWsConnected
                  ? lastEventTime
                    ? `Last tick: ${lastEventTime.toLocaleTimeString()}`
                    : 'Awaiting BMS broadcast tick...'
                  : 'Tap to connect live WebSocket stream'}
              </Text>
            </View>
          </View>

          <View style={[styles.streamIconCircle, { backgroundColor: colors.surface }]}>
            <Ionicons
              name={isWsConnected ? 'radio' : 'cloud-offline-outline'}
              size={16}
              color={isWsConnected ? colors.primary : colors.textSecondary}
            />
          </View>
        </TouchableOpacity>

        {/* ── Hero Battery Gauge Card with Capsule ───────────────────────────── */}
        {batteryLoading ? (
          <SkeletonLoader height={240} borderRadiusValue={borderRadius.lg} style={{ marginBottom: spacing.lg }} />
        ) : (
          <BatteryGauge
            battery={battery ? { ...battery, status: (liveStatus as any) || battery.status } : null}
            telemetry={liveTelemetry || combinedTelemetry[0] || null}
            compact={false}
            isLive={isWsConnected}
          />
        )}

        {/* ── Capsule Segmented Control Bar ──────────────────────────────────── */}
        <View style={[styles.segmentCapsuleBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity
            style={[
              styles.segmentPill,
              activeSegment === 'TELEMETRY' && [styles.segmentPillActive, { backgroundColor: isDark ? '#1F1F1F' : colors.primarySubtle }],
            ]}
            onPress={() => setActiveSegment('TELEMETRY')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.segmentPillText,
                { color: activeSegment === 'TELEMETRY' ? colors.primary : colors.textSecondary },
              ]}
            >
              Telemetry
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.segmentPill,
              activeSegment === 'PASSPORT' && [styles.segmentPillActive, { backgroundColor: isDark ? '#1F1F1F' : colors.primarySubtle }],
            ]}
            onPress={() => setActiveSegment('PASSPORT')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.segmentPillText,
                { color: activeSegment === 'PASSPORT' ? colors.primary : colors.textSecondary },
              ]}
            >
              Passport
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.segmentPill,
              activeSegment === 'HISTORY' && [styles.segmentPillActive, { backgroundColor: isDark ? '#1F1F1F' : colors.primarySubtle }],
            ]}
            onPress={() => setActiveSegment('HISTORY')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.segmentPillText,
                { color: activeSegment === 'HISTORY' ? colors.primary : colors.textSecondary },
              ]}
            >
              History
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.segmentPill,
              activeSegment === 'ALERTS' && [styles.segmentPillActive, { backgroundColor: isDark ? '#1F1F1F' : colors.primarySubtle }],
            ]}
            onPress={() => setActiveSegment('ALERTS')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.segmentPillText,
                { color: activeSegment === 'ALERTS' ? colors.primary : colors.textSecondary },
              ]}
            >
              Alerts {combinedAlerts.length > 0 ? `(${combinedAlerts.length})` : ''}
            </Text>
          </TouchableOpacity>
        </View>

        {/* ── Segment 1: Live Telemetry Stream ─────────────────────────────────── */}
        {activeSegment === 'TELEMETRY' && (
          <View>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>
                BMS TELEMETRY TICKS ({combinedTelemetry.length})
              </Text>
              <View style={styles.liveStreamBadge}>
                <View
                  style={[
                    styles.streamDotMini,
                    { backgroundColor: isWsConnected ? colors.primary : colors.textMuted },
                  ]}
                />
                <Text
                  style={[
                    styles.streamTagText,
                    { color: isWsConnected ? colors.primary : colors.textSecondary },
                  ]}
                >
                  {isWsConnected ? 'WEBSOCKET' : 'REST'}
                </Text>
              </View>
            </View>

            {telemetryLoading && !liveTelemetry ? (
              <SkeletonLoader height={70} borderRadiusValue={borderRadius.lg} />
            ) : combinedTelemetry.length > 0 ? (
              combinedTelemetry.slice(0, 10).map((record) => {
                const isDischarging = record.current < 0;
                return (
                  <View
                    key={record.id}
                    style={[styles.telemetryCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                  >
                    <View style={styles.telemLeft}>
                      <View
                        style={[
                          styles.telemIconCircle,
                          {
                            backgroundColor: record.is_charging
                              ? colors.primarySubtle
                              : colors.surface,
                          },
                        ]}
                      >
                        <Ionicons
                          name={record.is_charging ? 'flash' : isDischarging ? 'car' : 'pause'}
                          size={16}
                          color={record.is_charging ? colors.primary : colors.textSecondary}
                        />
                      </View>
                      <View>
                        <Text style={[styles.telemTime, { color: colors.text }]}>
                          {formatTime(record.recorded_at)}
                        </Text>
                        <Text style={[styles.telemMode, { color: colors.textSecondary }]}>
                          {record.is_charging ? 'Station Charging' : isDischarging ? 'Vehicle Draw' : 'Standby Pack'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.telemStats}>
                      <View style={styles.telemStatCol}>
                        <Text style={[styles.telemVal, { color: colors.primary }]}>
                          {record.soc.toFixed(1)}%
                        </Text>
                        <Text style={[styles.telemSub, { color: colors.textMuted }]}>SOC</Text>
                      </View>
                      <View style={styles.telemStatCol}>
                        <Text
                          style={[
                            styles.telemVal,
                            { color: record.temperature >= 45 ? colors.danger : colors.text },
                          ]}
                        >
                          {record.temperature.toFixed(1)}°C
                        </Text>
                        <Text style={[styles.telemSub, { color: colors.textMuted }]}>TEMP</Text>
                      </View>
                      <View style={styles.telemStatCol}>
                        <Text style={[styles.telemVal, { color: colors.text }]}>
                          {record.voltage.toFixed(1)}V
                        </Text>
                        <Text style={[styles.telemSub, { color: colors.textMuted }]}>VOLTS</Text>
                      </View>
                    </View>
                  </View>
                );
              })
            ) : (
              <EmptyState
                icon="pulse-outline"
                title="No Telemetry Stream"
                description={
                  battery
                    ? 'Awaiting telemetry tick from vehicle BMS or station rack...'
                    : 'Swap a battery at any station to initiate live BMS telemetry.'
                }
              />
            )}
          </View>
        )}

        {/* ── Segment 2: Battery Passport Specifications ──────────────────────── */}
        {activeSegment === 'PASSPORT' && (
          <View>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>
                DIGITAL PRODUCT PASSPORT (DPP SPECIFICATIONS)
              </Text>
            </View>

            {battery ? (
              <View style={[styles.passportCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.passportRow}>
                  <Text style={[styles.passportLabel, { color: colors.textSecondary }]}>Battery UID</Text>
                  <Text style={[styles.passportValue, { color: colors.text }]}>{battery.battery_uid}</Text>
                </View>

                <View style={[styles.passportDivider, { backgroundColor: colors.borderSubtle }]} />

                <View style={styles.passportRow}>
                  <Text style={[styles.passportLabel, { color: colors.textSecondary }]}>Manufacturer</Text>
                  <Text style={[styles.passportValue, { color: colors.text }]}>{battery.manufacturer}</Text>
                </View>

                <View style={[styles.passportDivider, { backgroundColor: colors.borderSubtle }]} />

                <View style={styles.passportRow}>
                  <Text style={[styles.passportLabel, { color: colors.textSecondary }]}>Chemistry & Model</Text>
                  <Text style={[styles.passportValue, { color: colors.text }]}>
                    {battery.model_name} ({battery.battery_type})
                  </Text>
                </View>

                <View style={[styles.passportDivider, { backgroundColor: colors.borderSubtle }]} />

                <View style={styles.passportRow}>
                  <Text style={[styles.passportLabel, { color: colors.textSecondary }]}>Rated Capacity</Text>
                  <Text style={[styles.passportValue, { color: colors.text }]}>{battery.capacity_kwh} kWh</Text>
                </View>

                <View style={[styles.passportDivider, { backgroundColor: colors.borderSubtle }]} />

                <View style={styles.passportRow}>
                  <Text style={[styles.passportLabel, { color: colors.textSecondary }]}>Nominal Voltage</Text>
                  <Text style={[styles.passportValue, { color: colors.text }]}>{battery.nominal_voltage} V</Text>
                </View>

                <View style={[styles.passportDivider, { backgroundColor: colors.borderSubtle }]} />

                <View style={styles.passportRow}>
                  <Text style={[styles.passportLabel, { color: colors.textSecondary }]}>Manufacture Date</Text>
                  <Text style={[styles.passportValue, { color: colors.text }]}>
                    {formatDate(battery.manufacture_date)}
                  </Text>
                </View>

                <View style={[styles.passportDivider, { backgroundColor: colors.borderSubtle }]} />

                <View style={styles.passportRow}>
                  <Text style={[styles.passportLabel, { color: colors.textSecondary }]}>Warranty Valid Until</Text>
                  <Text style={[styles.passportValue, { color: colors.primary }]}>
                    {formatDate(battery.warranty_expiry)}
                  </Text>
                </View>

                <View style={[styles.passportDivider, { backgroundColor: colors.borderSubtle }]} />

                <View style={styles.passportRow}>
                  <Text style={[styles.passportLabel, { color: colors.textSecondary }]}>Digital Passport QR</Text>
                  <Text style={[styles.passportValueMono, { color: colors.textMuted }]} numberOfLines={1}>
                    {battery.qr_code}
                  </Text>
                </View>
              </View>
            ) : (
              <EmptyState
                icon="document-text-outline"
                title="No Passport Loaded"
                description="Digital Product Passport specifications will display here when a battery is installed."
              />
            )}
          </View>
        )}

        {/* ── Segment 3: Battery History ──────────────────────────────────────── */}
        {activeSegment === 'HISTORY' && (
          <View>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>
                SWAP & CYCLE HISTORY ({swapHistory.length})
              </Text>
            </View>

            {historyLoading ? (
              <SkeletonLoader height={80} borderRadiusValue={borderRadius.lg} />
            ) : swapHistory.length > 0 ? (
              swapHistory.map((item) => (
                <View
                  key={item.id}
                  style={[styles.historyCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={styles.historyTop}>
                    <View style={[styles.historyIconCircle, { backgroundColor: colors.surface }]}>
                      <Ionicons name="repeat" size={16} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1, marginLeft: spacing.sm }}>
                      <Text style={[styles.historyTitle, { color: colors.text }]}>
                        {item.station_name || `Station #${item.station_id}`}
                      </Text>
                      <Text style={[styles.historyDate, { color: colors.textSecondary }]}>
                        {formatDate(item.swap_started_at)}
                      </Text>
                    </View>
                    <StatusBadge status="COMPLETED" size="sm" />
                  </View>

                  <View style={[styles.historyDivider, { backgroundColor: colors.borderSubtle }]} />

                  <View style={styles.historyBottom}>
                    <View>
                      <Text style={[styles.historyStatLabel, { color: colors.textMuted }]}>BATTERY GIVEN</Text>
                      <Text style={[styles.historyStatValue, { color: colors.primary }]}>
                        {item.battery_given_soc !== null ? `${item.battery_given_soc.toFixed(0)}% SOC` : 'Swapped'}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.historyStatLabel, { color: colors.textMuted }]}>CHARGE</Text>
                      <Text style={[styles.historyStatValue, { color: colors.text }]}>
                        ₹{item.amount_charged.toFixed(0)}
                      </Text>
                    </View>
                  </View>
                </View>
              ))
            ) : (
              <EmptyState
                icon="time-outline"
                title="No History Recorded"
                description="Past battery swap cycles and health logs will appear here."
              />
            )}
          </View>
        )}

        {/* ── Segment 4: Safety Alerts Feed ──────────────────────────────────── */}
        {activeSegment === 'ALERTS' && (
          <View>
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>
                HARDWARE SAFETY & CUTOFF MONITORING
              </Text>
            </View>

            {alertsLoading && combinedAlerts.length === 0 ? (
              <SkeletonLoader height={60} borderRadiusValue={borderRadius.lg} />
            ) : combinedAlerts.length > 0 ? (
              combinedAlerts.map((alert) => (
                <View
                  key={alert.id}
                  style={[
                    styles.alertCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: alert.severity === 'CRITICAL' ? colors.danger : colors.warning,
                    },
                  ]}
                >
                  <View style={styles.alertHeader}>
                    <StatusBadge
                      status={alert.severity}
                      label={alert.severity}
                      size="sm"
                    />
                    <Text style={[styles.alertTime, { color: colors.textMuted }]}>
                      {formatDate(alert.created_at)}
                    </Text>
                  </View>
                  <Text style={[styles.alertMessage, { color: colors.text }]}>{alert.message}</Text>
                  {alert.triggered_value !== null && alert.threshold_value !== null && (
                    <Text style={[styles.alertValues, { color: colors.textSecondary }]}>
                      Triggered: {alert.triggered_value} • Safe Threshold: {alert.threshold_value}
                    </Text>
                  )}
                </View>
              ))
            ) : (
              <View style={[styles.normalSafetyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={[styles.shieldIconCircle, { backgroundColor: colors.primarySubtle }]}>
                  <Ionicons name="shield-checkmark" size={24} color={colors.primary} />
                </View>
                <Text style={[styles.safetyNormalTitle, { color: colors.text }]}>All Systems Normal</Text>
                <Text style={[styles.safetyNormalSub, { color: colors.textSecondary }]}>
                  Layer 5 safety monitoring active. Operating temperatures, currents and voltages are strictly within safe operational limits.
                </Text>
              </View>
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
  topHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  screenSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingTop: 0,
    paddingBottom: spacing.xxxl + 20,
  },

  // Stream Status Banner
  streamStatusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.sm + 4,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  bannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pulsingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  streamHeading: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  streamTimestamp: {
    fontSize: 11,
    marginTop: 1,
  },
  streamIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Segment Capsule Bar
  segmentCapsuleBar: {
    flexDirection: 'row',
    borderRadius: borderRadius.round,
    padding: 3,
    borderWidth: 1,
    marginBottom: spacing.lg,
  },
  segmentPill: {
    flex: 1,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    borderRadius: borderRadius.round,
  },
  segmentPillActive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentPillText: {
    fontSize: 11,
    fontWeight: '800',
  },

  // Section Header Row
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  liveStreamBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  streamDotMini: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  streamTagText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },

  // Telemetry Card
  telemetryCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  telemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  telemIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm + 2,
  },
  telemTime: {
    fontSize: 13,
    fontWeight: '800',
  },
  telemMode: {
    fontSize: 11,
    marginTop: 1,
  },
  telemStats: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  telemStatCol: {
    alignItems: 'flex-end',
  },
  telemVal: {
    fontSize: 13,
    fontWeight: '800',
  },
  telemSub: {
    fontSize: 9,
    fontWeight: '700',
    marginTop: 1,
  },

  // Passport Card
  passportCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md + 2,
    borderWidth: 1,
  },
  passportRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  passportLabel: {
    fontSize: 13,
  },
  passportValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  passportValueMono: {
    fontSize: 11,
    maxWidth: '55%',
  },
  passportDivider: {
    height: 1,
  },

  // History Card
  historyCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  historyTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  historyIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  historyDate: {
    fontSize: 11,
    marginTop: 2,
  },
  historyDivider: {
    height: 1,
    marginVertical: spacing.sm,
  },
  historyBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyStatLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  historyStatValue: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 1,
  },

  // Alert Card
  alertCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  alertHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  alertTime: {
    fontSize: 11,
  },
  alertMessage: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  alertValues: {
    fontSize: 11,
    marginTop: 4,
  },

  // Normal Safety State
  normalSafetyCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  shieldIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  safetyNormalTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 4,
  },
  safetyNormalSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: spacing.md,
  },
});
