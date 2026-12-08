/**
 * BaaS Customer Mobile — Status Badge Component
 * Organic EV pill with soft semantic tint and clean typography.
 */
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { borderRadius, spacing } from '../constants/theme';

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
  const { colors, isDark } = useTheme();
  const normalized = status.toUpperCase();

  let bg = colors.cardElevated;
  let text = colors.textSecondary;
  let dot = colors.textMuted;

  switch (normalized) {
    case 'AVAILABLE':
    case 'ACTIVE':
    case 'COMPLETED':
    case 'CONFIRMED':
    case 'OPTIMAL':
      bg = isDark ? 'rgba(155, 234, 81, 0.12)' : '#DCFCE7';
      text = colors.primary;
      dot = colors.primary;
      break;
    case 'CHARGING':
    case 'CHECKED_IN':
    case 'IN_PROGRESS':
      bg = isDark ? 'rgba(64, 169, 255, 0.12)' : '#DBEAFE';
      text = colors.info;
      dot = colors.info;
      break;
    case 'IN_USE':
      bg = isDark ? 'rgba(117, 216, 41, 0.14)' : '#F0FDF4';
      text = colors.primary;
      dot = colors.primary;
      break;
    case 'RESERVED':
    case 'PENDING':
    case 'WARNING':
      bg = isDark ? 'rgba(245, 166, 35, 0.12)' : '#FEF3C7';
      text = colors.warning;
      dot = colors.warning;
      break;
    case 'FAULTY':
    case 'FAULT':
    case 'CRITICAL':
    case 'DANGER':
    case 'OFFLINE':
    case 'CANCELLED':
    case 'EXPIRED':
      bg = isDark ? 'rgba(255, 77, 79, 0.12)' : '#FEE2E2';
      text = colors.danger;
      dot = colors.danger;
      break;
    case 'MAINTENANCE':
    case 'RETIRED':
      bg = isDark ? '#222222' : '#F3F4F6';
      text = colors.textMuted;
      dot = colors.textMuted;
      break;
  }

  const displayText = label || normalized.replace(/_/g, ' ');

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
    paddingVertical: 3,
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
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  textSm: {
    fontSize: 10,
  },
});
