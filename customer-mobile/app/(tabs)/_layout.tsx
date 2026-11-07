/**
 * BaaS Customer Mobile — Five Bottom Navigation Tabs
 * Designed to feel like a high-end, native iOS automotive application:
 * - Clean, airy dock navigation surface with subtle micro-border.
 * - Minimal, elegant iconography with restrained active-state badge indicators.
 * - 5 persistent destinations: Home, Stations, Battery, Activity, Account.
 * AMOLED pure black (#000000) and clean light white (#FFFFFF).
 */
import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, View, StyleSheet } from 'react-native';
import { useTheme } from '../../src/context/ThemeContext';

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
          height: Platform.OS === 'ios' ? 88 : 68,
          paddingBottom: Platform.OS === 'ios' ? 26 : 8,
          paddingTop: 8,
          elevation: 0,
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: isDark ? 0.3 : 0.04,
          shadowRadius: 8,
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
                styles.iconContainer,
                focused && [
                  styles.iconContainerActive,
                  {
                    backgroundColor: isDark ? '#1A1A1A' : colors.primarySubtle,
                  },
                ],
              ]}
            >
              <Ionicons
                name={focused ? 'home' : 'home-outline'}
                size={19}
                color={focused ? colors.primary : (color as string)}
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
                styles.iconContainer,
                focused && [
                  styles.iconContainerActive,
                  {
                    backgroundColor: isDark ? '#1A1A1A' : colors.primarySubtle,
                  },
                ],
              ]}
            >
              <Ionicons
                name={focused ? 'map' : 'map-outline'}
                size={19}
                color={focused ? colors.primary : (color as string)}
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
                styles.iconContainer,
                focused && [
                  styles.iconContainerActive,
                  {
                    backgroundColor: isDark ? '#1A1A1A' : colors.primarySubtle,
                  },
                ],
              ]}
            >
              <Ionicons
                name={focused ? 'flash' : 'flash-outline'}
                size={19}
                color={focused ? colors.primary : (color as string)}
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
                styles.iconContainer,
                focused && [
                  styles.iconContainerActive,
                  {
                    backgroundColor: isDark ? '#1A1A1A' : colors.primarySubtle,
                  },
                ],
              ]}
            >
              <Ionicons
                name={focused ? 'time' : 'time-outline'}
                size={19}
                color={focused ? colors.primary : (color as string)}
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
                styles.iconContainer,
                focused && [
                  styles.iconContainerActive,
                  {
                    backgroundColor: isDark ? '#1A1A1A' : colors.primarySubtle,
                  },
                ],
              ]}
            >
              <Ionicons
                name={focused ? 'person' : 'person-outline'}
                size={19}
                color={focused ? colors.primary : (color as string)}
              />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconContainer: {
    width: 38,
    height: 30,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconContainerActive: {
    borderRadius: 15,
  },
});
