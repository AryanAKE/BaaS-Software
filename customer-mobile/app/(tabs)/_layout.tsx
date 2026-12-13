/**
 * BaaS Customer Mobile — Floating Pill Bottom Navigation Bar
 * Light-mode floating glassmorphic pill with a spring-animated sliding
 * active capsule and smooth cross-tab transitions across iOS & Android.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  Animated,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface TabRoute {
  key: string;
  name: string;
}

interface FloatingTabBarProps {
  state: {
    index: number;
    routes: TabRoute[];
  };
  descriptors: Record<
    string,
    {
      options: {
        tabBarAccessibilityLabel?: string;
      };
    }
  >;
  emitter: {
    emit: (options: { type: 'tabPress' | 'tabLongPress'; target: string; canPreventDefault?: boolean }) => {
      readonly type: string;
      readonly target?: string;
      readonly defaultPrevented?: boolean;
    };
  };
  navigateToTab: (routeKey: string) => void;
  insets: {
    bottom: number;
  };
}

interface TabConfig {
  name: string;
  label: string;
  activeIcon: keyof typeof Ionicons.glyphMap;
  inactiveIcon: keyof typeof Ionicons.glyphMap;
}

const TAB_ITEMS: TabConfig[] = [
  { name: 'index', label: 'Home', activeIcon: 'home', inactiveIcon: 'home-outline' },
  { name: 'stations', label: 'Stations', activeIcon: 'map', inactiveIcon: 'map-outline' },
  { name: 'battery', label: 'Battery', activeIcon: 'flash', inactiveIcon: 'flash-outline' },
  { name: 'activity', label: 'Activity', activeIcon: 'time', inactiveIcon: 'time-outline' },
  { name: 'account', label: 'Account', activeIcon: 'person', inactiveIcon: 'person-outline' },
];

const TAB_CONFIG_MAP: Record<string, TabConfig> = Object.fromEntries(
  TAB_ITEMS.map((item) => [item.name, item])
);

const BAR_HORIZONTAL_PADDING = 6;

function FloatingTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets: tabInsets,
}: FloatingTabBarProps) {
  const safeInsets = useSafeAreaInsets();
  const insets = tabInsets ?? safeInsets;
  const [barWidth, setBarWidth] = useState(0);

  const visibleRoutes = state.routes.filter((r) => Boolean(TAB_CONFIG_MAP[r.name]));
  const tabCount = Math.max(visibleRoutes.length, 1);
  const innerWidth = Math.max(barWidth - BAR_HORIZONTAL_PADDING * 2, 0);
  const tabWidth = innerWidth / tabCount;

  const slideAnim = useRef(new Animated.Value(0)).current;
  const scaleAnims = useRef(visibleRoutes.map((_, i) => new Animated.Value(i === state.index ? 1 : 0))).current;

  useEffect(() => {
    if (tabWidth <= 0) return;
    Animated.spring(slideAnim, {
      toValue: state.index * tabWidth,
      damping: 20,
      stiffness: 220,
      mass: 0.75,
      useNativeDriver: true,
    }).start();
  }, [state.index, tabWidth, slideAnim]);

  useEffect(() => {
    scaleAnims.forEach((anim, idx) => {
      Animated.spring(anim, {
        toValue: idx === state.index ? 1 : 0,
        damping: 16,
        stiffness: 240,
        useNativeDriver: true,
      }).start();
    });
  }, [state.index, scaleAnims]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - barWidth) > 1) {
      setBarWidth(w);
      const nextTabW = Math.max(w - BAR_HORIZONTAL_PADDING * 2, 0) / tabCount;
      slideAnim.setValue(state.index * nextTabW);
    }
  };

  const bottomOffset = Math.max(insets.bottom, Platform.OS === 'ios' ? 14 : 12);

  return (
    <View pointerEvents="box-none" style={[styles.wrapper, { bottom: bottomOffset }]}>
      <View onLayout={handleLayout} style={styles.pillBar}>
        {tabWidth > 0 && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeCapsule,
              {
                width: tabWidth,
                transform: [{ translateX: slideAnim }],
              },
            ]}
          />
        )}

        {visibleRoutes.map((route, idx) => {
          const isFocused = state.index === idx;
          const config = TAB_CONFIG_MAP[route.name];
          const { options } = descriptors[route.key];

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigateToTab(route.key);
            }
          };

          const onLongPress = () => {
            emitter.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          const iconScale = scaleAnims[idx]
            ? scaleAnims[idx].interpolate({
                inputRange: [0, 1],
                outputRange: [1, 1.12],
              })
            : 1;

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? config.label}
              onPress={onPress}
              onLongPress={onLongPress}
              style={styles.tabButton}
            >
              <Animated.View style={{ transform: [{ scale: iconScale }] }}>
                <Ionicons
                  name={config.activeIcon}
                  size={24}
                  color={isFocused ? '#15803D' : '#1E293B'}
                />
              </Animated.View>
              <Text
                numberOfLines={1}
                style={[
                  styles.tabLabel,
                  {
                    color: isFocused ? '#15803D' : '#334155',
                    fontWeight: '800',
                  },
                ]}
              >
                {config.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        animation: 'none',
        lazy: false,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="stations" options={{ title: 'Stations' }} />
      <Tabs.Screen name="battery" options={{ title: 'Battery' }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
      <Tabs.Screen name="account" options={{ title: 'Account' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 14,
    right: 14,
    alignItems: 'center',
  },
  pillBar: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    height: 64,
    paddingHorizontal: BAR_HORIZONTAL_PADDING,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
    elevation: 14,
  },
  activeCapsule: {
    position: 'absolute',
    left: BAR_HORIZONTAL_PADDING,
    top: 6,
    bottom: 6,
    borderRadius: 999,
    backgroundColor: '#E2F8D5',
    borderWidth: 1,
    borderColor: 'rgba(21, 128, 61, 0.16)',
  },
  tabButton: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: {
    fontSize: 10.5,
    letterSpacing: -0.1,
  },
});
