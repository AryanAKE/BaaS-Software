/**
 * BaaS Customer Mobile — Login Screen
 * Redesigned to match the Organic EV Green design aesthetic.
 */
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '../../src/context/AuthContext';
import { Input } from '../../src/components/Input';
import { getApiBaseUrl, setApiBaseUrl, resetApiBaseUrl } from '../../src/constants/config';

export default function LoginScreen() {
  const router = useRouter();
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [showConfigModal, setShowConfigModal] = useState(false);
  const [currentApiUrl, setCurrentApiUrl] = useState('');
  const [editApiUrl, setEditApiUrl] = useState('');

  useEffect(() => {
    getApiBaseUrl().then((url) => {
      setCurrentApiUrl(url);
      setEditApiUrl(url);
    });
  }, []);

  const validate = (): boolean => {
    let isValid = true;
    setEmailError(null);
    setPasswordError(null);
    setServerError(null);

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email.trim()) {
      setEmailError('Email address is required');
      isValid = false;
    } else if (!emailRegex.test(email.trim())) {
      setEmailError('Please enter a valid email address');
      isValid = false;
    }

    if (!password) {
      setPasswordError('Password is required');
      isValid = false;
    } else if (password.length < 8) {
      setPasswordError('Password must be at least 8 characters');
      isValid = false;
    }

    return isValid;
  };

  const handleLogin = async () => {
    if (!validate()) return;
    setIsSubmitting(true);
    setServerError(null);

    try {
      await login({
        email: email.trim().toLowerCase(),
        password,
      });
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        'Login failed. Please verify your credentials.';
      setServerError(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFillDemo = () => {
    setEmail('demo@baas.com');
    setPassword('Demo@1234');
    setEmailError(null);
    setPasswordError(null);
    setServerError(null);
  };

  const handleSaveApiUrl = async () => {
    if (editApiUrl.trim()) {
      await setApiBaseUrl(editApiUrl);
      const updated = await getApiBaseUrl();
      setCurrentApiUrl(updated);
      setShowConfigModal(false);
    }
  };

  const handleResetApiUrl = async () => {
    const def = await resetApiBaseUrl();
    setCurrentApiUrl(def);
    setEditApiUrl(def);
    setShowConfigModal(false);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Decorative Organic Background Accents */}
      <View style={styles.bgBlobTopLeft} pointerEvents="none" />
      <View style={styles.bgBlobTopRight} pointerEvents="none" />
      <View style={styles.bgBlobBottom} pointerEvents="none" />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={false}
        >
          {/* Top Server Pill */}
          <View style={styles.topBar}>
            <TouchableOpacity
              style={styles.apiConfigPill}
              onPress={() => setShowConfigModal(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="server-outline" size={14} color="#16A34A" />
              <Text style={styles.apiConfigText} numberOfLines={1}>
                {currentApiUrl.replace('http://', '').replace('https://', '') || '10.55.1.107:8000'}
              </Text>
              <Ionicons name="open-outline" size={13} color="#94A3B8" />
            </TouchableOpacity>
          </View>

          {/* Organic Leaf Badge & Floating Leaves */}
          <View style={styles.header}>
            <View style={styles.leafBadgeWrapper}>
              {/* Floating Leaf Left */}
              <Ionicons
                name="leaf"
                size={22}
                color="#A7F3D0"
                style={styles.floatingLeafLeft}
              />

              {/* Main Badge */}
              <View style={styles.logoBadge}>
                <Ionicons name="leaf" size={36} color="#16A34A" />
              </View>

              {/* Floating Leaf Right */}
              <Ionicons
                name="leaf"
                size={18}
                color="#86EFAC"
                style={styles.floatingLeafRight}
              />
            </View>

            <Text style={styles.title}>Welcome Back</Text>
            <Text style={styles.subtitle}>
              Sign in to manage your clean EV battery swaps{'\n'}and subscriptions
            </Text>
          </View>

          {/* Server Error Banner */}
          {serverError ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={18} color="#DC2626" />
              <Text style={styles.errorBannerText}>{serverError}</Text>
            </View>
          ) : null}

          {/* Form Card */}
          <View style={styles.card}>
            <Input
              label="Email Address"
              labelIcon="mail-outline"
              placeholder="alex@example.com"
              leftIcon="mail-outline"
              value={email}
              onChangeText={(txt) => {
                setEmail(txt);
                if (emailError) setEmailError(null);
              }}
              error={emailError}
              keyboardType="email-address"
              autoComplete="email"
            />

            <Input
              label="Password"
              labelIcon="lock-closed-outline"
              placeholder="Your password"
              leftIcon="lock-closed-outline"
              isPassword
              value={password}
              onChangeText={(txt) => {
                setPassword(txt);
                if (passwordError) setPasswordError(null);
              }}
              error={passwordError}
              autoComplete="password"
            />

            {/* Quick Demo Pre-fill Button */}
            <TouchableOpacity
              style={styles.demoFillBtn}
              onPress={handleFillDemo}
              activeOpacity={0.7}
            >
              <Ionicons name="flash" size={16} color="#16A34A" />
              <Text style={styles.demoFillText}>
                Use Demo Account (demo@baas.com)
              </Text>
            </TouchableOpacity>

            {/* Sign In Button */}
            <TouchableOpacity
              style={[styles.submitBtn, isSubmitting && styles.submitBtnDisabled]}
              onPress={handleLogin}
              disabled={isSubmitting}
              activeOpacity={0.85}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <View style={styles.submitBtnContent}>
                  <Text style={styles.submitBtnText}>Sign In</Text>
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 6 }} />
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* Footer Register Link */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>New to BaaS Platform? </Text>
            <TouchableOpacity
              onPress={() => router.push('/(auth)/register')}
              activeOpacity={0.7}
            >
              <Text style={styles.footerLink}>Create Account</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Host Configuration Modal */}
      <Modal
        visible={showConfigModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowConfigModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Ionicons name="server" size={20} color="#16A34A" />
              <Text style={styles.modalTitle}>API Server Address</Text>
            </View>
            <Text style={styles.modalDesc}>
              Enter your backend server address (e.g., http://10.55.1.107:8000 when running on Wi-Fi).
            </Text>

            <Input
              label="Server URL"
              labelIcon="link-outline"
              placeholder="http://10.55.1.107:8000"
              value={editApiUrl}
              onChangeText={setEditApiUrl}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalBtnReset}
                onPress={handleResetApiUrl}
                activeOpacity={0.7}
              >
                <Text style={styles.modalBtnResetText}>Reset</Text>
              </TouchableOpacity>
              <View style={{ flex: 1 }} />
              <TouchableOpacity
                style={styles.modalBtnCancel}
                onPress={() => setShowConfigModal(false)}
                activeOpacity={0.7}
              >
                <Text style={styles.modalBtnCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalBtnSave}
                onPress={handleSaveApiUrl}
                activeOpacity={0.7}
              >
                <Text style={styles.modalBtnSaveText}>Save</Text>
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
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 28,
    flexGrow: 1,
    justifyContent: 'center',
  },

  /* Background Ambient Blobs */
  bgBlobTopLeft: {
    position: 'absolute',
    top: -40,
    left: -40,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(34, 197, 94, 0.08)',
  },
  bgBlobTopRight: {
    position: 'absolute',
    top: 60,
    right: -60,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(52, 211, 153, 0.07)',
  },
  bgBlobBottom: {
    position: 'absolute',
    bottom: -80,
    left: -60,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(34, 197, 94, 0.06)',
  },

  /* Top Server Badge */
  topBar: {
    alignItems: 'flex-end',
    marginBottom: 16,
  },
  apiConfigPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    gap: 7,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  apiConfigText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },

  /* Hero & Leaf Badge */
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  leafBadgeWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    width: 100,
    height: 90,
  },
  logoBadge: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#E6F7EB',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(34, 197, 94, 0.2)',
    shadowColor: '#16A34A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 3,
  },
  floatingLeafLeft: {
    position: 'absolute',
    top: 6,
    left: 2,
    transform: [{ rotate: '-35deg' }],
    opacity: 0.85,
  },
  floatingLeafRight: {
    position: 'absolute',
    top: 14,
    right: 6,
    transform: [{ rotate: '30deg' }],
    opacity: 0.8,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
    fontWeight: '400',
  },

  /* Error Banner */
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    gap: 8,
  },
  errorBannerText: {
    fontSize: 13,
    color: '#DC2626',
    flex: 1,
    fontWeight: '500',
  },

  /* Card */
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    paddingHorizontal: 22,
    paddingVertical: 26,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 4,
  },

  /* Demo Fill Pill Button */
  demoFillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EBF8EE',
    borderRadius: 26,
    height: 48,
    marginTop: 4,
    marginBottom: 14,
    gap: 6,
  },
  demoFillText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#15803D',
  },

  /* Submit Pill Button */
  submitBtn: {
    backgroundColor: '#22C55E',
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#16A34A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 3,
  },
  submitBtnDisabled: {
    opacity: 0.7,
  },
  submitBtnContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },

  /* Footer */
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
    marginBottom: 8,
  },
  footerText: {
    fontSize: 14,
    color: '#475569',
    fontWeight: '500',
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '700',
    color: '#16A34A',
  },

  /* Modal */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalDesc: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 16,
  },
  modalActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  modalBtnReset: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  modalBtnResetText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  modalBtnCancel: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    marginRight: 8,
  },
  modalBtnCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  modalBtnSave: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: '#16A34A',
  },
  modalBtnSaveText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
