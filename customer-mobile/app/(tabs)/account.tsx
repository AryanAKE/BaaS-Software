/**
 * BaaS Customer Mobile — Account & Settings Tab
 * Features:
 * - Customer Profile & Phone
 * - Theme Selector (Dark AMOLED / Light / System)
 * - Registered EV Vehicles (Ather 450X, etc.)
 * - Subscription Management & Available Plans catalog
 * - API Host LAN Configurator
 * - Secure Sign Out
 * Modern Organic EV design (AMOLED Pure Black & Clean Light Mode).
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
import { useQuery } from '@tanstack/react-query';

import { useTheme, ThemeMode } from '../../src/context/ThemeContext';
import { useAuth } from '../../src/context/AuthContext';
import { customerApi, subscriptionApi } from '../../src/services/api';
import { Button } from '../../src/components/Button';
import { Input } from '../../src/components/Input';
import { StatusBadge } from '../../src/components/StatusBadge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { spacing, borderRadius } from '../../src/constants/theme';
import { getApiBaseUrl, setApiBaseUrl, resetApiBaseUrl } from '../../src/constants/config';

export default function AccountScreen() {
  const { colors, themeMode, setThemeMode, isDark } = useTheme();
  const { user, logout } = useAuth();

  const [currentApiUrl, setCurrentApiUrl] = useState('');
  const [editApiUrl, setEditApiUrl] = useState('');
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showPlansModal, setShowPlansModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    getApiBaseUrl().then((url) => {
      setCurrentApiUrl(url);
      setEditApiUrl(url);
    });
  }, []);

  // 1. Fetch Customer EV Vehicles
  const {
    data: vehicles = [],
    isLoading: vehiclesLoading,
  } = useQuery({
    queryKey: ['myVehicles'],
    queryFn: () => customerApi.listVehicles(),
    staleTime: 30000,
  });

  // 2. Fetch Active Subscription
  const {
    data: activeSub,
    isLoading: subLoading,
  } = useQuery({
    queryKey: ['mySubAccount'],
    queryFn: () => subscriptionApi.getMySubscription(),
    staleTime: 30000,
  });

  // 3. Fetch Plans Catalog
  const {
    data: plans = [],
    isLoading: plansLoading,
  } = useQuery({
    queryKey: ['plansCatalog'],
    queryFn: () => subscriptionApi.listPlans(),
    staleTime: 60000,
  });

  const handleSaveApiUrl = async () => {
    if (editApiUrl.trim()) {
      await setApiBaseUrl(editApiUrl);
      const updated = await getApiBaseUrl();
      setCurrentApiUrl(updated);
      setShowConfigModal(false);
      Alert.alert('Configuration Saved', 'API Host URL updated successfully.');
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
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const formatDate = (dateStr?: string | null) => {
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
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      {/* Top Header */}
      <View style={styles.header}>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Account & Settings</Text>
        <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
          Manage vehicles, subscriptions, appearance and connectivity
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Profile Card */}
        <View style={[styles.profileCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={[styles.avatar, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
            <Text style={[styles.avatarText, { color: colors.primary }]}>
              {getInitials(user?.full_name)}
            </Text>
          </View>
          <Text style={[styles.profileName, { color: colors.text }]}>{user?.full_name || 'Customer'}</Text>
          <Text style={[styles.profileEmail, { color: colors.textSecondary }]}>{user?.email}</Text>
          <View style={{ marginTop: spacing.sm }}>
            <StatusBadge status="ACTIVE" label="VERIFIED EV OWNER" size="sm" />
          </View>
        </View>

        {/* ── Section 1: Appearance & Theme Selector ─────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>APPEARANCE (THEME)</Text>
        </View>

        <View style={[styles.themeSelectorCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {(['dark', 'light', 'system'] as ThemeMode[]).map((mode) => {
            const isSelected = themeMode === mode;
            let modeTitle = 'AMOLED Dark';
            let modeIcon: keyof typeof Ionicons.glyphMap = 'moon';
            if (mode === 'light') {
              modeTitle = 'Pure Light';
              modeIcon = 'sunny';
            } else if (mode === 'system') {
              modeTitle = 'Device System';
              modeIcon = 'phone-portrait';
            }

            return (
              <TouchableOpacity
                key={mode}
                style={[
                  styles.themeOptionBtn,
                  {
                    backgroundColor: isSelected ? colors.primarySubtle : colors.surface,
                    borderColor: isSelected ? colors.primary : colors.borderSubtle,
                  },
                ]}
                onPress={() => setThemeMode(mode)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={modeIcon}
                  size={16}
                  color={isSelected ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.themeOptionText,
                    {
                      color: isSelected ? colors.primary : colors.text,
                      fontWeight: isSelected ? '700' : '500',
                    },
                  ]}
                >
                  {modeTitle}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ── Section 2: Registered EV Vehicles ─────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            REGISTERED EV VEHICLES ({vehicles.length})
          </Text>
        </View>

        {vehiclesLoading ? (
          <SkeletonLoader height={70} borderRadiusValue={borderRadius.md} style={{ marginBottom: 10 }} />
        ) : vehicles.length > 0 ? (
          vehicles.map((v) => (
            <View
              key={v.id}
              style={[styles.vehicleCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.vehicleTop}>
                <View style={styles.vehicleTitleArea}>
                  <View style={styles.vehicleNameRow}>
                    <Text style={[styles.vehicleName, { color: colors.text }]}>
                      {v.make} {v.model}
                    </Text>
                    {v.is_primary && (
                      <View style={[styles.primaryPill, { backgroundColor: colors.primarySubtle }]}>
                        <Text style={[styles.primaryPillText, { color: colors.primary }]}>PRIMARY</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.vehiclePlate, { color: colors.textSecondary }]}>
                    {v.license_plate} • Model Year {v.year}
                  </Text>
                </View>
                <View style={[styles.carIconBox, { backgroundColor: colors.surface }]}>
                  <Ionicons name="car-outline" size={20} color={colors.primary} />
                </View>
              </View>

              <View style={[styles.vehicleDivider, { backgroundColor: colors.borderSubtle }]} />

              <View style={styles.vehicleBottom}>
                <View>
                  <Text style={[styles.vLabel, { color: colors.textMuted }]}>BATTERY SPEC</Text>
                  <Text style={[styles.vVal, { color: colors.text }]}>{v.battery_type}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[styles.vLabel, { color: colors.textMuted }]}>PACK CAPACITY</Text>
                  <Text style={[styles.vVal, { color: colors.primary }]}>{v.battery_capacity_kwh} kWh</Text>
                </View>
              </View>
            </View>
          ))
        ) : (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Ionicons name="car-sport-outline" size={28} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No Vehicles Registered</Text>
            <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
              Register an EV scooter or vehicle to pair with swap stations.
            </Text>
          </View>
        )}

        {/* ── Section 3: Subscription Management ────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>SUBSCRIPTION & PLANS</Text>
        </View>

        <View style={[styles.subCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {activeSub ? (
            <View>
              <View style={styles.subCardTop}>
                <View>
                  <Text style={[styles.subPlanTitle, { color: colors.text }]}>{activeSub.plan_name}</Text>
                  <Text style={[styles.subPlanCycle, { color: colors.textSecondary }]}>
                    {activeSub.billing_cycle} • ₹{activeSub.price_inr.toFixed(0)}
                  </Text>
                </View>
                <StatusBadge status="ACTIVE" size="sm" />
              </View>
              <View style={styles.subStatsRow}>
                <Text style={[styles.subStatText, { color: colors.textSecondary }]}>
                  Remaining Swaps:{' '}
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>
                    {activeSub.remaining_swaps !== null ? `${activeSub.remaining_swaps} Swaps` : 'Unlimited'}
                  </Text>
                </Text>
                <Text style={[styles.subStatText, { color: colors.textSecondary }]}>
                  Renews: <Text style={{ color: colors.text, fontWeight: '600' }}>{formatDate(activeSub.expires_at)}</Text>
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.subCardTop}>
              <View>
                <Text style={[styles.subPlanTitle, { color: colors.text }]}>Pay-Per-Swap Active</Text>
                <Text style={[styles.subPlanCycle, { color: colors.textSecondary }]}>Standard ₹80 / swap</Text>
              </View>
              <StatusBadge status="ACTIVE" label="PAY PER SWAP" size="sm" />
            </View>
          )}

          <Button
            title="Browse All Subscription Plans"
            variant="outline"
            size="sm"
            style={{ marginTop: spacing.md }}
            icon={<Ionicons name="card-outline" size={14} color={colors.text} />}
            onPress={() => setShowPlansModal(true)}
          />
        </View>

        {/* ── Section 4: Network & Settings ─────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>NETWORK & CONNECTIVITY</Text>
        </View>

        <View style={[styles.cardGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity
            style={styles.settingRow}
            onPress={() => setShowConfigModal(true)}
            activeOpacity={0.7}
          >
            <View style={styles.settingLeft}>
              <Ionicons name="wifi-outline" size={18} color={colors.primary} />
              <View style={{ marginLeft: spacing.md, flex: 1 }}>
                <Text style={[styles.settingTitle, { color: colors.text }]}>Backend API Host</Text>
                <Text style={[styles.settingSub, { color: colors.textSecondary }]} numberOfLines={1}>
                  {currentApiUrl}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={[styles.settingDivider, { backgroundColor: colors.borderSubtle }]} />

          <View style={styles.settingRow}>
            <View style={styles.settingLeft}>
              <Ionicons name="call-outline" size={18} color={colors.textSecondary} />
              <View style={{ marginLeft: spacing.md }}>
                <Text style={[styles.settingTitle, { color: colors.text }]}>Phone Number</Text>
                <Text style={[styles.settingSub, { color: colors.textSecondary }]}>
                  {user?.phone || 'Not provided'}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* ── Section 5: Logout ──────────────────────────────────────────────── */}
        <View style={styles.logoutWrapper}>
          <Button
            title="Sign Out"
            variant="danger"
            size="lg"
            loading={isLoggingOut}
            icon={<Ionicons name="log-out-outline" size={18} color="#FFFFFF" />}
            onPress={handleLogout}
          />
        </View>
      </ScrollView>

      {/* Plans Catalog Modal */}
      <Modal
        visible={showPlansModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowPlansModal(false)}
      >
        <View style={[styles.modalCanvas, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Subscription Plans</Text>
              <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
                Flexible plans for daily EV commuters & occasional riders
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setShowPlansModal(false)}
              style={[styles.closeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.plansScroll}>
            {plans.map((p) => (
              <View
                key={p.id}
                style={[styles.planCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={styles.planCardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.planCardName, { color: colors.text }]}>{p.name}</Text>
                    <Text style={[styles.planCardDesc, { color: colors.textSecondary }]}>{p.description}</Text>
                  </View>
                  <Text style={[styles.planPrice, { color: colors.primary }]}>
                    ₹{p.price_inr.toFixed(0)}
                  </Text>
                </View>

                <View style={[styles.planCardDivider, { backgroundColor: colors.borderSubtle }]} />

                <View style={styles.planFeatureRow}>
                  <View style={styles.planFeature}>
                    <Ionicons name="repeat" size={14} color={colors.primary} />
                    <Text style={[styles.featureText, { color: colors.text }]}>
                      {p.swaps_included === 0 ? 'Unlimited Swaps' : `${p.swaps_included} Swaps / Cycle`}
                    </Text>
                  </View>
                  {p.swap_discount_pct > 0 && (
                    <View style={styles.planFeature}>
                      <Ionicons name="pricetag" size={14} color={colors.accent} />
                      <Text style={[styles.featureText, { color: colors.text }]}>
                        {p.swap_discount_pct}% Discount on Pay-Per-Swap
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>

      {/* Host Config Modal */}
      <Modal
        visible={showConfigModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowConfigModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.modalHeaderRow}>
              <Ionicons name="settings-outline" size={20} color={colors.primary} />
              <Text style={[styles.modalBoxTitle, { color: colors.text }]}>Configure API Host</Text>
            </View>
            <Text style={[styles.modalBoxDesc, { color: colors.textSecondary }]}>
              Enter your laptop Wi-Fi IP address when testing on physical iPhone via Expo Go.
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
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    marginBottom: spacing.md,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  headerSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingTop: 0,
    paddingBottom: spacing.xxxl + 20,
  },
  profileCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    marginBottom: spacing.sm,
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '800',
  },
  profileName: {
    fontSize: 18,
    fontWeight: '800',
  },
  profileEmail: {
    fontSize: 13,
    marginTop: 2,
  },
  sectionHeader: {
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  // Theme Selector
  themeSelectorCard: {
    flexDirection: 'row',
    borderRadius: borderRadius.lg,
    padding: 4,
    borderWidth: 1,
    gap: 4,
  },
  themeOptionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm + 2,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    gap: 6,
  },
  themeOptionText: {
    fontSize: 11,
  },
  // Vehicle Card
  vehicleCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: spacing.sm + 2,
  },
  vehicleTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  vehicleTitleArea: {
    flex: 1,
  },
  vehicleNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  vehicleName: {
    fontSize: 15,
    fontWeight: '700',
  },
  primaryPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: borderRadius.sm,
  },
  primaryPillText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  vehiclePlate: {
    fontSize: 12,
    marginTop: 2,
  },
  carIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vehicleDivider: {
    height: 1,
    marginVertical: spacing.sm,
  },
  vehicleBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  vLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  vVal: {
    fontSize: 12,
    fontWeight: '600',
  },
  // Subscription Card
  subCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
  },
  subCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  subPlanTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  subPlanCycle: {
    fontSize: 12,
    marginTop: 2,
  },
  subStatsRow: {
    marginTop: spacing.sm,
    gap: 3,
  },
  subStatText: {
    fontSize: 12,
  },
  // Settings
  cardGroup: {
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  settingTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  settingSub: {
    fontSize: 11,
    marginTop: 2,
  },
  settingDivider: {
    height: 1,
  },
  logoutWrapper: {
    marginTop: spacing.xl,
  },
  emptyCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    gap: 4,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  emptySub: {
    fontSize: 12,
    textAlign: 'center',
  },
  // Modal
  modalCanvas: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  modalSub: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  plansScroll: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
    gap: spacing.md,
  },
  planCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
  },
  planCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  planCardName: {
    fontSize: 16,
    fontWeight: '700',
  },
  planCardDesc: {
    fontSize: 12,
    marginTop: 3,
  },
  planPrice: {
    fontSize: 18,
    fontWeight: '800',
    marginLeft: spacing.md,
  },
  planCardDivider: {
    height: 1,
    marginVertical: spacing.sm + 2,
  },
  planFeatureRow: {
    gap: 6,
  },
  planFeature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  featureText: {
    fontSize: 12,
    fontWeight: '500',
  },
  // Small Modal Box
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  modalBox: {
    width: '100%',
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    borderWidth: 1,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  modalBoxTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  modalBoxDesc: {
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.md,
  },
  modalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.md,
  },
});
