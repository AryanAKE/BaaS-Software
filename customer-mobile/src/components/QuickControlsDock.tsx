/**
 * BaaS Customer Mobile — Connected Vehicle Controls Dock
 * Inspired by Reference 1 (Connected vehicle control pill bar):
 * - Clean horizontal dock with 5 circular control buttons:
 *   Lock, Climate/AC, Headlights, Horn, and Battery Pre-condition.
 * - Interactive toggle state with tactile feedback.
 */
import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

export function QuickControlsDock() {
  const { colors, isDark } = useTheme();
  const [isLocked, setIsLocked] = useState(true);
  const [isClimateOn, setIsClimateOn] = useState(false);
  const [isLightsOn, setIsLightsOn] = useState(false);
  const [isPreheating, setIsPreheating] = useState(false);

  const handleToggleLock = () => {
    const next = !isLocked;
    setIsLocked(next);
    Alert.alert('Vehicle Security', next ? 'Vehicle doors locked & armed.' : 'Vehicle unlocked & disarmed.');
  };

  const handleToggleClimate = () => {
    const next = !isClimateOn;
    setIsClimateOn(next);
    Alert.alert('Cabin Climate', next ? 'Climate control active (Target 21°C).' : 'Climate system turned off.');
  };

  const handleToggleLights = () => {
    const next = !isLightsOn;
    setIsLightsOn(next);
    Alert.alert('Headlights', next ? 'LED headlights turned ON.' : 'Headlights turned OFF.');
  };

  const handleSoundHorn = () => {
    Alert.alert('Vehicle Locator', 'Horn sounded and hazard lights flashed.');
  };

  const handleTogglePreheat = () => {
    const next = !isPreheating;
    setIsPreheating(next);
    Alert.alert(
      'Battery Conditioning',
      next ? 'Preheating BMS cell pack for optimal fast swap.' : 'Battery preheating turned off.'
    );
  };

  return (
    <View
      style={[
        styles.dockContainer,
        {
          backgroundColor: isDark ? 'rgba(21, 21, 21, 0.85)' : 'rgba(255, 255, 255, 0.95)',
          borderColor: isDark ? '#262626' : '#E5E7EB',
        },
      ]}
    >
      {/* 1. Lock / Unlock */}
      <TouchableOpacity
        style={[
          styles.dockButton,
          {
            backgroundColor: isLocked ? colors.primarySubtle : colors.surface,
            borderColor: isLocked ? colors.primary : colors.border,
          },
        ]}
        onPress={handleToggleLock}
        activeOpacity={0.7}
      >
        <Ionicons
          name={isLocked ? 'lock-closed' : 'lock-open'}
          size={18}
          color={isLocked ? colors.primary : colors.textSecondary}
        />
      </TouchableOpacity>

      {/* 2. Climate / AC */}
      <TouchableOpacity
        style={[
          styles.dockButton,
          {
            backgroundColor: isClimateOn ? colors.primarySubtle : colors.surface,
            borderColor: isClimateOn ? colors.primary : colors.border,
          },
        ]}
        onPress={handleToggleClimate}
        activeOpacity={0.7}
      >
        <Ionicons
          name="snow"
          size={18}
          color={isClimateOn ? colors.primary : colors.textSecondary}
        />
      </TouchableOpacity>

      {/* 3. Headlights */}
      <TouchableOpacity
        style={[
          styles.dockButton,
          {
            backgroundColor: isLightsOn ? colors.primarySubtle : colors.surface,
            borderColor: isLightsOn ? colors.primary : colors.border,
          },
        ]}
        onPress={handleToggleLights}
        activeOpacity={0.7}
      >
        <Ionicons
          name="bulb"
          size={18}
          color={isLightsOn ? colors.primary : colors.textSecondary}
        />
      </TouchableOpacity>

      {/* 4. Horn & Locator */}
      <TouchableOpacity
        style={[
          styles.dockButton,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
        onPress={handleSoundHorn}
        activeOpacity={0.7}
      >
        <Ionicons
          name="megaphone-outline"
          size={18}
          color={colors.textSecondary}
        />
      </TouchableOpacity>

      {/* 5. Battery Preheating / Conditioning */}
      <TouchableOpacity
        style={[
          styles.dockButton,
          {
            backgroundColor: isPreheating ? colors.primarySubtle : colors.surface,
            borderColor: isPreheating ? colors.primary : colors.border,
          },
        ]}
        onPress={handleTogglePreheat}
        activeOpacity={0.7}
      >
        <Ionicons
          name="flame"
          size={18}
          color={isPreheating ? colors.primary : colors.textSecondary}
        />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  dockContainer: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 9999,
    borderWidth: 1,
    marginVertical: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },
  dockButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
