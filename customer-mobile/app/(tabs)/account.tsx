/**
 * BaaS Customer Mobile — Classic Premium Profile & Account Page
 * Centered profile hero, VoltSwap membership pass card, grouped menu lists,
 * vehicle garage management, subscription switching, and live settings.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';

import { useAuth } from '../../src/context/AuthContext';
import {
  customerApi,
  serviceRequestApi,
  subscriptionApi,
} from '../../src/services/api';
import { Input } from '../../src/components/Input';
import { SkeletonLoader } from '../../src/components/SkeletonLoader';
import {
  getApiBaseUrl,
  resetApiBaseUrl,
  setApiBaseUrl,
} from '../../src/constants/config';
import { Plan } from '../../src/types/api';

const PREF_ALERTS_KEY = 'baas_pref_alerts_enabled';

const COLORS = {
  bg: '#F6F8F7',
  surface: '#FFFFFF',
  surfaceMuted: '#F8FAFC',
  border: '#E2E8F0',
  divider: '#F1F5F9',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  primary: '#16A34A',
  primaryDark: '#15803D',
  primarySoft: '#DCFCE7',
  primaryWash: '#F0FDF4',
  darkCard: '#0F172A',
  danger: '#DC2626',
  dangerSoft: '#FEF2F2',
  dangerBorder: '#FECACA',
};

export default function AccountScreen() {
  const { user, refreshProfile, logout } = useAuth();
  const queryClient = useQueryClient();

  // Modals
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [showAddVehicleModal, setShowAddVehicleModal] = useState(false);
  const [showPlansModal, setShowPlansModal] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showDeliveriesModal, setShowDeliveriesModal] = useState(false);

  // Edit Profile form
  const [editFullName, setEditFullName] = useState(user?.full_name || '');
  const [editPhone, setEditPhone] = useState(user?.phone || '');
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);

  // Add Vehicle form
  const [vMake, setVMake] = useState('Ather');
  const [vModel, setVModel] = useState('450X');
  const [vYear, setVYear] = useState('2024');
  const [vPlate, setVPlate] = useState('');
  const [vBatteryType, setVBatteryType] = useState('LFP_48V_30AH');
  const [vCapacityKwh, setVCapacityKwh] = useState('2.9');
  const [isAddingVehicle, setIsAddingVehicle] = useState(false);
  const [deletingVehicleId, setDeletingVehicleId] = useState<number | null>(null);
  const [settingPrimaryId, setSettingPrimaryId] = useState<number | null>(null);

  // Subscriptions & Settings
  const [subscribingPlanId, setSubscribingPlanId] = useState<number | null>(null);
  const [currentApiUrl, setCurrentApiUrl] = useState('');
  const [editApiUrl, setEditApiUrl] = useState('');
  const [isTestingHost, setIsTestingHost] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    getApiBaseUrl().then((url) => {
      setCurrentApiUrl(url);
      setEditApiUrl(url);
    });
    SecureStore.getItemAsync(PREF_ALERTS_KEY)
      .then((v) => {
        if (v !== null) setAlertsEnabled(v === 'true');
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user) {
      setEditFullName(user.full_name || '');
      setEditPhone(user.phone || '');
    }
  }, [user]);

  const {
    data: vehicles = [],
    isLoading: vehiclesLoading,
    refetch: refetchVehicles,
  } = useQuery({
    queryKey: ['myVehicles'],
    queryFn: () => customerApi.listVehicles(),
    staleTime: 20000,
  });

  const {
    data: activeSub,
    isLoading: subLoading,
    refetch: refetchSub,
  } = useQuery({
    queryKey: ['mySubscription'],
    queryFn: () => subscriptionApi.getMySubscription(),
    staleTime: 20000,
  });

  const { data: plans = [] } = useQuery({
    queryKey: ['subscriptionPlans'],
    queryFn: () => subscriptionApi.listPlans(),
    staleTime: 60000,
  });

  const { data: deliveries = [], refetch: refetchDeliveries } = useQuery({
    queryKey: ['myServiceRequests'],
    queryFn: () => serviceRequestApi.listMy(),
    staleTime: 20000,
  });

  const handleRefreshAll = async () => {
    setIsRefreshing(true);
    await Promise.allSettled([
      refreshProfile(),
      refetchVehicles(),
      refetchSub(),
      refetchDeliveries(),
    ]);
    setIsRefreshing(false);
  };

  const handleOpenAddVehicle = () => {
    setVMake('');
    setVModel('');
    setVPlate('');
    setVYear('2024');
    setVBatteryType('LFP_48V_30AH');
    setVCapacityKwh('2.9');
    setShowAddVehicleModal(true);
  };

  const handleSelectPreset = (
    make: string,
    model: string,
    pack: string,
    kwh: string
  ) => {
    setVMake(make);
    setVModel(model);
    setVBatteryType(pack);
    setVCapacityKwh(kwh);
  };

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
      Alert.alert('Saved', 'Your profile details have been updated.');
    } catch (err: any) {
      Alert.alert(
        'Update Failed',
        err.response?.data?.detail || 'Failed to update profile.'
      );
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  const handleAddVehicle = async () => {
    if (!vPlate.trim() || !vMake.trim() || !vModel.trim()) {
      Alert.alert(
        'Required Fields',
        'Make, Model, and License Plate are required.'
      );
      return;
    }
    try {
      setIsAddingVehicle(true);
      await customerApi.addVehicle({
        make: vMake.trim(),
        model: vModel.trim(),
        year: parseInt(vYear, 10) || 2024,
        license_plate: vPlate.trim().toUpperCase(),
        battery_type: vBatteryType.trim() || 'LFP_48V_30AH',
        battery_capacity_kwh: parseFloat(vCapacityKwh) || 2.9,
      });
      await queryClient.invalidateQueries({ queryKey: ['myVehicles'] });
      await queryClient.refetchQueries({ queryKey: ['myVehicles'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowAddVehicleModal(false);
      Alert.alert('Vehicle Added', `${vMake} ${vModel} has been registered.`);
    } catch (err: any) {
      Alert.alert(
        'Failed',
        err.response?.data?.detail || 'Could not add vehicle.'
      );
    } finally {
      setIsAddingVehicle(false);
    }
  };

  const handleSetPrimaryVehicle = async (vehicleId: number, label: string) => {
    try {
      setSettingPrimaryId(vehicleId);
      await customerApi.setPrimaryVehicle(vehicleId);
      await queryClient.invalidateQueries({ queryKey: ['myVehicles'] });
      await queryClient.refetchQueries({ queryKey: ['myVehicles'] });
      Alert.alert(
        'Primary EV Updated',
        `${label} is now your default vehicle for bookings.`
      );
    } catch (err: any) {
      Alert.alert(
        'Error',
        err.response?.data?.detail || 'Could not update primary vehicle.'
      );
    } finally {
      setSettingPrimaryId(null);
    }
  };

  const handleDeleteVehicle = (vehicleId: number, modelName: string) => {
    Alert.alert('Remove Vehicle', `Remove ${modelName} from your account?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            setDeletingVehicleId(vehicleId);
            await customerApi.deleteVehicle(vehicleId);
            await queryClient.invalidateQueries({ queryKey: ['myVehicles'] });
            await queryClient.refetchQueries({ queryKey: ['myVehicles'] });
            await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
          } catch (err: any) {
            Alert.alert(
              'Error',
              err.response?.data?.detail || 'Failed to remove vehicle.'
            );
          } finally {
            setDeletingVehicleId(null);
          }
        },
      },
    ]);
  };

  const handleSubscribePlan = async (plan: Plan) => {
    try {
      setSubscribingPlanId(plan.id);
      await subscriptionApi.subscribe({ plan_id: plan.id });
      await queryClient.invalidateQueries({ queryKey: ['mySubscription'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowPlansModal(false);
      Alert.alert('Plan Active', `Subscribed to ${plan.name}.`);
    } catch (err: any) {
      Alert.alert(
        'Subscription Failed',
        err.response?.data?.detail || 'Could not activate plan.'
      );
    } finally {
      setSubscribingPlanId(null);
    }
  };

  const handleToggleAlerts = async (val: boolean) => {
    setAlertsEnabled(val);
    try {
      await SecureStore.setItemAsync(PREF_ALERTS_KEY, String(val));
    } catch {
      // Ignore storage error
    }
  };

  const handleTestAndSaveHost = async () => {
    const cleaned = editApiUrl.trim().replace(/\/$/, '');
    if (!cleaned.startsWith('http')) {
      Alert.alert('Invalid URL', 'Server URL must start with http:// or https://');
      return;
    }
    try {
      setIsTestingHost(true);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(`${cleaned}/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      await setApiBaseUrl(cleaned);
      setCurrentApiUrl(cleaned);
      setShowConfigModal(false);
      queryClient.invalidateQueries();
      Alert.alert('Connected', `Successfully connected to ${cleaned}`);
    } catch {
      Alert.alert(
        'Unreachable Server',
        `Could not reach ${cleaned}/health. Save anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Save Anyway',
            onPress: async () => {
              await setApiBaseUrl(cleaned);
              setCurrentApiUrl(cleaned);
              setShowConfigModal(false);
            },
          },
        ]
      );
    } finally {
      setIsTestingHost(false);
    }
  };

  const handleResetApiUrl = async () => {
    await resetApiBaseUrl();
    const url = await getApiBaseUrl();
    setCurrentApiUrl(url);
    setEditApiUrl(url);
    setShowConfigModal(false);
    queryClient.invalidateQueries();
    Alert.alert('Host Reset', `Using ${url}`);
  };

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Sign out of your VoltSwap account?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Out', style: 'destructive', onPress: () => logout() },
    ]);
  };

  const initials = (user?.full_name || 'EV')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const swapsBadgeText = activeSub
    ? activeSub.remaining_swaps === null
      ? 'Unlimited'
      : `${activeSub.remaining_swaps} Left`
    : 'Pay/Use';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefreshAll}
            tintColor={COLORS.primary}
            colors={[COLORS.primary]}
          />
        }
      >
        {/* ── 1. Classic Centered Profile Header ── */}
        <View style={styles.profileHero}>
          <View style={styles.avatarRing}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
            <TouchableOpacity
              style={styles.avatarEditBadge}
              onPress={() => setShowEditProfileModal(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="pencil" size={12} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <View style={styles.nameRow}>
            <Text style={styles.userName}>{user?.full_name || 'EV Driver'}</Text>
            {user?.is_verified && (
              <Ionicons
                name="checkmark-circle"
                size={18}
                color={COLORS.primary}
              />
            )}
          </View>

          <Text style={styles.userContact}>
            {user?.email || 'demo@baas.com'}
            {user?.phone ? `  •  ${user.phone}` : ''}
          </Text>

          <TouchableOpacity
            style={styles.editProfilePill}
            onPress={() => setShowEditProfileModal(true)}
            activeOpacity={0.8}
          >
            <Ionicons name="person-outline" size={14} color={COLORS.text} />
            <Text style={styles.editProfilePillText}>Edit Profile</Text>
          </TouchableOpacity>

          {/* Summary Stats Strip */}
          <View style={styles.statsStrip}>
            <View style={styles.statCell}>
              <Text style={styles.statVal}>{vehicles.length}</Text>
              <Text style={styles.statLbl}>Vehicles</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statVal}>{swapsBadgeText}</Text>
              <Text style={styles.statLbl}>Swap Quota</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statVal}>{deliveries.length}</Text>
              <Text style={styles.statLbl}>SOS Logs</Text>
            </View>
          </View>
        </View>

        {/* ── 2. Premium Membership Pass Card ── */}
        {subLoading ? (
          <SkeletonLoader
            height={92}
            borderRadiusValue={20}
            style={{ marginBottom: 22 }}
          />
        ) : (
          <TouchableOpacity
            style={styles.membershipCard}
            onPress={() => setShowPlansModal(true)}
            activeOpacity={0.9}
          >
            <View style={styles.membershipLeft}>
              <View style={styles.membershipEyebrowRow}>
                <View style={styles.membershipDot} />
                <Text style={styles.membershipEyebrow}>VOLTSWAP MEMBERSHIP</Text>
              </View>
              <Text style={styles.membershipTitle}>
                {activeSub ? activeSub.plan_name : 'Pay-Per-Use Standard'}
              </Text>
              <Text style={styles.membershipSub}>
                {activeSub
                  ? activeSub.remaining_swaps !== null
                    ? `${activeSub.remaining_swaps} battery swaps remaining this cycle`
                    : 'Unlimited swaps across all Sonitpur hubs'
                  : 'Upgrade to a monthly or annual EV lease plan'}
              </Text>
            </View>
            <View style={styles.membershipCta}>
              <Text style={styles.membershipCtaText}>
                {activeSub ? 'Switch' : 'Upgrade'}
              </Text>
            </View>
          </TouchableOpacity>
        )}

        {/* ── 3. My Vehicles (Garage Section) ── */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionLabel}>MY GARAGE</Text>
          <TouchableOpacity onPress={handleOpenAddVehicle} activeOpacity={0.7}>
            <Text style={styles.sectionAction}>+ Add EV</Text>
          </TouchableOpacity>
        </View>

        {vehiclesLoading ? (
          <SkeletonLoader
            height={76}
            borderRadiusValue={18}
            style={{ marginBottom: 20 }}
          />
        ) : (
          <View style={styles.menuGroup}>
            {vehicles.length === 0 ? (
              <TouchableOpacity
                style={styles.menuRow}
                onPress={handleOpenAddVehicle}
                activeOpacity={0.75}
              >
                <View style={[styles.menuIconWrap, { backgroundColor: COLORS.primaryWash }]}>
                  <Ionicons name="add" size={20} color={COLORS.primary} />
                </View>
                <View style={styles.menuBody}>
                  <Text style={styles.menuTitle}>Register Your First EV</Text>
                  <Text style={styles.menuSub}>
                    Required to book charging or battery swap slots
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
              </TouchableOpacity>
            ) : (
              vehicles.map((v, idx) => (
                <View key={v.id}>
                  {idx > 0 && <View style={styles.rowDivider} />}
                  <View style={styles.menuRow}>
                    <TouchableOpacity
                      style={styles.vehicleMainTap}
                      onPress={() =>
                        !v.is_primary &&
                        handleSetPrimaryVehicle(v.id, `${v.make} ${v.model}`)
                      }
                      activeOpacity={0.75}
                    >
                      <View
                        style={[
                          styles.menuIconWrap,
                          { backgroundColor: COLORS.primaryWash },
                        ]}
                      >
                        <Ionicons
                          name="car-sport-outline"
                          size={19}
                          color={COLORS.primary}
                        />
                      </View>
                      <View style={styles.menuBody}>
                        <View style={styles.vehicleTitleRow}>
                          <Text style={styles.menuTitle} numberOfLines={1}>
                            {v.make} {v.model}
                          </Text>
                          {v.is_primary && (
                            <View style={styles.primaryTag}>
                              <Text style={styles.primaryTagText}>Primary</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.menuSub} numberOfLines={1}>
                          {v.license_plate} • {v.battery_capacity_kwh} kWh •{' '}
                          {v.year}
                        </Text>
                      </View>
                    </TouchableOpacity>

                    {settingPrimaryId === v.id ? (
                      <ActivityIndicator size="small" color={COLORS.primary} />
                    ) : (
                      <TouchableOpacity
                        style={styles.trashBtn}
                        onPress={() =>
                          handleDeleteVehicle(v.id, `${v.make} ${v.model}`)
                        }
                        disabled={deletingVehicleId === v.id}
                      >
                        {deletingVehicleId === v.id ? (
                          <ActivityIndicator size="small" color={COLORS.danger} />
                        ) : (
                          <Ionicons
                            name="trash-outline"
                            size={16}
                            color={COLORS.danger}
                          />
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              ))
            )}
          </View>
        )}

        {/* ── 4. Account Menu List ── */}
        <Text style={styles.sectionLabel}>ACCOUNT &amp; SERVICES</Text>
        <View style={styles.menuGroup}>
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => setShowEditProfileModal(true)}
            activeOpacity={0.75}
          >
            <View style={[styles.menuIconWrap, { backgroundColor: '#EFF6FF' }]}>
              <Ionicons name="id-card-outline" size={18} color="#2563EB" />
            </View>
            <View style={styles.menuBody}>
              <Text style={styles.menuTitle}>Personal Information</Text>
              <Text style={styles.menuSub}>Name, phone number &amp; identity</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => setShowPlansModal(true)}
            activeOpacity={0.75}
          >
            <View
              style={[styles.menuIconWrap, { backgroundColor: COLORS.primaryWash }]}
            >
              <Ionicons name="card-outline" size={18} color={COLORS.primary} />
            </View>
            <View style={styles.menuBody}>
              <Text style={styles.menuTitle}>Lease &amp; Billing Plans</Text>
              <Text style={styles.menuSub}>
                {activeSub ? activeSub.plan_name : 'Explore unlimited swap plans'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => setShowDeliveriesModal(true)}
            activeOpacity={0.75}
          >
            <View style={[styles.menuIconWrap, { backgroundColor: '#FFFBEB' }]}>
              <Ionicons name="medkit-outline" size={18} color="#D97706" />
            </View>
            <View style={styles.menuBody}>
              <Text style={styles.menuTitle}>Emergency Rescue Logs</Text>
              <Text style={styles.menuSub}>
                {deliveries.length > 0
                  ? `${deliveries.length} request(s) • Latest: ${deliveries[0].status}`
                  : 'Breakdown & disaster battery deliveries'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>
        </View>

        {/* ── 5. Preferences & System Menu List ── */}
        <Text style={styles.sectionLabel}>PREFERENCES &amp; SYSTEM</Text>
        <View style={styles.menuGroup}>
          <View style={styles.menuRow}>
            <View style={[styles.menuIconWrap, { backgroundColor: '#F1F5F9' }]}>
              <Ionicons
                name="notifications-outline"
                size={18}
                color={COLORS.text}
              />
            </View>
            <View style={styles.menuBody}>
              <Text style={styles.menuTitle}>Battery &amp; Booking Alerts</Text>
              <Text style={styles.menuSub}>Live swap &amp; BMS notifications</Text>
            </View>
            <Switch
              value={alertsEnabled}
              onValueChange={handleToggleAlerts}
              trackColor={{ false: '#CBD5E1', true: '#86EFAC' }}
              thumbColor={alertsEnabled ? COLORS.primary : '#F8FAFC'}
            />
          </View>

          <View style={styles.rowDivider} />

          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => setShowConfigModal(true)}
            activeOpacity={0.75}
          >
            <View
              style={[styles.menuIconWrap, { backgroundColor: COLORS.primaryWash }]}
            >
              <Ionicons name="server-outline" size={18} color={COLORS.primary} />
            </View>
            <View style={styles.menuBody}>
              <Text style={styles.menuTitle}>Server Connection</Text>
              <Text style={styles.menuSub} numberOfLines={1}>
                {currentApiUrl.replace(/^https?:\/\//, '') || 'Auto-detecting...'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>
        </View>

        {/* ── 6. Sign Out & Footer ── */}
        <TouchableOpacity
          style={styles.signOutBtn}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <Ionicons name="log-out-outline" size={18} color={COLORS.danger} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>

        <Text style={styles.footerVersion}>
          VoltSwap EV Driver • Sonitpur Network • v1.0
        </Text>
      </ScrollView>

      {/* ── MODAL A: EDIT PROFILE ── */}
      <Modal visible={showEditProfileModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={{ width: '100%' }}
          >
            <View style={styles.modalSheet}>
              <View style={styles.modalHeaderRow}>
                <Text style={styles.modalTitle}>Edit Profile</Text>
                <TouchableOpacity onPress={() => setShowEditProfileModal(false)}>
                  <Ionicons name="close" size={22} color={COLORS.text} />
                </TouchableOpacity>
              </View>
              <Input
                label="Full Name"
                labelIcon="person-outline"
                value={editFullName}
                onChangeText={setEditFullName}
                placeholder="Full Name"
              />
              <Input
                label="Phone Number"
                labelIcon="call-outline"
                value={editPhone}
                onChangeText={setEditPhone}
                placeholder="+91 98765 43210"
                keyboardType="phone-pad"
              />
              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleSaveProfile}
                disabled={isUpdatingProfile}
              >
                {isUpdatingProfile ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSaveText}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* ── MODAL B: ADD VEHICLE ── */}
      <Modal visible={showAddVehicleModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={{ width: '100%' }}
          >
            <View style={[styles.modalSheet, { maxHeight: '88%' }]}>
              <View style={styles.modalHeaderRow}>
                <Text style={styles.modalTitle}>Add EV Vehicle</Text>
                <TouchableOpacity onPress={() => setShowAddVehicleModal(false)}>
                  <Ionicons name="close" size={22} color={COLORS.text} />
                </TouchableOpacity>
              </View>
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: 16 }}
              >
                <Text style={styles.presetLabel}>QUICK PRESETS</Text>
                <View style={styles.presetRow}>
                  {[
                    { make: 'Ather', model: '450X', pack: 'LFP_48V_30AH', kwh: '2.9' },
                    { make: 'Ola', model: 'S1 Pro', pack: 'LFP_48V_30AH', kwh: '4.0' },
                    { make: 'Hyundai', model: 'Creta EV', pack: 'LFP_48V_30AH', kwh: '3.7' },
                    { make: 'Tata', model: 'Nexon EV', pack: 'LFP_48V_30AH', kwh: '3.2' },
                  ].map((item) => (
                    <TouchableOpacity
                      key={`${item.make}-${item.model}`}
                      style={[
                        styles.presetChip,
                        vMake === item.make &&
                          vModel === item.model &&
                          styles.presetChipActive,
                      ]}
                      onPress={() =>
                        handleSelectPreset(
                          item.make,
                          item.model,
                          item.pack,
                          item.kwh
                        )
                      }
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          vMake === item.make &&
                            vModel === item.model &&
                            styles.presetChipTextActive,
                        ]}
                      >
                        {item.make} {item.model}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Input
                  label="Make"
                  labelIcon="car-outline"
                  value={vMake}
                  onChangeText={setVMake}
                  placeholder="e.g. Ather"
                />
                <Input
                  label="Model"
                  labelIcon="car-sport-outline"
                  value={vModel}
                  onChangeText={setVModel}
                  placeholder="e.g. 450X"
                />
                <Input
                  label="License Plate"
                  labelIcon="card-outline"
                  value={vPlate}
                  onChangeText={setVPlate}
                  placeholder="AS12AB1234"
                  autoCapitalize="characters"
                />
                <Input
                  label="Year"
                  labelIcon="calendar-outline"
                  value={vYear}
                  onChangeText={setVYear}
                  keyboardType="numeric"
                />
                <Input
                  label="Battery Pack"
                  labelIcon="battery-charging-outline"
                  value={vBatteryType}
                  onChangeText={setVBatteryType}
                />
                <Input
                  label="Capacity (kWh)"
                  labelIcon="flash-outline"
                  value={vCapacityKwh}
                  onChangeText={setVCapacityKwh}
                  keyboardType="decimal-pad"
                />

                <TouchableOpacity
                  style={styles.modalSaveBtn}
                  onPress={handleAddVehicle}
                  disabled={isAddingVehicle}
                >
                  {isAddingVehicle ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSaveText}>Register Vehicle</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* ── MODAL C: SUBSCRIPTION PLANS ── */}
      <Modal visible={showPlansModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { maxHeight: '80%' }]}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Lease &amp; Swap Plans</Text>
              <TouchableOpacity onPress={() => setShowPlansModal(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {plans.map((p) => (
                <View key={p.id} style={styles.planOptionCard}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      marginBottom: 4,
                    }}
                  >
                    <Text style={styles.planOptionTitle}>{p.name}</Text>
                    <Text style={styles.planOptionPrice}>
                      ₹{p.price_inr.toFixed(0)}
                    </Text>
                  </View>
                  <Text style={styles.planOptionDesc}>{p.description}</Text>
                  <TouchableOpacity
                    style={styles.modalSaveBtn}
                    onPress={() => handleSubscribePlan(p)}
                    disabled={subscribingPlanId !== null}
                  >
                    {subscribingPlanId === p.id ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.modalSaveText}>Select Plan</Text>
                    )}
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── MODAL D: DELIVERIES LOG ── */}
      <Modal visible={showDeliveriesModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { maxHeight: '75%' }]}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Emergency Deliveries</Text>
              <TouchableOpacity onPress={() => setShowDeliveriesModal(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {deliveries.length > 0 ? (
                deliveries.map((d) => (
                  <View key={d.id} style={styles.deliveryLogRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.deliveryLogTitle}>
                        {d.request_type === 'DISASTER_EMERGENCY'
                          ? 'Disaster Relief'
                          : 'Breakdown Support'}{' '}
                        • #{d.id}
                      </Text>
                      <Text style={styles.deliveryLogSub}>
                        {d.location_address}
                      </Text>
                    </View>
                    <View style={styles.primaryTag}>
                      <Text style={styles.primaryTagText}>{d.status}</Text>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={styles.emptyLogText}>
                  No emergency delivery requests yet. Request one anytime from the
                  Home tab.
                </Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── MODAL E: SERVER CONFIGURATION ── */}
      <Modal visible={showConfigModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={{ width: '100%' }}
          >
            <View style={styles.modalSheet}>
              <View style={styles.modalHeaderRow}>
                <Text style={styles.modalTitle}>Server Connection</Text>
                <TouchableOpacity onPress={() => setShowConfigModal(false)}>
                  <Ionicons name="close" size={22} color={COLORS.text} />
                </TouchableOpacity>
              </View>
              <Input
                label="Backend API URL"
                labelIcon="link-outline"
                value={editApiUrl}
                onChangeText={setEditApiUrl}
                placeholder="http://192.168.1.10:8000"
                autoCapitalize="none"
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  style={styles.resetHostBtn}
                  onPress={handleResetApiUrl}
                >
                  <Text style={styles.resetHostText}>Auto-Detect</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalSaveBtn, { flex: 1.5, marginTop: 0 }]}
                  onPress={handleTestAndSaveHost}
                  disabled={isTestingHost}
                >
                  {isTestingHost ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSaveText}>Test &amp; Save</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 112,
  },

  // Centered Profile Hero
  profileHero: {
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingTop: 24,
    paddingBottom: 18,
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  avatarRing: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
    borderColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    position: 'relative',
  },
  avatarCircle: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 26,
    fontWeight: '900',
    color: COLORS.primaryDark,
    letterSpacing: -0.5,
  },
  avatarEditBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: COLORS.text,
    borderWidth: 2,
    borderColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  userName: {
    fontSize: 21,
    fontWeight: '800',
    color: COLORS.text,
    letterSpacing: -0.4,
  },
  userContact: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 4,
    textAlign: 'center',
  },
  editProfilePill: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  editProfilePillText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.divider,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
  },
  statVal: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
  },
  statLbl: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 26,
    backgroundColor: COLORS.divider,
  },

  // Membership Card
  membershipCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: COLORS.darkCard,
    borderRadius: 20,
    padding: 18,
    marginBottom: 22,
  },
  membershipLeft: {
    flex: 1,
  },
  membershipEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 5,
  },
  membershipDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#34D399',
  },
  membershipEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6EE7B7',
    letterSpacing: 0.9,
  },
  membershipTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  membershipSub: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 3,
  },
  membershipCta: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#10B981',
  },
  membershipCtaText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },

  // Sections & Menu Lists
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  sectionLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.8,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionAction: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
    marginBottom: 8,
  },
  menuGroup: {
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 20,
    overflow: 'hidden',
  },
  rowDivider: {
    height: 1,
    backgroundColor: COLORS.divider,
    marginLeft: 66,
    marginRight: 14,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 12,
  },
  menuIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuBody: {
    flex: 1,
  },
  menuTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: COLORS.text,
  },
  menuSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  vehicleMainTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  vehicleTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  primaryTag: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  primaryTagText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  trashBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: COLORS.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Sign Out & Footer
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    height: 50,
    borderWidth: 1,
    borderColor: COLORS.dangerBorder,
    marginTop: 4,
  },
  signOutText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: COLORS.danger,
  },
  footerVersion: {
    textAlign: 'center',
    fontSize: 11.5,
    color: COLORS.textMuted,
    marginTop: 14,
  },

  // Modals
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    paddingBottom: 30,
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
    color: COLORS.text,
  },
  modalSaveBtn: {
    backgroundColor: COLORS.primary,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  modalSaveText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  presetLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  presetChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  presetChipActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  presetChipTextActive: {
    color: COLORS.primaryDark,
  },
  planOptionCard: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 12,
  },
  planOptionTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: COLORS.text,
  },
  planOptionPrice: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.primary,
  },
  planOptionDesc: {
    fontSize: 12.5,
    color: COLORS.textMuted,
    marginBottom: 8,
  },
  deliveryLogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.divider,
    gap: 10,
  },
  deliveryLogTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  deliveryLogSub: {
    fontSize: 12.5,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  emptyLogText: {
    fontSize: 13.5,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: 24,
  },
  resetHostBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetHostText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
});
