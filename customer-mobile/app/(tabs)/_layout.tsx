/**
 * BaaS Customer Mobile — Five Bottom Navigation Tabs
 * Automotive EV-inspired floating navigation with rounded icon badges and active glow.
 * AMOLED pure black (#000000) canvas and organic EV green (#9BEA51 / #16A34A).
 */
import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, View, StyleSheet } from 'react-native';
import { useTheme } from '../../src/context/ThemeContext';
import { borderRadius } from '../../src/constants/theme';

export default function TabsLayout() {
  const { colors, isDark } = useTheme();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.tabBarBackground,
          borderTopColor: colors.tabBarBorder,
          borderTopWidth: 1,
          height: Platform.OS === 'ios' ? 88 : 70,
          paddingBottom: Platform.OS === 'ios' ? 26 : 10,
          paddingTop: 8,
          elevation: 0,
        },
        tabBarActiveTintColor: colors.tabBarActive,
        tabBarInactiveTintColor: colors.tabBarInactive,
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '700',
          letterSpacing: 0.2,
          marginTop: 2,
        },
      }}
    >
      {/* 1. Home Tab */}
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconBadge,
                focused && [
                  styles.iconBadgeActive,
                  {
                    backgroundColor: isDark ? '#1C1C1C' : colors.primarySubtle,
                    borderColor: isDark ? colors.primary : colors.primary,
                  },
                ],
              ]}
            >
              <Ionicons
                name={focused ? 'leaf' : 'leaf-outline'}
                size={19}
                color={focused ? colors.primary : color as string}
              />
            </View>
          ),
        }}
      />

      {/* 2. Stations Tab */}
      <Tabs.Screen
        name="stations"
        options={{
          title: 'Stations',
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconBadge,
                focused && [
                  styles.iconBadgeActive,
                  {
                    backgroundColor: isDark ? '#1C1C1C' : colors.primarySubtle,
                    borderColor: isDark ? colors.primary : colors.primary,
                  },
                ],
              ]}
            >
              <Ionicons
                name={focused ? 'compass' : 'compass-outline'}
                size={20}
                color={focused ? colors.primary : color as string}
              />
            </View>
          ),
        }}
      />

      {/* 3. Battery Tab */}
      <Tabs.Screen
        name="battery"
        options={{
          title: 'Battery',
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconBadge,
                focused && [
                  styles.iconBadgeActive,
                  {
                    backgroundColor: isDark ? '#1C1C1C' : colors.primarySubtle,
                    borderColor: isDark ? colors.primary : colors.primary,
                  },
                ],
              ]}
            >
              <Ionicons
                name={focused ? 'flash' : 'flash-outline'}
                size={19}
                color={focused ? colors.primary : color as string}
              />
            </View>
          ),
        }}
      />

      {/* 4. Activity Tab */}
      <Tabs.Screen
        name="activity"
        options={{
          title: 'Activity',
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconBadge,
                focused && [
                  styles.iconBadgeActive,
                  {
                    backgroundColor: isDark ? '#1C1C1C' : colors.primarySubtle,
                    borderColor: isDark ? colors.primary : colors.primary,
                  },
                ],
              ]}
            >
              <Ionicons
                name={focused ? 'time' : 'time-outline'}
                size={19}
                color={focused ? colors.primary : color as string}
              />
            </View>
          ),
        }}
      />

      {/* 5. Account Tab */}
      <Tabs.Screen
        name="account"
        options={{
          title: 'Account',
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconBadge,
                focused && [
                  styles.iconBadgeActive,
                  {
                    backgroundColor: isDark ? '#1C1C1C' : colors.primarySubtle,
                    borderColor: isDark ? colors.primary : colors.primary,
                  },
                ],
              ]}
            >
              <Ionicons
                name={focused ? 'person' : 'person-outline'}
                size={19}
                color={focused ? colors.primary : color as string}
              />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconBadge: {
    width: 38,
    height: 30,
    borderRadius: borderRadius.round,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  iconBadgeActive: {
    borderWidth: 1,
  },
});
