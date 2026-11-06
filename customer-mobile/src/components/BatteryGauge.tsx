/**
 * BaaS Customer Mobile — Attractive EV Battery Visualization Component
 * Displays live battery telemetry, state of charge (SOC), state of health (SOH), and voltage.
 */
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, borderRadius, spacing } from '../constants/theme';
import { StatusBadge } from './StatusBadge';
import { BatteryPassport } from '../types/api';

interface BatteryGaugeProps {
  battery: BatteryPassport | null;
  onFindStation?: () => void;
}

export const BatteryGauge: React.FC<BatteryGaugeProps> = ({
  battery,
  onFindStation,
}) => {
  if (!battery) {
    return (
      <View style={styles.cardEmpty}>
        <View style={styles.emptyIconContainer}>
          <Ionicons name="battery-dead-outline" size={36} color={colors.textSecondary} />
        </View>
        <Text style={styles.emptyTitle}>No Battery Swapped Yet</Text>
        <Text style={styles.emptySubtitle}>
          Complete your first battery swap at any BaaS hub to activate real-time telemetry.
        </Text>
      </View>
    );
  }

  const soc = Math.max(0, Math.min(100, battery.soc));
  let gaugeColor = colors.accent;
  let chargeIcon: keyof typeof Ionicons.glyphMap = 'battery-charging-outline';

  if (soc > 60) {
    gaugeColor = colors.accent; // Teal / Mint
    chargeIcon = 'battery-full';
  } else if (soc > 25) {
    gaugeColor = colors.warning; // Amber
    chargeIcon = 'battery-half';
  } else {
    gaugeColor = colors.danger; // Red
    chargeIcon = 'battery-dead';
  }

  return (
    <View style={styles.card}>
      {/* Top Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.titleGroup}>
          <View style={styles.iconCircle}>
            <Ionicons name="flash" size={16} color={colors.primary} />
          </View>
          <View>
            <Text style={styles.batteryUid}>{battery.battery_uid}</Text>
            <Text style={styles.modelName}>
              {battery.model_name} • {battery.battery_type}
            </Text>
          </View>
        </View>
        <StatusBadge status={battery.status} />
      </View>

      {/* Main SOC Display */}
      <View style={styles.socContainer}>
        <View style={styles.socValueRow}>
          <Text style={[styles.socNumber, { color: gaugeColor }]}>
            {soc.toFixed(1)}
          </Text>
          <Text style={[styles.socUnit, { color: gaugeColor }]}>%</Text>
          <View style={[styles.batteryPill, { borderColor: gaugeColor }]}>
            <Ionicons name={chargeIcon} size={18} color={gaugeColor} />
            <Text style={[styles.batteryPillText, { color: gaugeColor }]}>
              {soc > 20 ? 'OPTIMAL' : 'LOW'}
            </Text>
          </View>
        </View>

        {/* Visual Battery Bar */}
        <View style={styles.batteryBarContainer}>
          <View style={styles.batteryTrack}>
            <View
              style={[
                styles.batteryFill,
                { width: `${soc}%`, backgroundColor: gaugeColor },
              ]}
            />
          </View>
          {/* Battery Cap */}
          <View style={[styles.batteryCap, { backgroundColor: colors.borderLight }]} />
        </View>
      </View>

      {/* Stats Grid */}
      <View style={styles.statsGrid}>
        <View style={styles.statBox}>
          <Text style={styles.statLabel}>HEALTH (SOH)</Text>
          <Text style={styles.statValue}>
            {battery.soh.toFixed(1)}%
          </Text>
        </View>

        <View style={styles.statDivider} />

        <View style={styles.statBox}>
          <Text style={styles.statLabel}>VOLTAGE</Text>
          <Text style={styles.statValue}>
            {battery.nominal_voltage.toFixed(1)} V
          </Text>
        </View>

        <View style={styles.statDivider} />

        <View style={styles.statBox}>
          <Text style={styles.statLabel}>CAPACITY</Text>
          <Text style={styles.statValue}>
            {battery.capacity_kwh.toFixed(2)} kWh
          </Text>
        </View>

        <View style={styles.statDivider} />

        <View style={styles.statBox}>
          <Text style={styles.statLabel}>CYCLES</Text>
          <Text style={styles.statValue}>
            {battery.charge_cycles}
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
    marginBottom: spacing.lg,
  },
  cardEmpty: {
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    marginBottom: spacing.lg,
  },
  emptyIconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.xs,
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primaryGlow,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm + 2,
  },
  batteryUid: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: 0.5,
  },
  modelName: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  socContainer: {
    marginVertical: spacing.sm,
  },
  socValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: spacing.sm,
  },
  socNumber: {
    fontSize: 44,
    fontWeight: '800',
    letterSpacing: -1,
  },
  socUnit: {
    fontSize: 22,
    fontWeight: '700',
    marginLeft: 4,
    marginRight: spacing.md,
  },
  batteryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: borderRadius.round,
    borderWidth: 1,
  },
  batteryPillText: {
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 4,
    letterSpacing: 0.4,
  },
  batteryBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    marginBottom: spacing.md,
  },
  batteryTrack: {
    flex: 1,
    height: 14,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 7,
    overflow: 'hidden',
    padding: 2,
  },
  batteryFill: {
    height: '100%',
    borderRadius: 5,
  },
  batteryCap: {
    width: 4,
    height: 8,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
    marginLeft: 2,
  },
  statsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: colors.border,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: 3,
    letterSpacing: 0.5,
  },
  statValue: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
});
