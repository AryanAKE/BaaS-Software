/**
 * BaaS Customer Mobile — Battery Passport & Live BMS Telemetry Tab
 * Dedicated screen for battery health, time-series telemetry records, passport specs, and safety alerts.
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';

import { useTheme } from '../../src/context/ThemeContext';
import { batteryApi } from '../../src/services/api';
import { BatteryGauge } from '../../src/components/BatteryGauge';
import { StatusBadge } from '../../src/components/StatusBadge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { spacing, borderRadius } from '../../src/constants/theme';

export default function BatteryScreen() {
  const { colors } = useTheme();
  const [activeSegment, setActiveSegment] = useState<'TELEMETRY' | 'PASSPORT' | 'ALERTS'>('TELEMETRY');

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

  // 2. Time-series Telemetry
  const {
    data: telemetry = [],
    isLoading: telemetryLoading,
    refetch: refetchTelemetry,
  } = useQuery({
    queryKey: ['batteryTelemetry', batteryUid],
    queryFn: () => (batteryUid ? batteryApi.getBatteryTelemetry(batteryUid, 20) : []),
    enabled: !!batteryUid,
    refetchInterval: 15000,
  });

  // 3. Safety Alerts
  const {
    data: alerts = [],
    isLoading: alertsLoading,
    refetch: refetchAlerts,
  } = useQuery({
    queryKey: ['batteryAlerts', batteryUid],
    queryFn: () => (batteryUid ? batteryApi.getBatteryAlerts(batteryUid) : []),
    enabled: !!batteryUid,
  });

  const onRefresh = async () => {
    await Promise.allSettled([refetchBattery(), refetchTelemetry(), refetchAlerts()]);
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
      <View style={styles.header}>
        <View>
          <Text style={[styles.headerTitle, { color: colors.text }]}>Battery BMS</Text>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
            Live telemetry, passport data and thermal safety monitoring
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
        {/* Main Gauge Card (Detailed Mode) */}
        {batteryLoading ? (
          <SkeletonLoader height={220} borderRadiusValue={borderRadius.lg} style={{ marginBottom: spacing.lg }} />
        ) : (
          <BatteryGauge battery={battery ?? null} compact={false} />
        )}

        {/* Segmented Control */}
        <View style={[styles.segmentContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <TouchableOpacity
            style={[
              styles.segmentBtn,
              activeSegment === 'TELEMETRY' && [styles.segmentBtnActive, { backgroundColor: colors.card }],
            ]}
            onPress={() => setActiveSegment('TELEMETRY')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.segmentText,
                { color: activeSegment === 'TELEMETRY' ? colors.primary : colors.textSecondary },
              ]}
            >
              Live Telemetry
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.segmentBtn,
              activeSegment === 'PASSPORT' && [styles.segmentBtnActive, { backgroundColor: colors.card }],
            ]}
            onPress={() => setActiveSegment('PASSPORT')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.segmentText,
                { color: activeSegment === 'PASSPORT' ? colors.primary : colors.textSecondary },
              ]}
            >
              Passport Specs
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.segmentBtn,
              activeSegment === 'ALERTS' && [styles.segmentBtnActive, { backgroundColor: colors.card }],
            ]}
            onPress={() => setActiveSegment('ALERTS')}
            activeOpacity={0.7}
          >
            <Text
              style={[
                styles.segmentText,
                { color: activeSegment === 'ALERTS' ? colors.primary : colors.textSecondary },
              ]}
            >
              Safety Alerts {alerts.length > 0 ? `(${alerts.length})` : ''}
            </Text>
          </TouchableOpacity>
        </View>

        {/* ── Segment 1: Live Telemetry Stream ─────────────────────────────────── */}
        {activeSegment === 'TELEMETRY' && (
          <View>
            <View style={styles.sectionTitleRow}>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
                RECENT BMS RECORDS ({telemetry.length})
              </Text>
              <View style={styles.liveTag}>
                <View style={[styles.liveDot, { backgroundColor: colors.primary }]} />
                <Text style={[styles.liveTagText, { color: colors.primary }]}>STREAMING</Text>
              </View>
            </View>

            {telemetryLoading ? (
              <SkeletonLoader height={70} borderRadiusValue={borderRadius.md} />
            ) : telemetry.length > 0 ? (
              telemetry.slice(0, 10).map((record) => {
                const isDischarging = record.current < 0;
                return (
                  <View
                    key={record.id}
                    style={[styles.telemetryCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                  >
                    <View style={styles.telemLeft}>
                      <View
                        style={[
                          styles.telemIconBox,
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
                          {record.is_charging ? 'Station Charging' : isDischarging ? 'Vehicle Discharge' : 'Idle Rack'}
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
                        <Text style={[styles.telemVal, { color: colors.text }]}>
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
              <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="pulse-outline" size={28} color={colors.textMuted} />
                <Text style={[styles.emptyTitle, { color: colors.text }]}>No Telemetry Stream</Text>
                <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                  {battery ? 'Waiting for telemetry tick from simulator...' : 'Swap a battery to view live sensor telemetry.'}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* ── Segment 2: Battery Passport Specifications ──────────────────────── */}
        {activeSegment === 'PASSPORT' && (
          <View>
            <View style={styles.sectionTitleRow}>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
                BATTERY PASSPORT (DPP SPECIFICATIONS)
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
              <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Ionicons name="document-text-outline" size={28} color={colors.textMuted} />
                <Text style={[styles.emptyTitle, { color: colors.text }]}>No Passport Loaded</Text>
                <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                  Passport data will display here when a battery is installed.
                </Text>
              </View>
            )}
          </View>
        )}

        {/* ── Segment 3: Safety Alerts Feed ──────────────────────────────────── */}
        {activeSegment === 'ALERTS' && (
          <View>
            <View style={styles.sectionTitleRow}>
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
                HARDWARE SAFETY & CUTOFF MONITORING
              </Text>
            </View>

            {alertsLoading ? (
              <SkeletonLoader height={60} borderRadiusValue={borderRadius.md} />
            ) : alerts.length > 0 ? (
              alerts.map((alert) => (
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
                      Triggered: {alert.triggered_value} • Threshold: {alert.threshold_value}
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
                  Layer 5 safety monitoring active. Operating temperatures and voltages are within safe operational limits.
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
  scrollContent: {
    padding: spacing.lg,
    paddingTop: 0,
    paddingBottom: spacing.xxxl + 20,
  },
  segmentContainer: {
    flexDirection: 'row',
    borderRadius: borderRadius.md,
    padding: 3,
    borderWidth: 1,
    marginBottom: spacing.lg,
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
    fontSize: 12,
    fontWeight: '700',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  liveTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveTagText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  telemetryCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  telemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  telemIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm + 2,
  },
  telemTime: {
    fontSize: 13,
    fontWeight: '700',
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
    fontWeight: '700',
  },
  telemSub: {
    fontSize: 9,
    fontWeight: '600',
    marginTop: 1,
  },
  passportCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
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
    fontWeight: '600',
  },
  passportValueMono: {
    fontSize: 11,
    maxWidth: '55%',
  },
  passportDivider: {
    height: 1,
  },
  alertCard: {
    borderRadius: borderRadius.md,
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
    fontWeight: '600',
    lineHeight: 18,
  },
  alertValues: {
    fontSize: 11,
    marginTop: 4,
  },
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
    fontWeight: '700',
    marginBottom: 4,
  },
  safetyNormalSub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: spacing.md,
  },
  emptyBox: {
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    gap: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
  },
});
