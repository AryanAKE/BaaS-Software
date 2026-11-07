/**
 * BaaS Customer Mobile — Reservation Item Card Component
 * Displays booking details with cancellation action for active/pending reservations.
 */
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { borderRadius, spacing } from '../constants/theme';
import { StatusBadge } from './StatusBadge';
import { Reservation } from '../types/api';

interface ReservationCardProps {
  reservation: Reservation;
  onCancel?: (id: number) => void;
  isCancelling?: boolean;
  cancelling?: boolean;
}

export const ReservationCard: React.FC<ReservationCardProps> = ({
  reservation,
  onCancel,
  isCancelling = false,
  cancelling = false,
}) => {
  const { colors } = useTheme();
  const activeCancelling = isCancelling || cancelling;

  const isCancellable =
    reservation.status === 'CONFIRMED' || reservation.status === 'PENDING';

  const formatDateTime = (dateStr?: string) => {
    if (!dateStr) return 'N/A';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-IN', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  const handleCancelPress = () => {
    Alert.alert(
      'Cancel Reservation',
      `Are you sure you want to cancel your slot reservation at ${reservation.station_name || 'this station'}?`,
      [
        { text: 'Keep Slot', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: () => onCancel && onCancel(reservation.id),
        },
      ]
    );
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.topRow}>
        <View style={styles.titleArea}>
          <Text style={[styles.stationTitle, { color: colors.text }]}>
            {reservation.station_name || `Station #${reservation.station_id}`}
          </Text>
          <Text style={[styles.vehicleSub, { color: colors.textSecondary }]}>
            {reservation.vehicle_make ? `${reservation.vehicle_make} ${reservation.vehicle_model || ''}` : 'EV'} • {reservation.vehicle_license_plate || ''}
          </Text>
        </View>
        <StatusBadge status={reservation.status} size="sm" />
      </View>

      <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />

      <View style={styles.detailsRow}>
        <View>
          <Text style={[styles.label, { color: colors.textMuted }]}>SCHEDULED SLOT</Text>
          <Text style={[styles.val, { color: colors.text }]}>
            {formatDateTime(reservation.scheduled_time)}
          </Text>
        </View>

        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[styles.label, { color: colors.textMuted }]}>AMOUNT</Text>
          <Text style={[styles.val, { color: colors.primary }]}>
            ₹{reservation.price_amount.toFixed(0)}
          </Text>
        </View>
      </View>

      {isCancellable && onCancel && (
        <View style={styles.cancelActionRow}>
          <TouchableOpacity
            style={[styles.cancelBtn, { borderColor: colors.border }]}
            onPress={handleCancelPress}
            disabled={activeCancelling}
            activeOpacity={0.7}
          >
            <Ionicons name="close-circle-outline" size={14} color={colors.danger} />
            <Text style={[styles.cancelBtnText, { color: colors.danger }]}>
              {activeCancelling ? 'Cancelling...' : 'Cancel Booking'}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.sm + 2,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  titleArea: {
    flex: 1,
    marginRight: spacing.sm,
  },
  stationTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  vehicleSub: {
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: 1,
    marginVertical: spacing.sm,
  },
  detailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  val: {
    fontSize: 13,
    fontWeight: '700',
  },
  cancelActionRow: {
    marginTop: spacing.sm + 2,
    alignItems: 'flex-end',
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: borderRadius.round,
    borderWidth: 1,
  },
  cancelBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
