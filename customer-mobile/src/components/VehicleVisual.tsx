/**
 * BaaS Customer Mobile — Premium EV Automotive Visual Component
 * Inspired by high-end automotive design (Porsche Taycan / Ferrari style in Reference 1):
 * - Sleek aerodynamic side profile with aerodynamic contours and glass canopy.
 * - Realistic alloy wheels with brake calipers.
 * - Ambient ground reflection & contact shadow.
 * - Dynamic floating micro-capsule metric pills (Power kW, Range km).
 * 100% pure React Native vector styling — zero external image asset dependencies.
 */
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

interface VehicleVisualProps {
  powerKw?: number;
  nearbyKm?: number;
  modelName?: string;
  isCharging?: boolean;
}

export function VehicleVisual({
  powerKw = 120,
  nearbyKm = 1.2,
  modelName = 'Ather 450X',
  isCharging = false,
}: VehicleVisualProps) {
  const { colors, isDark } = useTheme();

  return (
    <View style={styles.container}>
      {/* ── Floating Micro-Capsule Tags (Inspired by Reference 1) ────── */}
      <View style={styles.floatingTagsRow}>
        <View
          style={[
            styles.microCapsule,
            {
              backgroundColor: isDark ? 'rgba(26, 26, 26, 0.85)' : 'rgba(255, 255, 255, 0.95)',
              borderColor: isDark ? '#333333' : '#E5E7EB',
            },
          ]}
        >
          <Ionicons name="flash" size={11} color={colors.primary} />
          <Text style={[styles.microCapsuleText, { color: colors.text }]}>
            Power {powerKw} kW
          </Text>
        </View>

        <View
          style={[
            styles.microCapsule,
            {
              backgroundColor: isDark ? 'rgba(26, 26, 26, 0.85)' : 'rgba(255, 255, 255, 0.95)',
              borderColor: isDark ? '#333333' : '#E5E7EB',
            },
          ]}
        >
          <Ionicons name="location" size={11} color={colors.primary} />
          <Text style={[styles.microCapsuleText, { color: colors.text }]}>
            Nearby {nearbyKm} km
          </Text>
        </View>
      </View>

      {/* ── Automotive Silhouette Stage ───────────────────────────────── */}
      <View style={styles.carStage}>
        {/* Soft Ambient Horizon Glow */}
        <View
          style={[
            styles.horizonGlow,
            {
              backgroundColor: isDark ? 'rgba(155, 234, 81, 0.05)' : 'rgba(22, 163, 74, 0.04)',
            },
          ]}
        />

        {/* Vehicle Body Representation */}
        <View style={styles.carSilhouette}>
          {/* Glass Roof & Cabin Greenhouse */}
          <View
            style={[
              styles.carCabin,
              {
                backgroundColor: isDark ? '#1E242B' : '#CBD5E1',
                borderColor: isDark ? '#334155' : '#94A3B8',
              },
            ]}
          >
            {/* Front & Rear Windshield Pillars */}
            <View
              style={[
                styles.cabinWindow,
                { backgroundColor: isDark ? '#0F172A' : '#64748B' },
              ]}
            />
          </View>

          {/* Main Aerodynamic Body Shell */}
          <View
            style={[
              styles.carBody,
              {
                backgroundColor: isDark ? '#2D3748' : '#E2E8F0',
                borderColor: isDark ? '#4A5568' : '#CBD5E1',
              },
            ]}
          >
            {/* Sleek Headlight Stripe */}
            <View
              style={[
                styles.headlight,
                { backgroundColor: isCharging ? colors.primary : '#60A5FA' },
              ]}
            />

            {/* Door Cut Line */}
            <View
              style={[
                styles.doorLine,
                { backgroundColor: isDark ? '#1A202C' : '#94A3B8' },
              ]}
            />

            {/* Rear Taillight Bar */}
            <View style={styles.taillight} />

            {/* Front Alloy Wheel Arch */}
            <View
              style={[
                styles.wheelArchFront,
                { backgroundColor: isDark ? '#000000' : '#FFFFFF' },
              ]}
            >
              <View style={[styles.wheelRim, { borderColor: isDark ? '#4B5563' : '#6B7280' }]}>
                <View style={[styles.wheelHub, { backgroundColor: colors.primary }]} />
              </View>
            </View>

            {/* Rear Alloy Wheel Arch */}
            <View
              style={[
                styles.wheelArchRear,
                { backgroundColor: isDark ? '#000000' : '#FFFFFF' },
              ]}
            >
              <View style={[styles.wheelRim, { borderColor: isDark ? '#4B5563' : '#6B7280' }]}>
                <View style={[styles.wheelHub, { backgroundColor: colors.primary }]} />
              </View>
            </View>
          </View>
        </View>

        {/* Ambient Ground Contact Shadow */}
        <View
          style={[
            styles.groundShadow,
            {
              backgroundColor: isDark ? 'rgba(0,0,0,0.85)' : 'rgba(0,0,0,0.12)',
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    marginVertical: 6,
  },
  floatingTagsRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginBottom: 4,
    zIndex: 10,
  },
  microCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 9999,
    borderWidth: 1,
    gap: 5,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  microCapsuleText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  carStage: {
    width: '100%',
    height: 125,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  horizonGlow: {
    position: 'absolute',
    width: '90%',
    height: 70,
    borderRadius: 35,
    top: 20,
  },
  carSilhouette: {
    width: 260,
    height: 80,
    position: 'relative',
    alignItems: 'center',
  },
  carCabin: {
    width: 140,
    height: 38,
    borderTopLeftRadius: 36,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingTop: 4,
  },
  cabinWindow: {
    width: '100%',
    height: '100%',
    borderTopLeftRadius: 30,
    borderTopRightRadius: 20,
    opacity: 0.9,
  },
  carBody: {
    width: 250,
    height: 44,
    borderRadius: 14,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 24,
    borderWidth: 1,
    position: 'relative',
    marginTop: -4,
  },
  headlight: {
    position: 'absolute',
    right: 4,
    top: 10,
    width: 16,
    height: 4,
    borderRadius: 2,
  },
  taillight: {
    position: 'absolute',
    left: 4,
    top: 8,
    width: 6,
    height: 14,
    backgroundColor: '#EF4444',
    borderTopLeftRadius: 3,
    borderBottomLeftRadius: 3,
  },
  doorLine: {
    position: 'absolute',
    left: 122,
    top: 4,
    width: 1.5,
    height: 34,
    opacity: 0.6,
  },
  wheelArchFront: {
    position: 'absolute',
    right: 36,
    bottom: -14,
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  wheelArchRear: {
    position: 'absolute',
    left: 36,
    bottom: -14,
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  wheelRim: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1E293B',
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  wheelHub: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  groundShadow: {
    position: 'absolute',
    bottom: 8,
    width: 240,
    height: 12,
    borderRadius: 6,
  },
});
