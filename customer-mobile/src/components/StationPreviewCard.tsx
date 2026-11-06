/**
 * BaaS Customer Mobile — Station Preview Card Component
 * Modern Organic EV styling with live availability pills.
 */
import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { borderRadius, spacing } from '../constants/theme';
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
  const { colors } = useTheme();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? colors.cardPressed : colors.card,
          borderColor: colors.border,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.nameGroup}>
          <Text style={[styles.stationName, { color: colors.text }]} numberOfLines={1}>
            {station.name}
          </Text>
          <Text style={[styles.address, { color: colors.textSecondary }]} numberOfLines={1}>
            <Ionicons name="location-outline" size={12} color={colors.textSecondary} />{' '}
            {station.address}, {station.city}
          </Text>
        </View>
        <StatusBadge status={station.status} size="sm" />
      </View>

      <View style={styles.statsRow}>
        <View style={[styles.statPill, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Ionicons name="flash" size={13} color={colors.primary} />
          <Text style={[styles.statPillText, { color: colors.textSecondary }]}>
            <Text style={[styles.statPillBold, { color: colors.primary }]}>{station.available_batteries}</Text> Ready
          </Text>
        </View>

        <View style={[styles.statPill, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Ionicons name="sync-outline" size={13} color={colors.info} />
          <Text style={[styles.statPillText, { color: colors.textSecondary }]}>
            <Text style={[styles.statPillBold, { color: colors.text }]}>{station.charging_batteries}</Text> Charging
          </Text>
        </View>

        <View style={[styles.statPill, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
          <Ionicons name="grid-outline" size={13} color={colors.textMuted} />
          <Text style={[styles.statPillText, { color: colors.textSecondary }]}>
            <Text style={[styles.statPillBold, { color: colors.text }]}>{station.total_slots}</Text> Slots
          </Text>
        </View>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: borderRadius.lg,
    padding: spacing.md + 2,
    borderWidth: 1,
    marginBottom: spacing.sm + 2,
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
    fontWeight: '800',
    marginBottom: 2,
  },
  address: {
    fontSize: 12,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    gap: 4,
  },
  statPillText: {
    fontSize: 11,
  },
  statPillBold: {
    fontWeight: '700',
  },
});
