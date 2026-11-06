/**
 * BaaS Customer Mobile — Modern Organic EV Battery Gauge
 * Features:
 * - Large animated SOC indicator
 * - Live telemetry indicators (SOH, Voltage, Current, Temperature, Charging/Discharging)
 * - Compact mode (Home tab) & Detailed mode (Battery tab)
 * - Organic EV Green palette (#9BEA51 in dark, #16A34A in light)
 */
import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { borderRadius, spacing } from '../constants/theme';
import { StatusBadge } from './StatusBadge';
import { BatteryPassport, TelemetryRecord } from '../types/api';

interface BatteryGaugeProps {
  battery: BatteryPassport | null;
  telemetry?: TelemetryRecord | null;
  compact?: boolean;
  isLive?: boolean;
}

export const BatteryGauge: React.FC<BatteryGaugeProps> = ({
  battery,
  telemetry,
  compact = false,
  isLive = false,
}) => {
  const { colors } = useTheme();

  // Use live telemetry if available, fallback to battery snapshot
  const activeSoc = telemetry?.soc ?? battery?.soc ?? 0;
  const activeSoh = telemetry?.soh ?? battery?.soh ?? 0;
  const activeVoltage = telemetry?.voltage ?? battery?.nominal_voltage ?? 0;
  const activeCurrent = telemetry?.current ?? 0;
  const activeTemp = telemetry?.temperature ?? 28.0;
  const isCharging = telemetry?.is_charging ?? (battery?.status === 'CHARGING');
  const isDischarging = activeCurrent < 0;

  const targetSoc = Math.max(0, Math.min(100, activeSoc));
  const animatedWidth = useRef(new Animated.Value(targetSoc)).current;

  useEffect(() => {
    Animated.timing(animatedWidth, {
      toValue: targetSoc,
      duration: 650,
      useNativeDriver: false,
    }).start();
  }, [targetSoc, animatedWidth]);

  if (!battery) {
    return (
      <View style={[styles.cardEmpty, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={[styles.emptyIconCircle, { backgroundColor: colors.surface }]}>
          <Ionicons name="battery-dead-outline" size={28} color={colors.textMuted} />
        </View>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>No Battery in Vehicle</Text>
        <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
          Visit any BaaS station to swap and activate live battery monitoring.
        </Text>
      </View>
    );
  }

  // Organic EV status color
  let statusColor = colors.primary;
  let chargeIcon: keyof typeof Ionicons.glyphMap = 'flash';

  if (targetSoc > 60) {
    statusColor = colors.primary;
    chargeIcon = 'battery-full';
  } else if (targetSoc > 25) {
    statusColor = colors.warning;
    chargeIcon = 'battery-half';
  } else {
    statusColor = colors.danger;
    chargeIcon = 'battery-dead';
  }

  const widthInterpolation = animatedWidth.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  // ── Compact Mode (Home Tab) ────────────────────────────────────────────────
  if (compact) {
    return (
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.topRow}>
          <View style={styles.headerLeft}>
            <View style={[styles.leafCircle, { backgroundColor: colors.primarySubtle }]}>
              <Ionicons name="leaf" size={15} color={colors.primary} />
            </View>
            <View>
              <Text style={[styles.batteryUid, { color: colors.text }]}>{battery.battery_uid}</Text>
              <Text style={[styles.batterySub, { color: colors.textSecondary }]}>
                {battery.model_name}
              </Text>
            </View>
          </View>
          <StatusBadge status={battery.status} size="sm" />
        </View>

        <View style={styles.compactSocRow}>
          <View style={styles.socNumberGroup}>
            <Text style={[styles.socNumberCompact, { color: colors.text }]}>
              {targetSoc.toFixed(0)}
            </Text>
            <Text style={[styles.socUnitCompact, { color: colors.textSecondary }]}>% SOC</Text>
          </View>
          <View style={styles.compactMetaGroup}>
            <Text style={[styles.compactMetaLabel, { color: colors.textMuted }]}>HEALTH (SOH)</Text>
            <Text style={[styles.compactMetaValue, { color: colors.primary }]}>
              {activeSoh.toFixed(1)}% SOH
            </Text>
          </View>
        </View>

        <View style={[styles.progressTrack, { backgroundColor: colors.surface }]}>
          <Animated.View
            style={[
              styles.progressFill,
              { width: widthInterpolation, backgroundColor: statusColor },
            ]}
          />
        </View>
      </View>
    );
  }

  // ── Detailed Mode (Battery Tab) ───────────────────────────────────────────
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.topRow}>
        <View style={styles.headerLeft}>
          <View style={[styles.leafCircle, { backgroundColor: colors.primarySubtle }]}>
            <Ionicons name="flash-outline" size={16} color={colors.primary} />
          </View>
          <View>
            <Text style={[styles.batteryUid, { color: colors.text }]}>{battery.battery_uid}</Text>
            <Text style={[styles.batterySub, { color: colors.textSecondary }]}>
              {battery.model_name} • {battery.battery_type}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {isLive && (
            <View style={[styles.liveBmsChip, { backgroundColor: colors.primarySubtle }]}>
              <View style={[styles.liveDot, { backgroundColor: colors.primary }]} />
              <Text style={[styles.liveBmsText, { color: colors.primary }]}>LIVE BMS</Text>
            </View>
          )}
          <StatusBadge status={battery.status} size="sm" />
        </View>
      </View>

      {/* Main SOC Display */}
      <View style={styles.mainSocContainer}>
        <View style={styles.socRow}>
          <Text style={[styles.socNumberLarge, { color: colors.text }]}>
            {targetSoc.toFixed(1)}
          </Text>
          <Text style={[styles.socUnitLarge, { color: colors.textSecondary }]}>%</Text>
          <View style={{ flex: 1 }} />
          <View style={[styles.chip, { backgroundColor: colors.primarySubtle }]}>
            <Ionicons name={chargeIcon} size={15} color={statusColor} />
            <Text style={[styles.chipText, { color: colors.primary }]}>
              {isCharging ? 'CHARGING' : isDischarging ? 'DISCHARGING' : targetSoc > 20 ? 'OPTIMAL' : 'LOW'}
            </Text>
          </View>
        </View>

        <View style={[styles.progressTrackLarge, { backgroundColor: colors.surface }]}>
          <Animated.View
            style={[
              styles.progressFill,
              { width: widthInterpolation, backgroundColor: statusColor },
            ]}
          />
        </View>
      </View>

      {/* Telemetry Multi-Stat Grid */}
      <View style={[styles.metricsGrid, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
        <View style={styles.metricItem}>
          <Text style={[styles.metricLabel, { color: colors.textMuted }]}>HEALTH (SOH)</Text>
          <Text style={[styles.metricValue, { color: colors.text }]}>
            {activeSoh.toFixed(1)}%
          </Text>
        </View>

        <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />

        <View style={styles.metricItem}>
          <Text style={[styles.metricLabel, { color: colors.textMuted }]}>VOLTAGE</Text>
          <Text style={[styles.metricValue, { color: colors.text }]}>
            {activeVoltage.toFixed(1)} V
          </Text>
        </View>

        <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />

        <View style={styles.metricItem}>
          <Text style={[styles.metricLabel, { color: colors.textMuted }]}>TEMPERATURE</Text>
          <Text style={[styles.metricValue, { color: activeTemp >= 45 ? colors.danger : colors.text }]}>
            {activeTemp.toFixed(1)}°C
          </Text>
        </View>

        <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />

        <View style={styles.metricItem}>
          <Text style={[styles.metricLabel, { color: colors.textMuted }]}>CURRENT</Text>
          <Text style={[styles.metricValue, { color: colors.text }]}>
            {activeCurrent.toFixed(1)} A
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: borderRadius.lg,
    padding: spacing.md + 2,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  cardEmpty: {
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  emptyIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  leafCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm + 2,
  },
  batteryUid: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  batterySub: {
    fontSize: 12,
    marginTop: 1,
  },
  liveBmsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: borderRadius.round,
  },
  liveDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  liveBmsText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  // Compact
  compactSocRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: spacing.sm,
  },
  socNumberGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  socNumberCompact: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  socUnitCompact: {
    fontSize: 14,
    fontWeight: '600',
    marginLeft: 4,
  },
  compactMetaGroup: {
    alignItems: 'flex-end',
  },
  compactMetaLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  compactMetaValue: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressTrackLarge: {
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
    marginTop: 8,
  },
  progressFill: {
    height: '100%',
    borderRadius: 5,
  },
  // Detailed
  mainSocContainer: {
    marginBottom: spacing.lg,
  },
  socRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  socNumberLarge: {
    fontSize: 52,
    fontWeight: '800',
    letterSpacing: -1,
  },
  socUnitLarge: {
    fontSize: 22,
    fontWeight: '600',
    marginLeft: 4,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: borderRadius.round,
    gap: 4,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  metricsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: borderRadius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderWidth: 1,
  },
  metricItem: {
    flex: 1,
    alignItems: 'center',
  },
  metricDivider: {
    width: 1,
    height: 22,
  },
  metricLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  metricValue: {
    fontSize: 12,
    fontWeight: '700',
  },
});
