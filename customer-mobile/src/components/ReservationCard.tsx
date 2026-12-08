/**
 * BaaS Customer Mobile — Reservation Item Card Component
 * Styled in the premium Organic EV aesthetic:
 * - 22px curved elevated cards
 * - Crisp borders and botanical green badges
 * - Subtle status details & soft destructive action pill
 */
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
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
  const { isDark } = useTheme();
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
    <View style={[styles.card, isDark && styles.cardDark]}>
      <View style={styles.topRow}>
        <View style={styles.iconAndTitle}>
          <View style={styles.stationIconCircle}>
            <Ionicons name="location" size={17} color="#16A34A" />
          </View>
          <View style={styles.titleArea}>
            <Text style={[styles.stationTitle, isDark && styles.textWhite]}>
              {reservation.station_name || `Station #${reservation.station_id}`}
            </Text>
            <Text style={[styles.vehicleSub, isDark && styles.textMuted]}>
              {reservation.vehicle_make ? `${reservation.vehicle_make} ${reservation.vehicle_model || ''}` : 'EV'} • {reservation.vehicle_license_plate || ''}
            </Text>
          </View>
        </View>
        <StatusBadge status={reservation.status} size="sm" />
      </View>

      <View style={[styles.divider, isDark && styles.dividerDark]} />

      <View style={styles.detailsRow}>
        <View>
          <Text style={[styles.label, isDark && styles.textMuted]}>SCHEDULED SLOT</Text>
          <Text style={[styles.val, isDark && styles.textWhite]}>
            {formatDateTime(reservation.scheduled_time)}
          </Text>
        </View>

        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[styles.label, isDark && styles.textMuted]}>SLOT FEE</Text>
          <Text style={styles.valGreen}>
            ₹{reservation.price_amount.toFixed(0)}
          </Text>
        </View>
      </View>

      {isCancellable && onCancel && (
        <View style={styles.cancelActionRow}>
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={handleCancelPress}
            disabled={activeCancelling}
            activeOpacity={0.7}
          >
            <Ionicons name="close-circle-outline" size={14} color="#EF4444" />
            <Text style={styles.cancelBtnText}>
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
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EDF5EF',
    marginBottom: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  cardDark: {
    backgroundColor: '#121212',
    borderColor: '#1E293B',
    shadowOpacity: 0.2,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  iconAndTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
    gap: 10,
  },
  stationIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EBF8EE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleArea: {
    flex: 1,
  },
  stationTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  vehicleSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 12,
  },
  dividerDark: {
    backgroundColor: '#1E293B',
  },
  detailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.4,
    marginBottom: 3,
  },
  val: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  valGreen: {
    fontSize: 14,
    fontWeight: '800',
    color: '#16A34A',
  },
  cancelActionRow: {
    marginTop: 12,
    alignItems: 'flex-end',
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
  },
  cancelBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#EF4444',
  },
  textWhite: {
    color: '#FFFFFF',
  },
  textMuted: {
    color: '#94A3B8',
  },
});
