/**
 * BaaS Customer Mobile — Station Preview Card Component
 */
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, borderRadius, spacing } from '../constants/theme';
import { StatusBadge } from './StatusBadge';
import { Station } from '../types/api';

interface StationPreviewCardProps {
  station: Station;
  onPress?: () => void;
}

export const StationPreviewCard: React.FC<StationPreviewCardProps> = ({
  station,
  onPress,
}) => {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={styles.card}
    >
      <View style={styles.topRow}>
        <View style={styles.nameGroup}>
          <Text style={styles.stationName} numberOfLines={1}>
            {station.name}
          </Text>
          <Text style={styles.address} numberOfLines={1}>
            <Ionicons name="location-outline" size={12} color={colors.textSecondary} />{' '}
            {station.address}, {station.city}
          </Text>
        </View>
        <StatusBadge status={station.status} size="sm" />
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statPill}>
          <Ionicons name="battery-charging" size={14} color={colors.accent} />
          <Text style={styles.statPillText}>
            <Text style={styles.statPillBold}>{station.available_batteries}</Text> Ready
          </Text>
        </View>

        <View style={styles.statPill}>
          <Ionicons name="sync-outline" size={14} color={colors.primary} />
          <Text style={styles.statPillText}>
            <Text style={styles.statPillBold}>{station.charging_batteries}</Text> Charging
          </Text>
        </View>

        <View style={styles.statPill}>
          <Ionicons name="grid-outline" size={14} color={colors.textSecondary} />
          <Text style={styles.statPillText}>
            <Text style={styles.statPillBold}>{station.total_slots}</Text> Slots
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.sm + 2,
  },
  nameGroup: {
    flex: 1,
    marginRight: spacing.sm,
  },
  stationName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 2,
  },
  address: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statPillText: {
    fontSize: 11,
    color: colors.textSecondary,
    marginLeft: 4,
  },
  statPillBold: {
    fontWeight: '700',
    color: colors.text,
  },
});
