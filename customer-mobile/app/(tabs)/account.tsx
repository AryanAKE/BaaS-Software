/**
 * BaaS Customer Mobile — Account & Profile Management Tab
 * Redesigned to match the high-end Organic EV aesthetic from the reference design.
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
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useTheme, ThemeMode } from '../../src/context/ThemeContext';
import { useAuth } from '../../src/context/AuthContext';
import { customerApi, subscriptionApi } from '../../src/services/api';
import { Input } from '../../src/components/Input';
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
  const [vPlate, setVPlate] = useState('');
  const [vBatteryType, setVBatteryType] = useState('LFP_48V_30AH');
  const [vCapacityKwh, setVCapacityKwh] = useState('2.9');
  const [isAddingVehicle, setIsAddingVehicle] = useState(false);
  const [deletingVehicleId, setDeletingVehicleId] = useState<number | null>(null);

  const handleOpenAddVehicle = () => {
    setVMake('');
    setVModel('');
    setVPlate('');
    setVYear('2024');
    setVBatteryType('LFP_48V_30AH');
    setVCapacityKwh('2.9');
    setShowAddVehicleModal(true);
  };

  const handleSelectPreset = (make: string, model: string, pack: string, kwh: string) => {
    setVMake(make);
    setVModel(model);
    setVBatteryType(pack);
    setVCapacityKwh(kwh);
  };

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
  } = useQuery({
    queryKey: ['myVehicles'],
    queryFn: () => customerApi.listVehicles(),
    staleTime: 20000,
  });

  // 2. Fetch Active Subscription
  const {
    data: activeSub,
    isLoading: subLoading,
  } = useQuery({
    queryKey: ['mySubscription'],
    queryFn: () => subscriptionApi.getMySubscription(),
    staleTime: 20000,
  });

  // 3. Fetch Available Subscription Plans
  const {
    data: plans = [],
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
        battery_type: vBatteryType.trim() || 'LFP_48V_30AH',
        battery_capacity_kwh: parseFloat(vCapacityKwh) || 2.9,
      });

      await queryClient.invalidateQueries({ queryKey: ['myVehicles'] });
      await queryClient.refetchQueries({ queryKey: ['myVehicles'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setShowAddVehicleModal(false);
      Alert.alert('Vehicle Added', `${vMake} ${vModel} (${vPlate.trim().toUpperCase()}) has been registered to your account.`);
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
              await queryClient.refetchQueries({ queryKey: ['myVehicles'] });
              await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
              Alert.alert('Vehicle Removed', `${modelName} has been removed from your account.`);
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
    } catch {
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
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {/* Decorative Organic Ambient Glow */}
      <View style={styles.bgBlobTopRight} pointerEvents="none" />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ── 1. Luxury Profile Header ─────────────────────────────────── */}
        <View style={styles.profileCard}>
          <View style={styles.profileRow}>
            {/* Avatar with Verified Corner Badge */}
            <View style={styles.avatarContainer}>
              <View style={styles.avatarBubble}>
                <Text style={styles.avatarLetter}>
                  {user?.full_name ? user.full_name.charAt(0).toUpperCase() : 'A'}
                </Text>
              </View>
              {/* Corner Checkmark Badge */}
              <View style={styles.avatarCheckBadge}>
                <Ionicons name="checkmark" size={11} color="#FFFFFF" />
              </View>
            </View>

            {/* Profile Info Column */}
            <View style={styles.profileInfoCol}>
              <View style={styles.nameVerifiedRow}>
                <Text style={styles.userNameText} numberOfLines={1}>
                  {user?.full_name || 'Arjun Sharma'}
                </Text>
                <View style={styles.verifiedBadge}>
                  <Ionicons name="checkmark-circle" size={13} color="#16A34A" />
                  <Text style={styles.verifiedText}>Verified</Text>
                </View>
              </View>

              <Text style={styles.userEmailText} numberOfLines={1}>
                {user?.email || 'demo@baas.com'}
              </Text>
              <Text style={styles.userPhoneText} numberOfLines={1}>
                {user?.phone || '+919876543210'}
              </Text>
            </View>

            {/* Edit Profile Pencil Button */}
            <TouchableOpacity
              style={styles.editProfileBtn}
              onPress={() => setShowEditProfileModal(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="pencil" size={16} color="#0F172A" />
            </TouchableOpacity>
          </View>
        </View>

        {/* ── 2. Appearance Section ────────────────────────────────────── */}
        <Text style={styles.sectionTitle}>Appearance</Text>

        <View style={styles.themeSwitcherCard}>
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
                  isSelected && styles.themePillActive,
                ]}
                onPress={() => setThemeMode(mode as ThemeMode)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={icon as any}
                  size={15}
                  color={isSelected ? '#0F172A' : '#64748B'}
                />
                <Text
                  style={[
                    styles.themePillText,
                    isSelected ? styles.themePillTextActive : null,
                  ]}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* ── 3. Registered Vehicles Section ───────────────────────────── */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitleNoMargin}>
            Registered Vehicles ({vehicles.length})
          </Text>
          <TouchableOpacity
            style={styles.actionLinkRow}
            onPress={handleOpenAddVehicle}
            activeOpacity={0.7}
          >
            <Text style={styles.actionLinkText}>+ Add Vehicle</Text>
            <Ionicons name="chevron-forward" size={13} color="#16A34A" />
          </TouchableOpacity>
        </View>

        {vehiclesLoading ? (
          <SkeletonLoader height={86} borderRadiusValue={22} style={{ marginBottom: 12 }} />
        ) : vehicles.length > 0 ? (
          vehicles.map((v) => (
            <View key={v.id} style={styles.vehicleCard}>
              {/* Vehicle Graphic Thumbnail */}
              <View style={styles.vehicleGraphicBox}>
                <Ionicons name="car-sport" size={26} color="#334155" />
                <View style={styles.evGreenPlateStrip}>
                  <Text style={styles.evGreenPlateText}>EV</Text>
                </View>
              </View>

              {/* Vehicle Specs Column */}
              <View style={styles.vehicleInfoCol}>
                <Text style={styles.vehicleModelText} numberOfLines={1}>
                  {v.make} {v.model} ({v.year})
                </Text>
                <Text style={styles.vehicleSpecText}>
                  {v.battery_type || 'LFP_48V_30AH'} • {v.battery_capacity_kwh} kWh
                </Text>
                <View style={styles.plateBadge}>
                  <Text style={styles.plateText}>{v.license_plate}</Text>
                </View>
              </View>

              {/* Delete Trash Button */}
              <TouchableOpacity
                style={styles.deleteVehicleBtn}
                onPress={() => handleDeleteVehicle(v.id, `${v.make} ${v.model}`)}
                disabled={deletingVehicleId === v.id}
                activeOpacity={0.7}
              >
                {deletingVehicleId === v.id ? (
                  <ActivityIndicator size="small" color="#EF4444" />
                ) : (
                  <Ionicons name="trash-outline" size={17} color="#EF4444" />
                )}
              </TouchableOpacity>
            </View>
          ))
        ) : (
          <View style={styles.emptyVehicleCard}>
            <Ionicons name="car-outline" size={26} color="#94A3B8" />
            <Text style={styles.emptyVehicleTitle}>No Vehicles Registered</Text>
            <Text style={styles.emptyVehicleSub}>
              Register your EV to unlock instant battery slot reservations and telemetry.
            </Text>
            <TouchableOpacity
              style={styles.addVehiclePillBtn}
              onPress={handleOpenAddVehicle}
              activeOpacity={0.8}
            >
              <Text style={styles.addVehicleBtnText}>+ Register Vehicle</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── 4. Subscription Plan Section ─────────────────────────────── */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitleNoMargin}>Subscription Plan</Text>
          <TouchableOpacity
            style={styles.actionLinkRow}
            onPress={() => setShowPlansModal(true)}
            activeOpacity={0.7}
          >
            <Text style={styles.actionLinkText}>Browse Plans</Text>
            <Ionicons name="chevron-forward" size={13} color="#16A34A" />
          </TouchableOpacity>
        </View>

        {subLoading ? (
          <SkeletonLoader height={86} borderRadiusValue={22} style={{ marginBottom: 12 }} />
        ) : activeSub ? (
          <View style={styles.subscriptionCard}>
            <View style={styles.crownBubble}>
              <MaterialCommunityIcons name="crown" size={24} color="#16A34A" />
            </View>

            <View style={styles.subCardMiddle}>
              <Text style={styles.subPlanTitle}>{activeSub.plan_name}</Text>
              <Text style={styles.subPlanDetail}>
                {activeSub.remaining_swaps !== null
                  ? `${activeSub.remaining_swaps} swaps remaining in billing cycle.`
                  : 'Unlimited battery swaps across all hubs.'}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.choosePlanBtn}
              onPress={() => setShowPlansModal(true)}
              activeOpacity={0.85}
            >
              <Text style={styles.choosePlanBtnText}>Manage</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.subscriptionCard}>
            <View style={styles.crownBubble}>
              <MaterialCommunityIcons name="crown" size={24} color="#16A34A" />
            </View>

            <View style={styles.subCardMiddle}>
              <Text style={styles.subPlanTitle}>No Active Subscription</Text>
              <Text style={styles.subPlanDetail}>
                Subscribe to a BaaS plan for unlimited or discounted battery swaps.
              </Text>
            </View>

            <TouchableOpacity
              style={styles.choosePlanBtn}
              onPress={() => setShowPlansModal(true)}
              activeOpacity={0.85}
            >
              <Text style={styles.choosePlanBtnText}>Choose Plan</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── 5. System & App Section ──────────────────────────────────── */}
        <Text style={styles.sectionTitle}>System & App</Text>

        <View style={styles.settingsGroupCard}>
          {/* Backend Server Host */}
          <TouchableOpacity
            style={styles.settingsRow}
            onPress={() => setShowConfigModal(true)}
            activeOpacity={0.7}
          >
            <View style={styles.settingsRowLeft}>
              <Ionicons name="server-outline" size={20} color="#16A34A" />
              <View>
                <Text style={styles.settingsRowLabel}>Backend Server Host</Text>
                <Text style={styles.settingsRowValue}>
                  {currentApiUrl.replace('https://', '').replace('http://', '') || '10.55.1.107:8000'}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.settingsDivider} />

          {/* Push Notifications */}
          <View style={styles.settingsRow}>
            <View style={styles.settingsRowLeft}>
              <Ionicons name="notifications-outline" size={20} color="#16A34A" />
              <Text style={styles.settingsRowLabel}>Push Notifications</Text>
            </View>
            <View style={styles.settingsRowRight}>
              <View style={styles.statusPill}>
                <Text style={styles.statusPillText}>Active</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
            </View>
          </View>

          <View style={styles.settingsDivider} />

          {/* Biometric FaceID / TouchID */}
          <View style={styles.settingsRow}>
            <View style={styles.settingsRowLeft}>
              <Ionicons name="shield-checkmark-outline" size={20} color="#16A34A" />
              <Text style={styles.settingsRowLabel}>Biometric FaceID / TouchID</Text>
            </View>
            <View style={styles.settingsRowRight}>
              <View style={styles.statusPill}>
                <Text style={styles.statusPillText}>Enabled</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
            </View>
          </View>
        </View>

        {/* ── 6. Sign Out Button ───────────────────────────────────────── */}
        <TouchableOpacity
          style={styles.signOutBtn}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <Ionicons name="log-out-outline" size={19} color="#DC2626" />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* ── MODAL A: EDIT PROFILE ────────────────────────────────────── */}
      <Modal visible={showEditProfileModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <TouchableOpacity onPress={() => setShowEditProfileModal(false)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <Input
              label="Full Name"
              labelIcon="person-outline"
              value={editFullName}
              onChangeText={setEditFullName}
              placeholder="e.g. Arjun Sharma"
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
              activeOpacity={0.85}
            >
              {isUpdatingProfile ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.modalSaveText}>Save Changes</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ── MODAL B: ADD VEHICLE ──────────────────────────────────────── */}
      <Modal visible={showAddVehicleModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { maxHeight: '88%' }]}>
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTitle}>Register EV Vehicle</Text>
                <Text style={styles.modalSubTitle}>Add an electric vehicle to your BaaS account</Text>
              </View>
              <TouchableOpacity onPress={() => setShowAddVehicleModal(false)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
              {/* Quick EV Presets */}
              <Text style={styles.presetSectionLabel}>POPULAR EV MODELS (TAP TO PREFILL)</Text>
              <View style={styles.presetChipsRow}>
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
                      vMake === item.make && vModel === item.model && styles.presetChipActive,
                    ]}
                    onPress={() => handleSelectPreset(item.make, item.model, item.pack, item.kwh)}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        vMake === item.make && vModel === item.model && styles.presetChipTextActive,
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
                placeholder="e.g. Ather, Hyundai, Ola"
              />
              <Input
                label="Model"
                labelIcon="car-sport-outline"
                value={vModel}
                onChangeText={setVModel}
                placeholder="e.g. 450X, Creta EV"
              />
              <Input
                label="License Plate Number"
                labelIcon="card-outline"
                value={vPlate}
                onChangeText={setVPlate}
                placeholder="e.g. KA01AB1234"
                autoCapitalize="characters"
              />
              <Input
                label="Model Year"
                labelIcon="calendar-outline"
                value={vYear}
                onChangeText={setVYear}
                placeholder="2024"
                keyboardType="numeric"
              />
              <Input
                label="Battery Pack Spec"
                labelIcon="battery-charging-outline"
                value={vBatteryType}
                onChangeText={setVBatteryType}
                placeholder="LFP_48V_30AH"
              />
              <Input
                label="Battery Capacity (kWh)"
                labelIcon="flash-outline"
                value={vCapacityKwh}
                onChangeText={setVCapacityKwh}
                placeholder="2.9"
                keyboardType="decimal-pad"
              />

              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleAddVehicle}
                disabled={isAddingVehicle}
                activeOpacity={0.85}
              >
                {isAddingVehicle ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSaveText}>Add Vehicle</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ── MODAL C: BROWSE SUBSCRIPTION PLANS ────────────────────────── */}
      <Modal visible={showPlansModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { maxHeight: '80%' }]}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Subscription Plans</Text>
              <TouchableOpacity onPress={() => setShowPlansModal(false)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {plans.map((p) => (
                <View key={p.id} style={styles.planOptionCard}>
                  <View style={styles.planCardTop}>
                    <View>
                      <Text style={styles.planCardName}>{p.name}</Text>
                      <Text style={styles.planCardSwaps}>
                        {p.swaps_included !== 0 ? `${p.swaps_included} Swaps / Cycle` : 'Unlimited Swaps'}
                      </Text>
                    </View>
                    <Text style={styles.planCardPrice}>₹{p.price_inr.toFixed(0)}</Text>
                  </View>

                  <Text style={styles.planCardDesc}>
                    {p.description || 'Full battery swap access across all BaaS automated hubs.'}
                  </Text>

                  <TouchableOpacity
                    style={[
                      styles.subscribeBtn,
                      { opacity: subscribingPlanId === p.id ? 0.7 : 1 },
                    ]}
                    onPress={() => handleSubscribePlan(p)}
                    disabled={subscribingPlanId !== null}
                    activeOpacity={0.85}
                  >
                    {subscribingPlanId === p.id ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.subscribeBtnText}>Subscribe Now</Text>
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
          <View style={styles.modalSheet}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Backend Server Host</Text>
              <TouchableOpacity onPress={() => setShowConfigModal(false)}>
                <Ionicons name="close" size={22} color="#0F172A" />
              </TouchableOpacity>
            </View>

            <Input
              label="API Base URL"
              labelIcon="link-outline"
              value={editApiUrl}
              onChangeText={setEditApiUrl}
              placeholder="http://10.55.1.107:8000"
              autoCapitalize="none"
            />

            <View style={styles.configModalActions}>
              <TouchableOpacity
                style={styles.resetHostBtn}
                onPress={handleResetApiUrl}
                activeOpacity={0.7}
              >
                <Text style={styles.resetHostText}>Reset Default</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.saveHostBtn}
                onPress={handleSaveApiUrl}
                activeOpacity={0.85}
              >
                <Text style={styles.saveHostText}>Save Host</Text>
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
    backgroundColor: '#F5FAF6',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 40,
  },

  /* Ambient Glow */
  bgBlobTopRight: {
    position: 'absolute',
    top: -30,
    right: -40,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(34, 197, 94, 0.08)',
  },

  /* ── 1. Profile Card ────────────────────────── */
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    marginBottom: 16,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.04,
    shadowRadius: 12,
    elevation: 3,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarContainer: {
    position: 'relative',
    marginRight: 14,
  },
  avatarBubble: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#D9F99D',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarLetter: {
    fontSize: 28,
    fontWeight: '800',
    color: '#15803D',
  },
  avatarCheckBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#16A34A',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  profileInfoCol: {
    flex: 1,
  },
  nameVerifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  userNameText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBF8EE',
    paddingVertical: 2.5,
    paddingHorizontal: 7,
    borderRadius: 12,
    gap: 3,
  },
  verifiedText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#16A34A',
  },
  userEmailText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  userPhoneText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
    marginTop: 1,
  },
  editProfileBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },

  /* ── 2. Appearance Section ──────────────────── */
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 16,
    marginBottom: 10,
    letterSpacing: -0.2,
  },
  sectionTitleNoMargin: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 10,
  },
  actionLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  actionLinkText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#16A34A',
  },

  themeSwitcherCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 30,
    padding: 5,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  themePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 22,
  },
  themePillActive: {
    backgroundColor: '#A3E635',
  },
  themePillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  themePillTextActive: {
    color: '#0F172A',
    fontWeight: '700',
  },

  /* ── 3. Registered Vehicles ─────────────────── */
  vehicleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 14,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    marginBottom: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  vehicleGraphicBox: {
    width: 82,
    height: 56,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    marginRight: 12,
  },
  evGreenPlateStrip: {
    position: 'absolute',
    bottom: 4,
    backgroundColor: '#16A34A',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 3,
  },
  evGreenPlateText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '800',
  },
  vehicleInfoCol: {
    flex: 1,
  },
  vehicleModelText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  vehicleSpecText: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    marginBottom: 6,
  },
  plateBadge: {
    backgroundColor: '#F1F5F9',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  plateText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#334155',
    letterSpacing: 0.5,
  },
  deleteVehicleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  emptyVehicleCard: {
    backgroundColor: '#FFFFFF',
    padding: 22,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    alignItems: 'center',
    gap: 6,
    marginBottom: 14,
  },
  emptyVehicleTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  emptyVehicleSub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 8,
  },
  addVehiclePillBtn: {
    backgroundColor: '#16A34A',
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: 20,
  },
  addVehicleBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  /* ── 4. Subscription Plan ───────────────────── */
  subscriptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.22)',
    borderRadius: 22,
    padding: 16,
    marginBottom: 14,
  },
  crownBubble: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  subCardMiddle: {
    flex: 1,
    marginRight: 10,
  },
  subPlanTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  subPlanDetail: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 16,
  },
  choosePlanBtn: {
    backgroundColor: '#A3E635',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  choosePlanBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },

  /* ── 5. System & App ────────────────────────── */
  settingsGroupCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  settingsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  settingsRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  settingsRowLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  settingsRowValue: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  settingsRowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusPill: {
    backgroundColor: '#EBF8EE',
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    borderRadius: 12,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#16A34A',
  },
  settingsDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginHorizontal: 16,
  },

  /* ── 6. Sign Out Button ─────────────────────── */
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    height: 52,
    borderRadius: 26,
    marginTop: 18,
    marginBottom: 24,
  },
  signOutText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#DC2626',
  },

  /* ── MODALS ─────────────────────────────────── */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: 36,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 16,
    elevation: 8,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalSubTitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  presetSectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  presetChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 14,
  },
  presetChip: {
    backgroundColor: '#F1F5F9',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetChipActive: {
    backgroundColor: '#EBF8EE',
    borderColor: '#DCFCE7',
  },
  presetChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  presetChipTextActive: {
    color: '#16A34A',
  },
  modalSaveBtn: {
    backgroundColor: '#16A34A',
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  modalSaveText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  /* Plan Option Cards */
  planOptionCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 12,
  },
  planCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  planCardName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  planCardSwaps: {
    fontSize: 12,
    fontWeight: '700',
    color: '#16A34A',
    marginTop: 2,
  },
  planCardPrice: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0F172A',
  },
  planCardDesc: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 12,
    lineHeight: 18,
  },
  subscribeBtn: {
    backgroundColor: '#16A34A',
    paddingVertical: 10,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subscribeBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  /* Config Host Modal */
  configModalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  resetHostBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetHostText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#475569',
  },
  saveHostBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveHostText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
