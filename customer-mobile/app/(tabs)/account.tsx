/**
 * BaaS Customer Mobile — Account & Settings Tab
 * Visual style inspired by high-end modern EV automotive reference:
 * - Customer profile card with verified badge and capsule edit action.
 * - Floating capsule pill theme mode switcher (AMOLED Dark, Pure Light, System).
 * - Registered EV vehicles cards with battery spec, capacity, and capsule register button.
 * - Subscription management & plans catalog with capsule subscribe/switch actions.
 * - Backend API host configuration modal.
 * - Prominent capsule sign out action.
 * Modern Organic EV design (AMOLED Pure Black & Clean White).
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
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useTheme, ThemeMode } from '../../src/context/ThemeContext';
import { useAuth } from '../../src/context/AuthContext';
import { customerApi, subscriptionApi } from '../../src/services/api';
import { Button } from '../../src/components/Button';
import { Input } from '../../src/components/Input';
import { StatusBadge } from '../../src/components/StatusBadge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import { EmptyState } from '../../src/components/EmptyState';
import { spacing, borderRadius } from '../../src/constants/theme';
import { getApiBaseUrl, setApiBaseUrl, resetApiBaseUrl } from '../../src/constants/config';
import { Plan } from '../../src/types/api';

export default function AccountScreen() {
  const { colors, themeMode, setThemeMode, isDark } = useTheme();
  const { user, refreshProfile, logout } = useAuth();
  const queryClient = useQueryClient();

  // Modals state
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [showAddVehicleModal, setShowAddVehicleModal] = useState(false);
  const [showPlansModal, setShowPlansModal] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);

  // Edit Profile form
  const [editFullName, setEditFullName] = useState(user?.full_name || '');
  const [editPhone, setEditPhone] = useState(user?.phone || '');
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);

  // Add Vehicle form
  const [vMake, setVMake] = useState('Ather');
  const [vModel, setVModel] = useState('450X');
  const [vYear, setVYear] = useState('2024');
  const [vPlate, setVPlate] = useState('KA01EV1234');
  const [vBatteryType, setVBatteryType] = useState('51.2V-30Ah');
  const [vCapacityKwh, setVCapacityKwh] = useState('3.7');
  const [isAddingVehicle, setIsAddingVehicle] = useState(false);
  const [deletingVehicleId, setDeletingVehicleId] = useState<number | null>(null);

  // Subscribing plan state
  const [subscribingPlanId, setSubscribingPlanId] = useState<number | null>(null);

  // Host config form
  const [currentApiUrl, setCurrentApiUrl] = useState('');
  const [editApiUrl, setEditApiUrl] = useState('');
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    getApiBaseUrl().then((url) => {
      setCurrentApiUrl(url);
      setEditApiUrl(url);
    });
  }, []);

  useEffect(() => {
    if (user) {
      setEditFullName(user.full_name || '');
      setEditPhone(user.phone || '');
    }
  }, [user]);

  // 1. Fetch Customer EV Vehicles
  const {
    data: vehicles = [],
    isLoading: vehiclesLoading,
    refetch: refetchVehicles,
  } = useQuery({
    queryKey: ['myVehicles'],
    queryFn: () => customerApi.listVehicles(),
    staleTime: 20000,
  });

  // 2. Fetch Active Subscription
  const {
    data: activeSub,
    isLoading: subLoading,
    refetch: refetchSub,
  } = useQuery({
    queryKey: ['mySubAccount'],
    queryFn: () => subscriptionApi.getMySubscription(),
    staleTime: 20000,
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

  // Handle Edit Profile Save
  const handleSaveProfile = async () => {
    if (!editFullName.trim()) {
      Alert.alert('Validation Error', 'Full name cannot be empty.');
      return;
    }

    try {
      setIsUpdatingProfile(true);
      await customerApi.updateProfile({
        full_name: editFullName.trim(),
        phone: editPhone.trim() || undefined,
      });
      await refreshProfile();
      setShowEditProfileModal(false);
      Alert.alert('Profile Updated', 'Your personal details were saved successfully.');
    } catch (err: any) {
      const msg = err.response?.data?.detail || err.message || 'Could not update profile.';
      Alert.alert('Update Failed', msg);
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  // Handle Add Vehicle Save
  const handleAddVehicle = async () => {
    if (!vMake.trim() || !vModel.trim() || !vPlate.trim()) {
      Alert.alert('Validation Error', 'Make, model, and license plate are required.');
      return;
    }

    try {
      setIsAddingVehicle(true);
      await customerApi.addVehicle({
        make: vMake.trim(),
        model: vModel.trim(),
        year: parseInt(vYear, 10) || new Date().getFullYear(),
        license_plate: vPlate.trim().toUpperCase(),
        battery_type: vBatteryType.trim(),
        battery_capacity_kwh: parseFloat(vCapacityKwh) || 3.5,
        is_primary: vehicles.length === 0,
      });

      await queryClient.invalidateQueries({ queryKey: ['myVehicles'] });
      setShowAddVehicleModal(false);
      setVPlate('');
      Alert.alert('Vehicle Registered', `${vMake} ${vModel} was successfully added to your account.`);
    } catch (err: any) {
      const msg = err.response?.data?.detail || err.message || 'Could not register vehicle.';
      Alert.alert('Registration Failed', msg);
    } finally {
      setIsAddingVehicle(false);
    }
  };

  // Handle Delete Vehicle
  const handleDeleteVehicle = (vehicleId: number, name: string) => {
    Alert.alert(
      'Remove Vehicle',
      `Are you sure you want to remove ${name} from your registered vehicles?`,
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              setDeletingVehicleId(vehicleId);
              await customerApi.deleteVehicle(vehicleId);
              await queryClient.invalidateQueries({ queryKey: ['myVehicles'] });
              Alert.alert('Vehicle Removed', 'The vehicle has been removed from your account.');
            } catch (err: any) {
              const msg = err.response?.data?.detail || err.message || 'Could not delete vehicle.';
              Alert.alert('Error', msg);
            } finally {
              setDeletingVehicleId(null);
            }
          },
        },
      ]
    );
  };

  // Handle Plan Subscription
  const handleSubscribePlan = async (plan: Plan) => {
    Alert.alert(
      'Confirm Subscription',
      `Subscribe to ${plan.name} for ₹${plan.price_inr.toFixed(0)} / ${plan.billing_cycle.toLowerCase()}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Subscribe Now',
          onPress: async () => {
            try {
              setSubscribingPlanId(plan.id);
              await subscriptionApi.subscribe({ plan_id: plan.id });
              await Promise.allSettled([
                queryClient.invalidateQueries({ queryKey: ['mySubAccount'] }),
                queryClient.invalidateQueries({ queryKey: ['mySubscription'] }),
                queryClient.invalidateQueries({ queryKey: ['myTransactionsActivity'] }),
              ]);
              setShowPlansModal(false);
              Alert.alert(
                'Subscribed Successfully!',
                `You are now active on the ${plan.name} plan with ${plan.swaps_included === 0 ? 'unlimited' : plan.swaps_included} swaps!`
              );
            } catch (err: any) {
              const msg = err.response?.data?.detail || err.message || 'Subscription failed.';
              Alert.alert('Subscription Error', msg);
            } finally {
              setSubscribingPlanId(null);
            }
          },
        },
      ]
    );
  };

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
    Alert.alert('Sign Out', 'Are you sure you want to log out of your BaaS account?', [
      { text: 'Stay', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          setIsLoggingOut(true);
          try {
            await logout();
          } finally {
            setIsLoggingOut(false);
          }
        },
      },
    ]);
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
      <View style={styles.topHeader}>
        <Text style={[styles.screenTitle, { color: colors.text }]}>Account & Settings</Text>
        <Text style={[styles.screenSubtitle, { color: colors.textSecondary }]}>
          Manage profile, registered vehicles, subscriptions and preferences
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Profile Card */}
        <View style={[styles.profileCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.profileTopRow}>
            <View style={[styles.avatarCircle, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
              <Text style={[styles.avatarText, { color: colors.primary }]}>
                {getInitials(user?.full_name)}
              </Text>
            </View>

            <View style={styles.profileTextCol}>
              <Text style={[styles.profileName, { color: colors.text }]}>{user?.full_name || 'Customer'}</Text>
              <Text style={[styles.profileEmail, { color: colors.textSecondary }]}>{user?.email}</Text>
              <Text style={[styles.profilePhone, { color: colors.textMuted }]}>
                {user?.phone ? `📱 ${user.phone}` : 'No phone linked'}
              </Text>
            </View>
          </View>

          <View style={[styles.cardDividerSubtle, { backgroundColor: colors.borderSubtle }]} />

          <View style={styles.profileBottomRow}>
            <StatusBadge status="ACTIVE" label="VERIFIED EV OWNER" size="sm" />
            <TouchableOpacity
              style={[styles.editCapsuleBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => setShowEditProfileModal(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="create-outline" size={14} color={colors.primary} />
              <Text style={[styles.editCapsuleText, { color: colors.primary }]}>Edit Profile</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Section 1: Appearance & Theme Switcher (Floating Capsule) ──────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>APPEARANCE (THEME)</Text>
        </View>

        <View style={[styles.themeCapsuleBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {(['dark', 'light', 'system'] as ThemeMode[]).map((mode) => {
            const isSelected = themeMode === mode;
            let modeTitle = 'AMOLED Dark';
            let modeIcon: keyof typeof Ionicons.glyphMap = 'moon';
            if (mode === 'light') {
              modeTitle = 'Pure Light';
              modeIcon = 'sunny';
            } else if (mode === 'system') {
              modeTitle = 'System Default';
              modeIcon = 'phone-portrait';
            }

            return (
              <TouchableOpacity
                key={mode}
                style={[
                  styles.themePill,
                  {
                    backgroundColor: isSelected ? (isDark ? '#1F1F1F' : colors.primarySubtle) : 'transparent',
                    borderColor: isSelected ? colors.primary : 'transparent',
                  },
                ]}
                onPress={() => setThemeMode(mode)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={modeIcon}
                  size={15}
                  color={isSelected ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.themePillText,
                    {
                      color: isSelected ? colors.primary : colors.text,
                      fontWeight: isSelected ? '800' : '600',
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
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>
            REGISTERED EV VEHICLES ({vehicles.length})
          </Text>
          <TouchableOpacity onPress={() => setShowAddVehicleModal(true)} activeOpacity={0.7}>
            <Text style={[styles.sectionLinkText, { color: colors.primary }]}>+ Add Vehicle</Text>
          </TouchableOpacity>
        </View>

        {vehiclesLoading ? (
          <SkeletonLoader height={70} borderRadiusValue={borderRadius.lg} style={{ marginBottom: 10 }} />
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

                {/* Circular Delete Vehicle Button */}
                <TouchableOpacity
                  style={[styles.deleteCircleBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  onPress={() => handleDeleteVehicle(v.id, `${v.make} ${v.model}`)}
                  activeOpacity={0.7}
                  disabled={deletingVehicleId === v.id}
                >
                  {deletingVehicleId === v.id ? (
                    <ActivityIndicator size="small" color={colors.danger} />
                  ) : (
                    <Ionicons name="trash-outline" size={15} color={colors.danger} />
                  )}
                </TouchableOpacity>
              </View>

              <View style={[styles.cardDividerSubtle, { backgroundColor: colors.borderSubtle }]} />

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
          <EmptyState
            icon="car-sport-outline"
            title="No Vehicles Registered"
            description="Add your electric scooter or vehicle to pair with swap stations and reserve slots."
            actionTitle="Add Vehicle Now"
            onActionPress={() => setShowAddVehicleModal(true)}
          />
        )}

        {/* ── Section 3: Subscription & Plans ───────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>SUBSCRIPTION & PLANS</Text>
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
                  <Text style={{ color: colors.primary, fontWeight: '800' }}>
                    {activeSub.remaining_swaps !== null ? `${activeSub.remaining_swaps} Swaps` : 'Unlimited'}
                  </Text>
                </Text>
                <Text style={[styles.subStatText, { color: colors.textSecondary }]}>
                  Renews: <Text style={{ color: colors.text, fontWeight: '700' }}>{formatDate(activeSub.expires_at)}</Text>
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.subCardTop}>
              <View>
                <Text style={[styles.subPlanTitle, { color: colors.text }]}>Pay-Per-Swap Active</Text>
                <Text style={[styles.subPlanCycle, { color: colors.textSecondary }]}>Standard ₹80 / swap billing</Text>
              </View>
              <StatusBadge status="ACTIVE" label="PAY PER SWAP" size="sm" />
            </View>
          )}

          <Button
            title={activeSub ? 'Change Subscription Plan' : 'Browse All Subscription Plans'}
            variant="outline"
            size="sm"
            style={{ marginTop: spacing.md }}
            icon={<Ionicons name="card-outline" size={14} color={colors.text} />}
            onPress={() => setShowPlansModal(true)}
          />
        </View>

        {/* ── Section 4: Network & Settings ─────────────────────────────────── */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionHeading, { color: colors.textSecondary }]}>NETWORK & CONNECTIVITY</Text>
        </View>

        <View style={[styles.cardGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity
            style={styles.settingRow}
            onPress={() => setShowConfigModal(true)}
            activeOpacity={0.7}
          >
            <View style={styles.settingLeft}>
              <View style={[styles.settingIconCircle, { backgroundColor: colors.primarySubtle }]}>
                <Ionicons name="wifi" size={16} color={colors.primary} />
              </View>
              <View style={{ marginLeft: spacing.md, flex: 1 }}>
                <Text style={[styles.settingTitle, { color: colors.text }]}>Backend API Host</Text>
                <Text style={[styles.settingSub, { color: colors.textSecondary }]} numberOfLines={1}>
                  {currentApiUrl}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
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

      {/* ── Modal 1: Edit Profile ────────────────────────────────────────────── */}
      <Modal
        visible={showEditProfileModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowEditProfileModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.modalHeaderRow}>
              <Ionicons name="person-circle-outline" size={22} color={colors.primary} />
              <Text style={[styles.modalBoxTitle, { color: colors.text }]}>Edit Personal Details</Text>
            </View>

            <Input
              label="FULL NAME"
              placeholder="e.g. Rahul Sharma"
              value={editFullName}
              onChangeText={setEditFullName}
              autoCapitalize="words"
            />

            <Input
              label="PHONE NUMBER"
              placeholder="e.g. +91 98765 43210"
              value={editPhone}
              onChangeText={setEditPhone}
              keyboardType="phone-pad"
            />

            <View style={styles.modalActions}>
              <Button
                title="Cancel"
                variant="secondary"
                size="sm"
                onPress={() => setShowEditProfileModal(false)}
                style={{ marginRight: spacing.sm }}
              />
              <Button
                title="Save Changes"
                variant="primary"
                size="sm"
                loading={isUpdatingProfile}
                onPress={handleSaveProfile}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Modal 2: Add EV Vehicle ─────────────────────────────────────────── */}
      <Modal
        visible={showAddVehicleModal}
        presentationStyle="pageSheet"
        animationType="slide"
        onRequestClose={() => setShowAddVehicleModal(false)}
      >
        <View style={[styles.modalCanvas, { backgroundColor: colors.background }]}>
          <View style={[styles.modalSheetHeader, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Register EV Vehicle</Text>
              <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
                Pair your electric vehicle for automated battery swap matching
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setShowAddVehicleModal(false)}
              style={[styles.closeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Ionicons name="close" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.addVehicleScroll}>
            <Input
              label="VEHICLE MAKE"
              placeholder="e.g. Ather, Ola Electric, Revolt"
              value={vMake}
              onChangeText={setVMake}
              autoCapitalize="words"
            />

            <Input
              label="VEHICLE MODEL"
              placeholder="e.g. 450X, S1 Pro, RV400"
              value={vModel}
              onChangeText={setVModel}
              autoCapitalize="words"
            />

            <Input
              label="MODEL YEAR"
              placeholder="2024"
              value={vYear}
              onChangeText={setVYear}
              keyboardType="number-pad"
            />

            <Input
              label="LICENSE PLATE NUMBER"
              placeholder="e.g. KA01EV1234"
              value={vPlate}
              onChangeText={setVPlate}
              autoCapitalize="characters"
            />

            <Input
              label="BATTERY TYPE SPECIFICATION"
              placeholder="51.2V-30Ah"
              value={vBatteryType}
              onChangeText={setVBatteryType}
            />

            <Input
              label="BATTERY CAPACITY (KWH)"
              placeholder="3.7"
              value={vCapacityKwh}
              onChangeText={setVCapacityKwh}
              keyboardType="decimal-pad"
            />

            <View style={{ marginTop: spacing.md }}>
              <Button
                title={isAddingVehicle ? 'Registering...' : 'Register Vehicle'}
                variant="primary"
                size="lg"
                loading={isAddingVehicle}
                icon={<Ionicons name="car-sport" size={18} color={colors.primaryForeground} />}
                onPress={handleAddVehicle}
              />
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* ── Modal 3: Plans Catalog & Subscription ──────────────────────────── */}
      <Modal
        visible={showPlansModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setShowPlansModal(false)}
      >
        <View style={[styles.modalCanvas, { backgroundColor: colors.background }]}>
          <View style={[styles.modalSheetHeader, { borderBottomColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Subscription Plans</Text>
              <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
                Select an EV commuter package or stay on Pay-Per-Swap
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
            {/* Pay-Per-Swap Card */}
            <View style={[styles.planCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.planCardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.planCardName, { color: colors.text }]}>Standard Pay-Per-Swap</Text>
                  <Text style={[styles.planCardDesc, { color: colors.textSecondary }]}>
                    No monthly commitment. Pay standard ₹80 flat fee per swap.
                  </Text>
                </View>
                <Text style={[styles.planPrice, { color: colors.primary }]}>₹80 / swap</Text>
              </View>
            </View>

            {plans.map((p) => {
              const isCurrent = activeSub?.plan_id === p.id;
              const isSubscribingThis = subscribingPlanId === p.id;

              return (
                <View
                  key={p.id}
                  style={[
                    styles.planCard,
                    {
                      backgroundColor: colors.card,
                      borderColor: isCurrent ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View style={styles.planCardTop}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.planCardName, { color: colors.text }]}>{p.name}</Text>
                        {isCurrent && (
                          <View style={[styles.currentPlanBadge, { backgroundColor: colors.primarySubtle }]}>
                            <Text style={[styles.currentPlanText, { color: colors.primary }]}>ACTIVE</Text>
                          </View>
                        )}
                      </View>
                      <Text style={[styles.planCardDesc, { color: colors.textSecondary }]}>{p.description}</Text>
                    </View>
                    <Text style={[styles.planPrice, { color: colors.primary }]}>
                      ₹{p.price_inr.toFixed(0)}
                    </Text>
                  </View>

                  <View style={[styles.cardDividerSubtle, { backgroundColor: colors.borderSubtle }]} />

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
                          {p.swap_discount_pct}% Discount on extra swaps
                        </Text>
                      </View>
                    )}
                  </View>

                  <Button
                    title={isCurrent ? 'Renew Current Plan' : 'Subscribe to Plan'}
                    variant={isCurrent ? 'outline' : 'primary'}
                    size="sm"
                    loading={isSubscribingThis}
                    style={{ marginTop: spacing.md }}
                    onPress={() => handleSubscribePlan(p)}
                  />
                </View>
              );
            })}
          </ScrollView>
        </View>
      </Modal>

      {/* ── Modal 4: Host Config ────────────────────────────────────────────── */}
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
  topHeader: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  screenSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xxxl + 20,
  },
  profileCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md + 2,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  profileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '900',
  },
  profileTextCol: {
    flex: 1,
    marginLeft: spacing.md,
  },
  profileName: {
    fontSize: 18,
    fontWeight: '800',
  },
  profileEmail: {
    fontSize: 12,
    marginTop: 2,
  },
  profilePhone: {
    fontSize: 11,
    marginTop: 2,
  },
  cardDividerSubtle: {
    height: 1,
    marginVertical: spacing.md,
  },
  profileBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  editCapsuleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.round,
    borderWidth: 1,
  },
  editCapsuleText: {
    fontSize: 12,
    fontWeight: '800',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  sectionLinkText: {
    fontSize: 12,
    fontWeight: '800',
  },
  themeCapsuleBar: {
    flexDirection: 'row',
    borderRadius: borderRadius.round,
    padding: 3,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  themePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: borderRadius.round,
    borderWidth: 1,
  },
  themePillText: {
    fontSize: 11,
  },
  vehicleCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md + 2,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  vehicleTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  vehicleTitleArea: {
    flex: 1,
    marginRight: spacing.sm,
  },
  vehicleNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
  },
  vehicleName: {
    fontSize: 16,
    fontWeight: '800',
  },
  primaryPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  primaryPillText: {
    fontSize: 9,
    fontWeight: '800',
  },
  vehiclePlate: {
    fontSize: 12,
    marginTop: 2,
  },
  deleteCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  vehicleBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  vLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  vVal: {
    fontSize: 12,
    fontWeight: '800',
    marginTop: 2,
  },
  subCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md + 2,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  subCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  subPlanTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  subPlanCycle: {
    fontSize: 12,
    marginTop: 2,
  },
  subStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.sm + 2,
  },
  subStatText: {
    fontSize: 12,
  },
  cardGroup: {
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  settingIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  settingSub: {
    fontSize: 11,
    marginTop: 2,
  },
  logoutWrapper: {
    marginTop: spacing.lg,
  },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalBox: {
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    borderWidth: 1,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  modalBoxTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  modalBoxDesc: {
    fontSize: 12,
    lineHeight: 16,
    marginBottom: spacing.md,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: spacing.md,
  },
  modalCanvas: {
    flex: 1,
  },
  modalSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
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
  addVehicleScroll: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  plansScroll: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl,
  },
  planCard: {
    borderRadius: borderRadius.lg,
    padding: spacing.md + 2,
    borderWidth: 1.5,
    marginBottom: spacing.md,
  },
  planCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  planCardName: {
    fontSize: 16,
    fontWeight: '800',
  },
  planCardDesc: {
    fontSize: 12,
    marginTop: 4,
  },
  planPrice: {
    fontSize: 16,
    fontWeight: '900',
  },
  planFeatureRow: {
    gap: 4,
  },
  planFeature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  featureText: {
    fontSize: 12,
  },
  currentPlanBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: borderRadius.sm,
  },
  currentPlanText: {
    fontSize: 9,
    fontWeight: '800',
  },
});
