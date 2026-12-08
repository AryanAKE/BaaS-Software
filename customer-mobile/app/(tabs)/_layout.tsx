/**
 * BaaS Customer Mobile — Five Bottom Navigation Tabs
 * High-visibility, first-time-user-friendly navigation bar with crisp icons,
 * strong label contrast, and clear active pill highlight.
 */
import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Platform, View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../src/context/ThemeContext';

export default function TabsLayout() {
  const { colors, isDark } = useTheme();

  const renderTab = (
    label: string,
    activeIcon: keyof typeof Ionicons.glyphMap,
    inactiveIcon: keyof typeof Ionicons.glyphMap,
    focused: boolean
  ) => (
    <View style={styles.tabItem}>
      <View
        style={[
          styles.iconPill,
          focused && {
            backgroundColor: isDark ? 'rgba(155, 234, 81, 0.18)' : '#DCFCE7',
          },
        ]}
      >
        <Ionicons
          name={focused ? activeIcon : inactiveIcon}
          size={22}
          color={focused ? (isDark ? '#9BEA51' : '#15803D') : isDark ? '#94A3B8' : '#475569'}
        />
      </View>
      <Text
        numberOfLines={1}
        style={[
          styles.tabLabel,
          {
            color: focused ? (isDark ? '#9BEA51' : '#15803D') : isDark ? '#CBD5E1' : '#334155',
            fontWeight: focused ? '800' : '600',
          },
        ]}
      >
        {label}
      </Text>
    </View>
  );

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarStyle: {
          backgroundColor: isDark ? '#0F1411' : '#FFFFFF',
          borderTopColor: isDark ? '#263029' : '#CBD5E1',
          borderTopWidth: 1.5,
          height: Platform.OS === 'ios' ? 90 : 74,
          paddingBottom: Platform.OS === 'ios' ? 24 : 8,
          paddingTop: 8,
          elevation: 12,
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: -3 },
          shadowOpacity: isDark ? 0.4 : 0.08,
          shadowRadius: 10,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ focused }) => renderTab('Home', 'home', 'home-outline', focused),
        }}
      />
      <Tabs.Screen
        name="stations"
        options={{
          title: 'Stations',
          tabBarIcon: ({ focused }) => renderTab('Stations', 'map', 'map-outline', focused),
        }}
      />
      <Tabs.Screen
        name="battery"
        options={{
          title: 'Battery',
          tabBarIcon: ({ focused }) => renderTab('Battery', 'flash', 'flash-outline', focused),
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          title: 'Activity',
          tabBarIcon: ({ focused }) => renderTab('Activity', 'time', 'time-outline', focused),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Account',
          tabBarIcon: ({ focused }) => renderTab('Account', 'person', 'person-outline', focused),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 68,
    height: 56,
  },
  iconPill: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 16,
    marginBottom: 2,
  },
  tabLabel: {
    fontSize: 11.5,
    letterSpacing: -0.1,
  },
});
