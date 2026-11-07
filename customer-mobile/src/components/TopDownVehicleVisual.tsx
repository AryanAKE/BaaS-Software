/**
 * BaaS Customer Mobile — Top-Down EV Charging Visual Component
 * Inspired by Reference 1 (Charging screen):
 * - Top-down aerodynamic vehicle outline with glass canopy.
 * - Dynamic concentric energy waves radiating outward.
 * - Charging connector cable plugged into port.
 * Pure React Native vector rendering.
 */
import React from 'react';
import { View, StyleSheet, Animated } from 'react-native';
import { useTheme } from '../context/ThemeContext';

interface TopDownVehicleVisualProps {
  isCharging?: boolean;
}

export function TopDownVehicleVisual({ isCharging = true }: TopDownVehicleVisualProps) {
  const { colors, isDark } = useTheme();

  return (
    <View style={styles.container}>
      {/* ── Concentric Charging Pulse Waves (Inspired by Reference 1) ──── */}
      {isCharging && (
        <>
          <View
            style={[
              styles.waveRingOuter,
              {
                borderColor: isDark ? 'rgba(155, 234, 81, 0.12)' : 'rgba(22, 163, 74, 0.10)',
                backgroundColor: isDark ? 'rgba(155, 234, 81, 0.02)' : 'rgba(22, 163, 74, 0.02)',
              },
            ]}
          />
          <View
            style={[
              styles.waveRingMiddle,
              {
                borderColor: isDark ? 'rgba(155, 234, 81, 0.22)' : 'rgba(22, 163, 74, 0.18)',
                backgroundColor: isDark ? 'rgba(155, 234, 81, 0.04)' : 'rgba(22, 163, 74, 0.04)',
              },
            ]}
          />
          <View
            style={[
              styles.waveRingInner,
              {
                borderColor: isDark ? 'rgba(155, 234, 81, 0.40)' : 'rgba(22, 163, 74, 0.35)',
              },
            ]}
          />
        </>
      )}

      {/* ── Top-Down Vehicle Body Silhouette ─────────────────────────── */}
      <View
        style={[
          styles.carBody,
          {
            backgroundColor: isDark ? '#1E242B' : '#E2E8F0',
            borderColor: isDark ? '#334155' : '#CBD5E1',
          },
        ]}
      >
        {/* Front Hood Scoop */}
        <View
          style={[
            styles.hoodLine,
            { backgroundColor: isDark ? '#0F172A' : '#94A3B8' },
          ]}
        />

        {/* Panoramic Glass Canopy */}
        <View
          style={[
            styles.glassCanopy,
            {
              backgroundColor: isDark ? '#0B0F17' : '#64748B',
              borderColor: isDark ? '#1E293B' : '#94A3B8',
            },
          ]}
        >
          {/* Internal Battery Pack Glow */}
          <View
            style={[
              styles.internalPackGlow,
              { backgroundColor: colors.primarySubtle },
            ]}
          />
        </View>

        {/* Rear Trunk Section */}
        <View
          style={[
            styles.rearTrunk,
            { backgroundColor: isDark ? '#141A21' : '#CBD5E1' },
          ]}
        />

        {/* Side Mirrors */}
        <View
          style={[
            styles.sideMirrorLeft,
            { backgroundColor: isDark ? '#334155' : '#94A3B8' },
          ]}
        />
        <View
          style={[
            styles.sideMirrorRight,
            { backgroundColor: isDark ? '#334155' : '#94A3B8' },
          ]}
        />
      </View>

      {/* ── Charging Connector Cable ─────────────────────────────────── */}
      {isCharging && (
        <View style={styles.chargingPortCable}>
          <View style={[styles.cableLine, { borderColor: colors.primary }]} />
          <View style={[styles.cablePlug, { backgroundColor: colors.primary }]} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 220,
    height: 220,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    alignSelf: 'center',
    marginVertical: 12,
  },
  waveRingOuter: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 105,
    borderWidth: 1.5,
  },
  waveRingMiddle: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    borderWidth: 1.5,
  },
  waveRingInner: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 65,
    borderWidth: 1.5,
  },
  carBody: {
    width: 82,
    height: 154,
    borderRadius: 36,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  hoodLine: {
    position: 'absolute',
    top: 18,
    width: 44,
    height: 2,
    borderRadius: 1,
  },
  glassCanopy: {
    width: 58,
    height: 80,
    borderRadius: 20,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  internalPackGlow: {
    width: 38,
    height: 48,
    borderRadius: 12,
    opacity: 0.8,
  },
  rearTrunk: {
    position: 'absolute',
    bottom: 8,
    width: 48,
    height: 8,
    borderRadius: 4,
  },
  sideMirrorLeft: {
    position: 'absolute',
    left: -7,
    top: 48,
    width: 8,
    height: 14,
    borderRadius: 4,
  },
  sideMirrorRight: {
    position: 'absolute',
    right: -7,
    top: 48,
    width: 8,
    height: 14,
    borderRadius: 4,
  },
  chargingPortCable: {
    position: 'absolute',
    right: 28,
    top: 95,
    flexDirection: 'row',
    alignItems: 'center',
  },
  cableLine: {
    width: 32,
    height: 2,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  cablePlug: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
