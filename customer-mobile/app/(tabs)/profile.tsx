/**
 * BaaS Customer Mobile — Profile & Settings Screen
 * Features:
 * - Customer profile details & member verification
 * - Configurable API Base URL settings for physical iPhone / Expo Go LAN testing
 * - Secure logout with token revocation
 */
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { useAuth } from '../../src/context/AuthContext';
import { Button } from '../../src/components/Button';
import { Input } from '../../src/components/Input';
import { StatusBadge } from '../../src/components/StatusBadge';
import { colors, spacing, borderRadius } from '../../src/constants/theme';
import {
  getApiBaseUrl,
  setApiBaseUrl,
  resetApiBaseUrl,
} from '../../src/constants/config';

export default function ProfileScreen() {
  const { user, logout } = useAuth();

  const [currentApiUrl, setCurrentApiUrl] = useState('');
  const [editApiUrl, setEditApiUrl] = useState('');
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    getApiBaseUrl().then((url) => {
      setCurrentApiUrl(url);
      setEditApiUrl(url);
    });
  }, []);

  const handleSaveApiUrl = async () => {
    if (editApiUrl.trim()) {
      await setApiBaseUrl(editApiUrl);
      const updated = await getApiBaseUrl();
      setCurrentApiUrl(updated);
      setShowConfigModal(false);
      Alert.alert('Settings Updated', 'API Base URL changed successfully.');
    }
  };

  const handleResetApiUrl = async () => {
    const def = await resetApiBaseUrl();
    setCurrentApiUrl(def);
    setEditApiUrl(def);
    setShowConfigModal(false);
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  const getInitials = (name?: string) => {
    if (!name) return 'CU';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'N/A';
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Profile Card */}
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{getInitials(user?.full_name)}</Text>
          </View>

          <Text style={styles.profileName}>{user?.full_name || 'Customer'}</Text>
          <Text style={styles.profileEmail}>{user?.email}</Text>

          <View style={styles.badgeRow}>
            <StatusBadge status="ACTIVE" label="VERIFIED CUSTOMER" size="sm" />
          </View>
        </View>

        {/* Account Details Group */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>ACCOUNT DETAILS</Text>
        </View>

        <View style={styles.cardGroup}>
          <View style={styles.infoRow}>
            <Ionicons name="call-outline" size={18} color={colors.primary} />
            <Text style={styles.infoLabel}>Phone Number</Text>
            <Text style={styles.infoValue}>{user?.phone || 'Not provided'}</Text>
          </View>

          <View style={styles.rowDivider} />

          <View style={styles.infoRow}>
            <Ionicons name="shield-outline" size={18} color={colors.accent} />
            <Text style={styles.infoLabel}>Role</Text>
            <Text style={styles.infoValue}>{user?.role || 'CUSTOMER'}</Text>
          </View>

          <View style={styles.rowDivider} />

          <View style={styles.infoRow}>
            <Ionicons name="calendar-outline" size={18} color={colors.purple} />
            <Text style={styles.infoLabel}>Member Since</Text>
            <Text style={styles.infoValue}>{formatDate(user?.created_at)}</Text>
          </View>
        </View>

        {/* Network & Development Settings */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>DEVELOPER & NETWORK CONFIG</Text>
        </View>

        <View style={styles.cardGroup}>
          <TouchableOpacity
            style={styles.actionRow}
            onPress={() => setShowConfigModal(true)}
            activeOpacity={0.7}
          >
            <View style={styles.actionLeft}>
              <View style={[styles.iconCircle, { backgroundColor: colors.primaryGlow }]}>
                <Ionicons name="server" size={18} color={colors.primary} />
              </View>
              <View style={{ marginLeft: spacing.md, flex: 1 }}>
                <Text style={styles.actionTitle}>Backend API Host</Text>
                <Text style={styles.actionSubtitle} numberOfLines={1}>
                  {currentApiUrl}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Logout Section */}
        <View style={styles.logoutContainer}>
          <Button
            title="Sign Out"
            variant="danger"
            size="lg"
            loading={isLoggingOut}
            icon={<Ionicons name="log-out-outline" size={18} color={colors.text} />}
            onPress={handleLogout}
          />
        </View>
      </ScrollView>

      {/* Config Modal */}
      <Modal
        visible={showConfigModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowConfigModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Ionicons name="settings-outline" size={20} color={colors.primary} />
              <Text style={styles.modalTitle}>Configure API Host</Text>
            </View>
            <Text style={styles.modalDesc}>
              When using Expo Go on a physical phone, set this to your development machine's local Wi-Fi IP address.
            </Text>

            <Input
              label="API BASE URL"
              placeholder="http://10.89.0.70:8000"
              value={editApiUrl}
              onChangeText={setEditApiUrl}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <View style={styles.modalActions}>
              <Button
                title="Reset"
                variant="ghost"
                size="sm"
                onPress={handleResetApiUrl}
              />
              <View style={{ flex: 1 }} />
              <Button
                title="Cancel"
                variant="secondary"
                size="sm"
                onPress={() => setShowConfigModal(false)}
                style={{ marginRight: spacing.sm }}
              />
              <Button
                title="Save"
                variant="primary"
                size="sm"
                onPress={handleSaveApiUrl}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  profileCard: {
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  avatarText: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.primaryLight,
  },
  profileName: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: 0.3,
  },
  profileEmail: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  badgeRow: {
    marginTop: spacing.md,
  },
  sectionHeader: {
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    letterSpacing: 0.8,
  },
  cardGroup: {
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  infoLabel: {
    flex: 1,
    fontSize: 13,
    color: colors.textSecondary,
    marginLeft: spacing.md,
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  rowDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 2,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
  },
  actionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: spacing.sm,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  actionSubtitle: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  logoutContainer: {
    marginTop: spacing.xl,
  },
  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    backgroundColor: colors.surfaceCard,
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  modalDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
    marginBottom: spacing.md,
  },
  modalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
  },
});
