/**
 * BaaS Customer Mobile — Modern Automotive EV Battery Capsule Gauge
 * Inspired by reference design:
 * - Iconic vertical battery capsule with top terminal cap, glowing EV green fill, and lightning icon.
 * - Bold high-contrast percentage typography with micro-subtitles.
 * - Compact horizontal layout for Home Dashboard and Hero centered layout for Battery BMS Tab.
 * - 4-tile automotive metric grid (SOH, Voltage, Temperature, Current).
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
  const { colors, isDark } = useTheme();

  const activeSoc = telemetry?.soc ?? battery?.soc ?? 0;
  const activeSoh = telemetry?.soh ?? battery?.soh ?? 0;
  const activeVoltage = telemetry?.voltage ?? battery?.nominal_voltage ?? 0;
  const activeCurrent = telemetry?.current ?? 0;
  const activeTemp = telemetry?.temperature ?? 28.0;
  const isCharging = telemetry?.is_charging ?? battery?.status === 'CHARGING';
  const isDischarging = activeCurrent < 0;

  const targetSoc = Math.max(0, Math.min(100, activeSoc));
  const animatedFill = useRef(new Animated.Value(targetSoc)).current;

  useEffect(() => {
    Animated.spring(animatedFill, {
      toValue: targetSoc,
      friction: 8,
      tension: 40,
      useNativeDriver: false,
    }).start();
  }, [targetSoc, animatedFill]);

  if (!battery) {
    return (
      <View style={[styles.emptyContainer, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={[styles.emptyIconCircle, { backgroundColor: colors.surface }]}>
          <Ionicons name="battery-dead-outline" size={28} color={colors.textMuted} />
        </View>
        <Text style={[styles.emptyTitle, { color: colors.text }]}>No Battery in Vehicle</Text>
        <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
          Visit any BaaS hub to swap and activate live battery monitoring.
        </Text>
      </View>
    );
  }

  // Determine accent color based on charge level
  let batteryColor = colors.primary;
  if (targetSoc <= 20) {
    batteryColor = colors.danger;
  } else if (targetSoc <= 40) {
    batteryColor = colors.warning;
  }

  const fillHeightInterpolation = animatedFill.interpolate({
    inputRange: [0, 100],
    outputRange: ['0%', '100%'],
  });

  // ── 1. Compact Mode (Home Dashboard) ───────────────────────────────────────
  if (compact) {
    return (
      <View style={[styles.compactCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.compactRow}>
          {/* Vertical Battery Capsule (Left) */}
          <View style={styles.capsuleWrapper}>
            {/* Top Terminal Cap */}
            <View style={[styles.terminalCap, { backgroundColor: colors.border }]} />
            {/* Battery Body */}
            <View style={[styles.capsuleBody, { backgroundColor: isDark ? '#1F1F1F' : '#E5E7EB', borderColor: colors.border }]}>
              {/* Dynamic Fill from Bottom */}
              <Animated.View
                style={[
                  styles.capsuleFill,
                  {
                    height: fillHeightInterpolation,
                    backgroundColor: batteryColor,
                  },
                ]}
              />
              {/* Overlay Content */}
              <View style={styles.capsuleContentOverlay}>
                <Ionicons name="flash" size={13} color={colors.primaryForeground} />
                <Text style={[styles.capsulePercent, { color: colors.primaryForeground }]}>
                  {targetSoc.toFixed(0)}%
                </Text>
                <Text style={[styles.capsuleLabel, { color: colors.primaryForeground }]}>
                  {isCharging ? 'Charge' : 'Battery'}
                </Text>
              </View>
            </View>
          </View>

          {/* Right Info Section */}
          <View style={styles.compactRightSection}>
            <View style={styles.compactHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.batteryUidTitle, { color: colors.text }]}>{battery.battery_uid}</Text>
                <Text style={[styles.modelSub, { color: colors.textSecondary }]}>
                  {battery.model_name} • {battery.battery_type}
                </Text>
              </View>
              <StatusBadge status={battery.status} size="sm" />
            </View>

            {/* 2-Column Mini Stat Tiles matching reference */}
            <View style={styles.compactStatsGrid}>
              <View style={[styles.statTile, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Text style={[styles.statTileLabel, { color: colors.textMuted }]}>HEALTH (SOH)</Text>
                <Text style={[styles.statTileVal, { color: colors.primary }]}>{activeSoh.toFixed(1)}%</Text>
              </View>

              <View style={[styles.statTile, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Text style={[styles.statTileLabel, { color: colors.textMuted }]}>RATED CAPACITY</Text>
                <Text style={[styles.statTileVal, { color: colors.text }]}>{battery.capacity_kwh} kWh</Text>
              </View>
            </View>
          </View>
        </View>
      </View>
    );
  }

  // ── 2. Detailed Mode (Battery BMS Tab) ──────────────────────────────────────
  return (
    <View style={[styles.detailedCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {/* Top Header Row with Live Badge */}
      <View style={styles.detailedHeaderRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.detailedTitle, { color: colors.text }]}>{battery.battery_uid}</Text>
          <Text style={[styles.detailedSub, { color: colors.textSecondary }]}>
            {battery.manufacturer} • {battery.model_name} ({battery.battery_type})
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {isLive && (
            <View style={[styles.liveBadge, { backgroundColor: colors.primarySubtle }]}>
              <View style={[styles.liveDot, { backgroundColor: colors.primary }]} />
              <Text style={[styles.liveBadgeText, { color: colors.primary }]}>LIVE BMS</Text>
            </View>
          )}
          <StatusBadge status={battery.status} size="sm" />
        </View>
      </View>

      {/* Hero Battery Capsule Display */}
      <View style={styles.heroBatterySection}>
        <View style={styles.heroCapsuleWrapper}>
          {/* Top Terminal Cap */}
          <View style={[styles.heroTerminalCap, { backgroundColor: colors.border }]} />
          {/* Large Battery Body */}
          <View
            style={[
              styles.heroCapsuleBody,
              {
                backgroundColor: isDark ? '#1A1A1A' : '#E5E7EB',
                borderColor: colors.border,
              },
            ]}
          >
            {/* Animated Fluid Fill */}
            <Animated.View
              style={[
                styles.heroCapsuleFill,
                {
                  height: fillHeightInterpolation,
                  backgroundColor: batteryColor,
                },
              ]}
            />
            {/* Floating Inner Spark/Bolt */}
            <View style={styles.heroCapsuleInner}>
              <Ionicons name="flash" size={24} color={colors.primaryForeground} />
              <Text style={[styles.heroPercentText, { color: colors.primaryForeground }]}>
                {targetSoc.toFixed(1)}%
              </Text>
              <Text style={[styles.heroStatusSub, { color: colors.primaryForeground }]}>
                {isCharging ? 'CHARGING' : isDischarging ? 'DISCHARGING' : 'OPTIMAL'}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* 4-Tile Automotive Grid matching Reference Inspiration */}
      <View style={styles.fourTileGrid}>
        {/* Tile 1: SOH */}
        <View style={[styles.metricBox, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Text style={[styles.metricBoxLabel, { color: colors.textMuted }]}>HEALTH</Text>
          <Text style={[styles.metricBoxVal, { color: colors.primary }]}>
            {activeSoh.toFixed(1)}%
          </Text>
          <Text style={[styles.metricBoxSub, { color: colors.textSecondary }]}>SOH Retention</Text>
        </View>

        {/* Tile 2: Voltage */}
        <View style={[styles.metricBox, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Text style={[styles.metricBoxLabel, { color: colors.textMuted }]}>VOLTAGE</Text>
          <Text style={[styles.metricBoxVal, { color: colors.text }]}>
            {activeVoltage.toFixed(1)} <Text style={{ fontSize: 13 }}>V</Text>
          </Text>
          <Text style={[styles.metricBoxSub, { color: colors.textSecondary }]}>Nominal Pack</Text>
        </View>

        {/* Tile 3: Temperature */}
        <View style={[styles.metricBox, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Text style={[styles.metricBoxLabel, { color: colors.textMuted }]}>TEMPERATURE</Text>
          <Text
            style={[
              styles.metricBoxVal,
              { color: activeTemp >= 45 ? colors.danger : colors.text },
            ]}
          >
            {activeTemp.toFixed(1)} <Text style={{ fontSize: 13 }}>°C</Text>
          </Text>
          <Text style={[styles.metricBoxSub, { color: colors.textSecondary }]}>
            {activeTemp >= 45 ? 'Elevated' : 'Safe Limits'}
          </Text>
        </View>

        {/* Tile 4: Current */}
        <View style={[styles.metricBox, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Text style={[styles.metricBoxLabel, { color: colors.textMuted }]}>CURRENT</Text>
          <Text style={[styles.metricBoxVal, { color: colors.text }]}>
            {activeCurrent.toFixed(1)} <Text style={{ fontSize: 13 }}>A</Text>
          </Text>
          <Text style={[styles.metricBoxSub, { color: colors.textSecondary }]}>
            {isCharging ? 'Inflow' : isDischarging ? 'Draw' : 'Standby'}
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  emptyContainer: {
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 12,
    marginTop: 2,
    textAlign: 'center',
  },

  // Compact Mode (Home Tab)
  compactCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md + 2,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  capsuleWrapper: {
    alignItems: 'center',
    marginRight: spacing.md,
  },
  terminalCap: {
    width: 24,
    height: 4,
    borderTopLeftRadius: 3,
    borderTopRightRadius: 3,
  },
  capsuleBody: {
    width: 74,
    height: 98,
    borderRadius: 16,
    borderWidth: 1.5,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'flex-end',
  },
  capsuleFill: {
    width: '100%',
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  capsuleContentOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsulePercent: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 1,
  },
  capsuleLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  compactRightSection: {
    flex: 1,
  },
  compactHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
  },
  batteryUidTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  modelSub: {
    fontSize: 11,
    marginTop: 1,
  },
  compactStatsGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  statTile: {
    flex: 1,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  statTileLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  statTileVal: {
    fontSize: 14,
    fontWeight: '800',
    marginTop: 2,
  },

  // Detailed Mode (Battery Tab)
  detailedCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  detailedHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  detailedTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  detailedSub: {
    fontSize: 12,
    marginTop: 2,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.round,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  liveBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },

  // Hero Battery
  heroBatterySection: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
  },
  heroCapsuleWrapper: {
    alignItems: 'center',
  },
  heroTerminalCap: {
    width: 36,
    height: 6,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  heroCapsuleBody: {
    width: 110,
    height: 150,
    borderRadius: 24,
    borderWidth: 2,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'flex-end',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  heroCapsuleFill: {
    width: '100%',
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  heroCapsuleInner: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPercentText: {
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.6,
    marginTop: 2,
  },
  heroStatusSub: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 1,
  },

  // 4-Tile Grid
  fourTileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  metricBox: {
    width: '48.5%',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
  },
  metricBoxLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  metricBoxVal: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.4,
    marginTop: 3,
  },
  metricBoxSub: {
    fontSize: 11,
    marginTop: 2,
  },
});
