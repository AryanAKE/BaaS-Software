/**
 * BaaS Customer Mobile — Login Screen
 * Redesigned with Modern Organic EV aesthetic (Light & Dark AMOLED).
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
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '../../src/context/ThemeContext';
import { useAuth } from '../../src/context/AuthContext';
import { Input } from '../../src/components/Input';
import { Button } from '../../src/components/Button';
import { spacing, borderRadius } from '../../src/constants/theme';
import { getApiBaseUrl, setApiBaseUrl, resetApiBaseUrl } from '../../src/constants/config';

export default function LoginScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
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
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.container}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Host Pill */}
          <View style={styles.topBar}>
            <TouchableOpacity
              style={[styles.apiConfigPill, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => setShowConfigModal(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="server-outline" size={13} color={colors.primary} />
              <Text style={[styles.apiConfigText, { color: colors.textSecondary }]} numberOfLines={1}>
                {currentApiUrl.replace('http://', '')}
              </Text>
              <Ionicons name="create-outline" size={12} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Organic Leaf Badge & Header */}
          <View style={styles.header}>
            <View style={[styles.logoBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Ionicons name="leaf" size={28} color={colors.primary} />
            </View>
            <Text style={[styles.title, { color: colors.text }]}>Welcome Back</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Sign in to manage your clean EV battery swaps and subscriptions
            </Text>
          </View>

          {/* Error Banner */}
          {serverError ? (
            <View style={[styles.errorBanner, { backgroundColor: colors.dangerSubtle, borderColor: colors.danger }]}>
              <Ionicons name="alert-circle" size={18} color={colors.danger} />
              <Text style={[styles.errorBannerText, { color: colors.danger }]}>{serverError}</Text>
            </View>
          ) : null}

          {/* Form Card */}
          <View style={[styles.form, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Input
              label="EMAIL ADDRESS"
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
              label="PASSWORD"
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

            {/* Quick Demo Pre-fill */}
            <TouchableOpacity
              style={[styles.demoFillBtn, { backgroundColor: colors.primarySubtle, borderColor: colors.borderSubtle }]}
              onPress={handleFillDemo}
              activeOpacity={0.7}
            >
              <Ionicons name="flash" size={14} color={colors.primary} />
              <Text style={[styles.demoFillText, { color: colors.primary }]}>
                Use Demo Account (demo@baas.com)
              </Text>
            </TouchableOpacity>

            <Button
              title="Sign In"
              onPress={handleLogin}
              loading={isSubmitting}
              size="lg"
              style={styles.submitBtn}
            />
          </View>

          {/* Register Prompt */}
          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: colors.textSecondary }]}>
              New to BaaS Platform?
            </Text>
            <TouchableOpacity
              onPress={() => router.push('/(auth)/register')}
              activeOpacity={0.7}
            >
              <Text style={[styles.footerLink, { color: colors.primary }]}> Create Account</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Host Config Modal */}
      <Modal
        visible={showConfigModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowConfigModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.modalHeader}>
              <Ionicons name="settings-outline" size={20} color={colors.primary} />
              <Text style={[styles.modalTitle, { color: colors.text }]}>API Host Configuration</Text>
            </View>
            <Text style={[styles.modalDesc, { color: colors.textSecondary }]}>
              Point the mobile client to your laptop's Wi-Fi IP address when testing with Expo Go on a physical iPhone.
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
                title="Reset Default"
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
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.xl,
    flexGrow: 1,
    justifyContent: 'center',
  },
  topBar: {
    alignItems: 'flex-end',
    marginBottom: spacing.md,
  },
  apiConfigPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: borderRadius.round,
    borderWidth: 1,
    gap: 6,
    maxWidth: 220,
  },
  apiConfigText: {
    fontSize: 11,
    fontWeight: '500',
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: spacing.xs,
    lineHeight: 18,
    paddingHorizontal: spacing.lg,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  errorBannerText: {
    fontSize: 13,
    flex: 1,
    fontWeight: '500',
  },
  form: {
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
    borderWidth: 1,
  },
  demoFillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.sm,
    marginBottom: spacing.lg,
    gap: 6,
  },
  demoFillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  submitBtn: {
    marginTop: spacing.xs,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  footerText: {
    fontSize: 14,
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    borderWidth: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  modalDesc: {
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
