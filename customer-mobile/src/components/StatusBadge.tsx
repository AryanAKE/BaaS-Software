/**
 * BaaS Customer Mobile — Status Badge Pill Component
 */
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, borderRadius, spacing } from '../constants/theme';

interface StatusBadgeProps {
  status: string;
  label?: string;
  size?: 'sm' | 'md';
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  size = 'md',
}) => {
  const normalized = status.toUpperCase();

  let bg = colors.surfaceElevated;
  let text = colors.textSecondary;
  let dot = colors.textMuted;

  switch (normalized) {
    case 'AVAILABLE':
    case 'ACTIVE':
    case 'COMPLETED':
      bg = colors.successBackground;
      text = colors.success;
      dot = colors.success;
      break;
    case 'CHARGING':
    case 'IN_PROGRESS':
      bg = 'rgba(0, 210, 255, 0.15)';
      text = colors.primary;
      dot = colors.primary;
      break;
    case 'IN_USE':
      bg = 'rgba(0, 245, 212, 0.15)';
      text = colors.accent;
      dot = colors.accent;
      break;
    case 'RESERVED':
    case 'PENDING':
    case 'WARNING':
      bg = colors.warningBackground;
      text = colors.warning;
      dot = colors.warning;
      break;
    case 'FAULTY':
    case 'FAULT':
    case 'DANGER':
    case 'OFFLINE':
    case 'CANCELLED':
    case 'EXPIRED':
      bg = colors.dangerBackground;
      text = colors.danger;
      dot = colors.danger;
      break;
    case 'MAINTENANCE':
    case 'RETIRED':
      bg = 'rgba(139, 92, 246, 0.15)';
      text = colors.purple;
      dot = colors.purple;
      break;
  }

  const displayText = label || normalized.replace('_', ' ');

  return (
    <View style={[styles.badge, { backgroundColor: bg }, size === 'sm' && styles.badgeSm]}>
      <View style={[styles.dot, { backgroundColor: dot }]} />
      <Text style={[styles.text, { color: text }, size === 'sm' && styles.textSm]}>
        {displayText}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.round,
  },
  badgeSm: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  text: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  textSm: {
    fontSize: 10,
  },
});
