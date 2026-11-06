/**
 * BaaS Customer Mobile — Modern Organic EV Battery Gauge
 * Features:
 * - Smooth spring/timing animation on SOC telemetry changes
 * - Compact mode (for Home tab) & Detailed mode (for Battery tab)
 * - Organic EV Green palette (#9BEA51 in dark, #16A34A in light)
 * - Clean iOS card typography and health breakdown
 */
import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { borderRadius, spacing } from '../constants/theme';
import { StatusBadge } from './StatusBadge';
import { BatteryPassport } from '../types/api';

interface BatteryGaugeProps {
  battery: BatteryPassport | null;
  compact?: boolean;
  onActionPress?: () => void;
}

export const BatteryGauge: React.FC<BatteryGaugeProps> = ({
  battery,
  compact = false,
  onActionPress,
}) => {
  const { colors, isDark } = useTheme();
  const animatedWidth = useRef(new Animated.Value(battery?.soc ?? 0)).current;

  const targetSoc = battery ? Math.max(0, Math.min(100, battery.soc)) : 0;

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

  if (compact) {
    // ── Concise Home Overview Layout ──────────────────────────────────────────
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
            <Text style={[styles.compactMetaLabel, { color: colors.textMuted }]}>HEALTH</Text>
            <Text style={[styles.compactMetaValue, { color: colors.primary }]}>
              {battery.soh.toFixed(1)}% SOH
            </Text>
          </View>
        </View>

        {/* Minimal Organic Progress Bar */}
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

  // ── Detailed Battery Tab Layout ─────────────────────────────────────────────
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
        <StatusBadge status={battery.status} />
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
              {targetSoc > 20 ? 'HEALTHY' : 'NEEDS SWAP'}
            </Text>
          </View>
        </View>

        {/* Modern Bar */}
        <View style={[styles.progressTrackLarge, { backgroundColor: colors.surface }]}>
          <Animated.View
            style={[
              styles.progressFill,
              { width: widthInterpolation, backgroundColor: statusColor },
            ]}
          />
        </View>
      </View>

      {/* Key Metrics Grid */}
      <View style={[styles.metricsGrid, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
        <View style={styles.metricItem}>
          <Text style={[styles.metricLabel, { color: colors.textMuted }]}>STATE OF HEALTH</Text>
          <Text style={[styles.metricValue, { color: colors.text }]}>
            {battery.soh.toFixed(1)}%
          </Text>
        </View>

        <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />

        <View style={styles.metricItem}>
          <Text style={[styles.metricLabel, { color: colors.textMuted }]}>VOLTAGE</Text>
          <Text style={[styles.metricValue, { color: colors.text }]}>
            {battery.nominal_voltage.toFixed(1)} V
          </Text>
        </View>

        <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />

        <View style={styles.metricItem}>
          <Text style={[styles.metricLabel, { color: colors.textMuted }]}>CAPACITY</Text>
          <Text style={[styles.metricValue, { color: colors.text }]}>
            {battery.capacity_kwh.toFixed(2)} kWh
          </Text>
        </View>

        <View style={[styles.metricDivider, { backgroundColor: colors.border }]} />

        <View style={styles.metricItem}>
          <Text style={[styles.metricLabel, { color: colors.textMuted }]}>CYCLES</Text>
          <Text style={[styles.metricValue, { color: colors.text }]}>
            {battery.charge_cycles}
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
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
    fontSize: 10,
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
    fontSize: 48,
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
    paddingHorizontal: spacing.sm,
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
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '700',
  },
});
