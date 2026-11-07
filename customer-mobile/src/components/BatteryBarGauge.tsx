/**
 * BaaS Customer Mobile — Segmented Battery Bar Meter Component
 * Inspired by Reference 1 (Battery Information bar):
 * - Horizontal segmented bars (6 segments) filling based on current SOC.
 * - Bold percentage display (e.g. "72% Charged").
 * - Clean status subtitle and lightning indicator.
 * Pure React Native vector rendering.
 */
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

interface BatteryBarGaugeProps {
  soc?: number;
  capacityKwh?: number;
  isCharging?: boolean;
}

export function BatteryBarGauge({
  soc = 75,
  capacityKwh = 3.7,
  isCharging = false,
}: BatteryBarGaugeProps) {
  const { colors, isDark } = useTheme();

  // 6 segmented battery bars
  const totalSegments = 6;
  const activeSegments = Math.round((soc / 100) * totalSegments);

  return (
    <View
      style={[
        styles.cardContainer,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
        },
      ]}
    >
      {/* Header Row */}
      <View style={styles.topHeader}>
        <View style={styles.titleRow}>
          <Ionicons name="battery-charging" size={16} color={colors.primary} />
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Battery Information</Text>
        </View>
        <Text style={[styles.socStatusText, { color: colors.textSecondary }]}>
          {isCharging ? 'Charging Active' : soc > 20 ? 'Optimal Condition' : 'Low Charge'}
        </Text>
      </View>

      <Text style={[styles.subLabel, { color: colors.textMuted }]}>Battery %</Text>

      {/* Main Bar + Percentage Row */}
      <View style={styles.meterRow}>
        {/* Segmented Bars */}
        <View style={styles.segmentsTrack}>
          {Array.from({ length: totalSegments }).map((_, i) => {
            const isFilled = i < activeSegments;
            return (
              <View
                key={i}
                style={[
                  styles.segmentBar,
                  {
                    backgroundColor: isFilled
                      ? colors.primary
                      : isDark
                      ? '#222222'
                      : '#E5E7EB',
                    borderColor: isFilled
                      ? colors.primary
                      : isDark
                      ? '#333333'
                      : '#D1D5DB',
                  },
                ]}
              />
            );
          })}
        </View>

        {/* Right Percentage Text */}
        <View style={styles.percentageColumn}>
          <Text style={[styles.percentageNumber, { color: colors.text }]}>
            {Math.round(soc)}%
          </Text>
          <Text style={[styles.percentageLabel, { color: colors.textSecondary }]}>
            {isCharging ? 'Charging' : 'Charged'}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    width: '100%',
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    marginVertical: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  socStatusText: {
    fontSize: 12,
    fontWeight: '500',
  },
  subLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  meterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  segmentsTrack: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginRight: 16,
  },
  segmentBar: {
    flex: 1,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
  },
  percentageColumn: {
    alignItems: 'flex-end',
    minWidth: 70,
  },
  percentageNumber: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  percentageLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
});
