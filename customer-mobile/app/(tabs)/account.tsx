/**
 * BaaS Customer Mobile — Account & Profile Management Tab
 * Visual style inspired by high-end modern EV automotive reference:
 * - Luxury customer profile header with verified badge and quick edit trigger.
 * - Floating segmented capsule switcher for Theme (Pure Light, AMOLED Dark, System).
 * - Connected vehicle fleet section with technical battery pack specifications.
 * - Active subscription plan management and catalog modal.
 * - iOS-style clean grouped settings rows (API Server, Security, Notifications).
 * - Distinct, elegant Sign Out action.
 * AMOLED Pure Black (#000000) & Clean White (#FFFFFF).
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
import { Input } from '../../src/components/Input';
import { StatusBadge } from '../../src/components/StatusBadge';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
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
    queryKey: ['mySubscription'],
    queryFn: () => subscriptionApi.getMySubscription(),
    staleTime: 20000,
  });

  // 3. Fetch Available Subscription Plans
  const {
    data: plans = [],
    isLoading: plansLoading,
  } = useQuery({
    queryKey: ['subscriptionPlans'],
    queryFn: () => subscriptionApi.listPlans(),
    staleTime: 60000,
  });

  // Profile Update Handler
  const handleSaveProfile = async () => {
    if (!editFullName.trim()) {
      Alert.alert('Validation Error', 'Full Name is required.');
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
      Alert.alert('Profile Updated', 'Your profile details have been saved.');
    } catch (err: any) {
      Alert.alert('Update Failed', err.response?.data?.detail || 'Failed to update profile.');
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  // Add Vehicle Handler
  const handleAddVehicle = async () => {
    if (!vPlate.trim() || !vMake.trim() || !vModel.trim()) {
      Alert.alert('Validation Error', 'Make, Model, and License Plate are required.');
      return;
    }

    try {
      setIsAddingVehicle(true);
      await customerApi.addVehicle({
        make: vMake.trim(),
        model: vModel.trim(),
        year: parseInt(vYear, 10) || 2024,
        license_plate: vPlate.trim().toUpperCase(),
        battery_type: vBatteryType.trim(),
        battery_capacity_kwh: parseFloat(vCapacityKwh) || 3.7,
      });

      await queryClient.invalidateQueries({ queryKey: ['myVehicles'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowAddVehicleModal(false);
      Alert.alert('Vehicle Added', `${vMake} ${vModel} has been registered to your account.`);
    } catch (err: any) {
      Alert.alert('Registration Failed', err.response?.data?.detail || 'Could not add vehicle.');
    } finally {
      setIsAddingVehicle(false);
    }
  };

  // Delete Vehicle Handler
  const handleDeleteVehicle = (vehicleId: number, modelName: string) => {
    Alert.alert(
      'Remove Vehicle',
      `Are you sure you want to remove ${modelName} from your account?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              setDeletingVehicleId(vehicleId);
              await customerApi.deleteVehicle(vehicleId);
              await queryClient.invalidateQueries({ queryKey: ['myVehicles'] });
              await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
            } catch (err: any) {
              Alert.alert('Error', err.response?.data?.detail || 'Failed to remove vehicle.');
            } finally {
              setDeletingVehicleId(null);
            }
          },
        },
      ]
    );
  };

  // Subscribe to Plan Handler
  const handleSubscribePlan = async (plan: Plan) => {
    try {
      setSubscribingPlanId(plan.id);
      await subscriptionApi.subscribe({
        plan_id: plan.id,
      });

      await queryClient.invalidateQueries({ queryKey: ['mySubscription'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowPlansModal(false);
      Alert.alert('Subscription Activated!', `You are now subscribed to the ${plan.name} plan.`);
    } catch (err: any) {
      Alert.alert('Subscription Failed', err.response?.data?.detail || 'Could not activate plan.');
    } finally {
      setSubscribingPlanId(null);
    }
  };

  // Save API Base URL
  const handleSaveApiUrl = async () => {
    if (!editApiUrl.trim()) return;
    try {
      await setApiBaseUrl(editApiUrl.trim());
      setCurrentApiUrl(editApiUrl.trim());
      setShowConfigModal(false);
      Alert.alert('API Host Updated', `Connected to: ${editApiUrl.trim()}`);
    } catch (err) {
      Alert.alert('Error', 'Failed to save API host.');
    }
  };

  // Reset API Base URL
  const handleResetApiUrl = async () => {
    await resetApiBaseUrl();
    const url = await getApiBaseUrl();
    setCurrentApiUrl(url);
    setEditApiUrl(url);
    setShowConfigModal(false);
    Alert.alert('API Host Reset', `Reset to default: ${url}`);
  };

  // Logout Handler
  const handleLogout = () => {
    Alert.alert(
      'Sign Out',
      'Are you sure you want to sign out of your BaaS account?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await logout();
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* ── 1. Luxury Profile Header ─────────────────────────────────── */}
        <View
          style={[
            styles.profileCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.profileRow}>
            <View style={[styles.avatarBubble, { backgroundColor: colors.primarySubtle }]}>
              <Text style={[styles.avatarLetter, { color: colors.primary }]}>
                {user?.full_name ? user.full_name.charAt(0).toUpperCase() : 'U'}
              </Text>
            </View>

            <View style={styles.profileInfoCol}>
              <View style={styles.nameVerifiedRow}>
                <Text style={[styles.userNameText, { color: colors.text }]}>
                  {user?.full_name || 'EV Driver'}
                </Text>
                <View style={[styles.verifiedBadge, { backgroundColor: colors.primarySubtle }]}>
                  <Ionicons name="checkmark-circle" size={12} color={colors.primary} />
                  <Text style={[styles.verifiedText, { color: colors.primary }]}>Verified</Text>
                </View>
              </View>
              <Text style={[styles.userEmailText, { color: colors.textSecondary }]}>
                {user?.email || 'customer@baas.com'}
              </Text>
              {user?.phone && (
                <Text style={[styles.userPhoneText, { color: colors.textSecondary }]}>
                  {user.phone}
                </Text>
              )}
            </View>

            <TouchableOpacity
              style={[styles.editProfileBtn, { backgroundColor: colors.surface }]}
              onPress={() => setShowEditProfileModal(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="pencil" size={15} color={colors.text} />
            </TouchableOpacity>
          </View>
        </View>

        {/* ── 2. Appearance & Theme Selection ──────────────────────────── */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>APPEARANCE</Text>
        </View>

        <View
          style={[
            styles.themeSwitcherCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          {([
            { mode: 'light', label: 'Pure Light', icon: 'sunny-outline' },
            { mode: 'dark', label: 'AMOLED Dark', icon: 'moon' },
            { mode: 'system', label: 'System', icon: 'phone-portrait-outline' },
          ] as const).map(({ mode, label, icon }) => {
            const isSelected = themeMode === mode;
            return (
              <TouchableOpacity
                key={mode}
                style={[
                  styles.themePill,
                  isSelected && [styles.themePillActive, { backgroundColor: colors.primary }],
                ]}
                onPress={() => setThemeMode(mode as ThemeMode)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={icon as any}
                  size={14}
                  color={isSelected ? colors.primaryForeground : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.themePillText,
                    {
                      color: isSelected ? colors.primaryForeground : colors.textSecondary,
                      fontWeight: isSelected ? '800' : '600',
                    },
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ── 3. Registered EV Vehicles ─────────────────────────────────── */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            REGISTERED VEHICLES ({vehicles.length})
          </Text>
          <TouchableOpacity onPress={() => setShowAddVehicleModal(true)} activeOpacity={0.7}>
            <Text style={[styles.actionLinkText, { color: colors.primary }]}>+ Add Vehicle</Text>
          </TouchableOpacity>
        </View>

        {vehiclesLoading ? (
          <SkeletonLoader height={80} borderRadiusValue={18} style={{ marginBottom: 12 }} />
        ) : vehicles.length > 0 ? (
          vehicles.map((v) => (
            <View
              key={v.id}
              style={[
                styles.vehicleCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={styles.vehicleCardLeft}>
                <View style={[styles.carIconBubble, { backgroundColor: colors.surface }]}>
                  <Ionicons name="car-sport" size={18} color={colors.primary} />
                </View>
                <View>
                  <Text style={[styles.vehicleModelText, { color: colors.text }]}>
                    {v.make} {v.model} ({v.year})
                  </Text>
                  <Text style={[styles.vehicleSpecText, { color: colors.textSecondary }]}>
                    {v.battery_type || '51.2V LFP'} • {v.battery_capacity_kwh} kWh
                  </Text>
                </View>
              </View>

              <View style={styles.vehicleCardRight}>
                <View style={[styles.plateBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Text style={[styles.plateText, { color: colors.text }]}>
                    {v.license_plate}
                  </Text>
                </View>

                <TouchableOpacity
                  style={[styles.deleteVehicleBtn, { backgroundColor: colors.surface }]}
                  onPress={() => handleDeleteVehicle(v.id, `${v.make} ${v.model}`)}
                  activeOpacity={0.7}
                >
                  <Ionicons name="trash-outline" size={15} color={colors.danger} />
                </TouchableOpacity>
              </View>
            </View>
          ))
        ) : (
          <View
            style={[
              styles.emptyVehicleCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <Ionicons name="car-outline" size={24} color={colors.textMuted} />
            <Text style={[styles.emptyVehicleTitle, { color: colors.text }]}>
              No Vehicles Registered
            </Text>
            <Text style={[styles.emptyVehicleSub, { color: colors.textSecondary }]}>
              Register your EV to unlock instant battery slot reservations and telemetry.
            </Text>
            <TouchableOpacity
              style={[styles.addVehiclePillBtn, { backgroundColor: colors.primary }]}
              onPress={() => setShowAddVehicleModal(true)}
              activeOpacity={0.8}
            >
              <Text style={[styles.addVehicleBtnText, { color: colors.primaryForeground }]}>
                Register Vehicle
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── 4. Subscription Management ───────────────────────────────── */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            SUBSCRIPTION PLAN
          </Text>
          <TouchableOpacity onPress={() => setShowPlansModal(true)} activeOpacity={0.7}>
            <Text style={[styles.actionLinkText, { color: colors.primary }]}>Browse Plans →</Text>
          </TouchableOpacity>
        </View>

        {subLoading ? (
          <SkeletonLoader height={80} borderRadiusValue={18} style={{ marginBottom: 12 }} />
        ) : activeSub ? (
          <View
            style={[
              styles.subscriptionCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.subCardTop}>
              <View>
                <Text style={[styles.subPlanTitle, { color: colors.text }]}>
                  {activeSub.plan_name}
                </Text>
                <Text style={[styles.subPlanDetail, { color: colors.textSecondary }]}>
                  {activeSub.billing_cycle} Auto-Renew • ₹{activeSub.price_inr.toFixed(0)}
                </Text>
              </View>

              <View style={[styles.swapsLeftBadge, { backgroundColor: colors.primarySubtle }]}>
                <Ionicons name="repeat" size={12} color={colors.primary} />
                <Text style={[styles.swapsLeftText, { color: colors.primary }]}>
                  {activeSub.remaining_swaps !== null
                    ? `${activeSub.remaining_swaps} Swaps Left`
                    : 'Unlimited'}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.noSubActionCard,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.noSubInfo}>
              <Text style={[styles.noSubTitle, { color: colors.text }]}>
                No Active Subscription
              </Text>
              <Text style={[styles.noSubDetail, { color: colors.textSecondary }]}>
                Subscribe to a BaaS plan for unlimited or discounted battery swaps.
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.choosePlanBtn, { backgroundColor: colors.primary }]}
              onPress={() => setShowPlansModal(true)}
              activeOpacity={0.8}
            >
              <Text style={[styles.choosePlanText, { color: colors.primaryForeground }]}>
                Choose Plan
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── 5. System Settings & Server Host Configuration ───────────── */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>SYSTEM & APP</Text>
        </View>

        <View
          style={[
            styles.settingsGroupCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <TouchableOpacity
            style={[styles.settingsRow, { borderBottomColor: colors.borderSubtle }]}
            onPress={() => setShowConfigModal(true)}
            activeOpacity={0.7}
          >
            <View style={styles.settingsRowLeft}>
              <Ionicons name="server-outline" size={18} color={colors.primary} />
              <View>
                <Text style={[styles.settingsRowLabel, { color: colors.text }]}>
                  Backend Server Host
                </Text>
                <Text style={[styles.settingsRowValue, { color: colors.textSecondary }]}>
                  {currentApiUrl || 'Default LAN'}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={[styles.settingsRow, { borderBottomColor: colors.borderSubtle }]}>
            <View style={styles.settingsRowLeft}>
              <Ionicons name="notifications-outline" size={18} color={colors.primary} />
              <Text style={[styles.settingsRowLabel, { color: colors.text }]}>
                Push Notifications
              </Text>
            </View>
            <Text style={[styles.settingsRowValue, { color: colors.primary }]}>Active</Text>
          </View>

          <View style={styles.settingsRow}>
            <View style={styles.settingsRowLeft}>
              <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
              <Text style={[styles.settingsRowLabel, { color: colors.text }]}>
                Biometric FaceID / TouchID
              </Text>
            </View>
            <Text style={[styles.settingsRowValue, { color: colors.primary }]}>Enabled</Text>
          </View>
        </View>

        {/* ── 6. Clean Sign Out Action ─────────────────────────────────── */}
        <TouchableOpacity
          style={[
            styles.signOutBtn,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <Ionicons name="log-out-outline" size={18} color={colors.danger} />
          <Text style={[styles.signOutText, { color: colors.danger }]}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* ── MODAL A: EDIT PROFILE ────────────────────────────────────── */}
      <Modal visible={showEditProfileModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Edit Profile</Text>
              <TouchableOpacity onPress={() => setShowEditProfileModal(false)}>
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>

            <Input
              label="FULL NAME"
              value={editFullName}
              onChangeText={setEditFullName}
              placeholder="e.g. Gerald Walker"
            />
            <Input
              label="PHONE NUMBER"
              value={editPhone}
              onChangeText={setEditPhone}
              placeholder="+91 98765 43210"
              keyboardType="phone-pad"
            />

            <TouchableOpacity
              style={[styles.modalSaveBtn, { backgroundColor: colors.primary }]}
              onPress={handleSaveProfile}
              disabled={isUpdatingProfile}
            >
              {isUpdatingProfile ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Text style={[styles.modalSaveText, { color: colors.primaryForeground }]}>
                  Save Changes
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── MODAL B: ADD VEHICLE ──────────────────────────────────────── */}
      <Modal visible={showAddVehicleModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Register EV Vehicle</Text>
              <TouchableOpacity onPress={() => setShowAddVehicleModal(false)}>
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>

            <Input label="MAKE" value={vMake} onChangeText={setVMake} placeholder="Ather" />
            <Input label="MODEL" value={vModel} onChangeText={setVModel} placeholder="450X" />
            <Input
              label="LICENSE PLATE"
              value={vPlate}
              onChangeText={setVPlate}
              placeholder="KA01EV1234"
              autoCapitalize="characters"
            />
            <Input
              label="BATTERY PACK SPEC"
              value={vBatteryType}
              onChangeText={setVBatteryType}
              placeholder="51.2V-30Ah"
            />

            <TouchableOpacity
              style={[styles.modalSaveBtn, { backgroundColor: colors.primary }]}
              onPress={handleAddVehicle}
              disabled={isAddingVehicle}
            >
              {isAddingVehicle ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Text style={[styles.modalSaveText, { color: colors.primaryForeground }]}>
                  Add Vehicle
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── MODAL C: BROWSE SUBSCRIPTION PLANS ────────────────────────── */}
      <Modal visible={showPlansModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: colors.card, borderColor: colors.border, maxHeight: '80%' },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Subscription Plans
              </Text>
              <TouchableOpacity onPress={() => setShowPlansModal(false)}>
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {plans.map((p) => (
                <View
                  key={p.id}
                  style={[
                    styles.planOptionCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.planCardTop}>
                    <View>
                      <Text style={[styles.planCardName, { color: colors.text }]}>{p.name}</Text>
                      <Text style={[styles.planCardSwaps, { color: colors.primary }]}>
                        {p.swaps_included !== null ? `${p.swaps_included} Swaps / Cycle` : 'Unlimited Swaps'}
                      </Text>
                    </View>
                    <Text style={[styles.planCardPrice, { color: colors.text }]}>
                      ₹{p.price_inr.toFixed(0)}
                    </Text>
                  </View>

                  <Text style={[styles.planCardDesc, { color: colors.textSecondary }]}>
                    {p.description || 'Full battery swap access across all BaaS automated hubs.'}
                  </Text>

                  <TouchableOpacity
                    style={[
                      styles.subscribeBtn,
                      {
                        backgroundColor: colors.primary,
                        opacity: subscribingPlanId === p.id ? 0.7 : 1,
                      },
                    ]}
                    onPress={() => handleSubscribePlan(p)}
                    disabled={subscribingPlanId !== null}
                  >
                    {subscribingPlanId === p.id ? (
                      <ActivityIndicator size="small" color={colors.primaryForeground} />
                    ) : (
                      <Text style={[styles.subscribeBtnText, { color: colors.primaryForeground }]}>
                        Subscribe Now
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── MODAL D: SERVER CONFIGURATION ─────────────────────────────── */}
      <Modal visible={showConfigModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeaderRow}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>Backend Server Host</Text>
              <TouchableOpacity onPress={() => setShowConfigModal(false)}>
                <Ionicons name="close" size={20} color={colors.text} />
              </TouchableOpacity>
            </View>

            <Input
              label="API BASE URL"
              value={editApiUrl}
              onChangeText={setEditApiUrl}
              placeholder="http://10.89.0.70:8000"
              autoCapitalize="none"
            />

            <View style={styles.configModalActions}>
              <TouchableOpacity
                style={[styles.resetHostBtn, { backgroundColor: colors.surface }]}
                onPress={handleResetApiUrl}
              >
                <Text style={[styles.resetHostText, { color: colors.textSecondary }]}>Reset Default</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.saveHostBtn, { backgroundColor: colors.primary }]}
                onPress={handleSaveApiUrl}
              >
                <Text style={[styles.saveHostText, { color: colors.primaryForeground }]}>Save Host</Text>
              </TouchableOpacity>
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
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },
  profileCard: {
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    marginBottom: 16,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarBubble: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarLetter: {
    fontSize: 20,
    fontWeight: '800',
  },
  profileInfoCol: {
    flex: 1,
  },
  nameVerifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  userNameText: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 9999,
  },
  verifiedText: {
    fontSize: 10,
    fontWeight: '700',
  },
  userEmailText: {
    fontSize: 12,
  },
  userPhoneText: {
    fontSize: 11,
    marginTop: 1,
  },
  editProfileBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  actionLinkText: {
    fontSize: 12,
    fontWeight: '700',
  },
  themeSwitcherCard: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 9999,
    borderWidth: 1,
    marginBottom: 16,
  },
  themePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 9999,
  },
  themePillActive: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  themePillText: {
    fontSize: 11,
  },
  vehicleCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 10,
  },
  vehicleCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  carIconBubble: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  vehicleModelText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  vehicleSpecText: {
    fontSize: 11,
    marginTop: 2,
  },
  vehicleCardRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  plateBadge: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  plateText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  deleteVehicleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyVehicleCard: {
    padding: 24,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    gap: 6,
    marginBottom: 16,
  },
  emptyVehicleTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  emptyVehicleSub: {
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 8,
  },
  addVehiclePillBtn: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 9999,
  },
  addVehicleBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  subscriptionCard: {
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 16,
  },
  subCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  subPlanTitle: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  subPlanDetail: {
    fontSize: 12,
    marginTop: 2,
  },
  swapsLeftBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 9999,
  },
  swapsLeftText: {
    fontSize: 11,
    fontWeight: '800',
  },
  noSubActionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 16,
  },
  noSubInfo: {
    flex: 1,
    marginRight: 10,
  },
  noSubTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  noSubDetail: {
    fontSize: 11,
    marginTop: 2,
  },
  choosePlanBtn: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 9999,
  },
  choosePlanText: {
    fontSize: 12,
    fontWeight: '800',
  },
  settingsGroupCard: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 16,
  },
  settingsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderBottomWidth: 1,
  },
  settingsRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  settingsRowLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  settingsRowValue: {
    fontSize: 11,
    marginTop: 1,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 9999,
    borderWidth: 1,
    marginTop: 6,
    marginBottom: 20,
  },
  signOutText: {
    fontSize: 14,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    padding: 20,
    paddingBottom: 36,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  modalSaveBtn: {
    height: 48,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  modalSaveText: {
    fontSize: 14,
    fontWeight: '800',
  },
  planOptionCard: {
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 10,
  },
  planCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  planCardName: {
    fontSize: 15,
    fontWeight: '800',
  },
  planCardSwaps: {
    fontSize: 12,
    fontWeight: '700',
  },
  planCardPrice: {
    fontSize: 16,
    fontWeight: '900',
  },
  planCardDesc: {
    fontSize: 11,
    marginBottom: 10,
  },
  subscribeBtn: {
    paddingVertical: 10,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subscribeBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  configModalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  resetHostBtn: {
    flex: 1,
    height: 44,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetHostText: {
    fontSize: 13,
    fontWeight: '700',
  },
  saveHostBtn: {
    flex: 1,
    height: 44,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveHostText: {
    fontSize: 13,
    fontWeight: '800',
  },
});
