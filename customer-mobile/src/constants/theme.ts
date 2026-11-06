/**
 * BaaS Customer Mobile — Modern Organic EV Theme System
 * Adapted from high-end EV automotive design inspiration:
 * - Generous rounded cards (radius 22px), capsule pill buttons & tabs (radius 9999px).
 * - High-contrast typography: bold metrics (24-32px), uppercase micro-labels with tight letter spacing.
 * - Light Mode: Clean airy white & soft grey backdrop (#F7F8FA), crisp white cards (#FFFFFF), botanical EV green (#16A34A).
 * - Dark Mode (AMOLED): Pure black canvas (#000000), dark graphite cards (#141414), borders (#242424), electric EV green (#9BEA51).
 */

export interface ThemeColors {
  isDark: boolean;

  // Backgrounds
  background: string;
  surface: string;
  card: string;
  cardElevated: string;
  cardPressed: string;

  // Borders
  border: string;
  borderSubtle: string;

  // Brand / Organic EV Green
  primary: string;           // #9BEA51 in dark, #16A34A in light
  primaryForeground: string; // #000000 in dark, #FFFFFF in light
  primarySubtle: string;     // soft tint for chips and pills
  accent: string;
  accentSubtle: string;

  // Semantic Status
  success: string;
  successSubtle: string;
  warning: string;
  warningSubtle: string;
  danger: string;
  dangerSubtle: string;
  info: string;
  infoSubtle: string;

  // Typography
  text: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;

  // Navigation
  tabBarBackground: string;
  tabBarBorder: string;
  tabBarActive: string;
  tabBarInactive: string;
  statusBar: 'light' | 'dark';
}

export const darkTheme: ThemeColors = {
  isDark: true,
  background: '#000000',          // AMOLED Pure Black
  surface: '#101010',             // Secondary surface
  card: '#151515',                // Sleek dark card
  cardElevated: '#1F1F1F',        // Elevated card
  cardPressed: '#222222',

  border: '#292929',              // Clean subtle border
  borderSubtle: '#1C1C1C',

  primary: '#9BEA51',             // Electric Organic EV Green
  primaryForeground: '#000000',
  primarySubtle: 'rgba(155, 234, 81, 0.12)',

  accent: '#7CE636',
  accentSubtle: 'rgba(124, 230, 54, 0.12)',

  success: '#9BEA51',
  successSubtle: 'rgba(155, 234, 81, 0.14)',
  warning: '#F5A623',
  warningSubtle: 'rgba(245, 166, 35, 0.14)',
  danger: '#FF4D4F',
  dangerSubtle: 'rgba(255, 77, 79, 0.14)',
  info: '#40A9FF',
  infoSubtle: 'rgba(64, 169, 255, 0.14)',

  text: '#FFFFFF',
  textSecondary: '#A3A3A3',
  textMuted: '#666666',
  textInverse: '#000000',

  tabBarBackground: '#000000',
  tabBarBorder: '#1A1A1A',
  tabBarActive: '#9BEA51',
  tabBarInactive: '#737373',
  statusBar: 'light',
};

export const lightTheme: ThemeColors = {
  isDark: false,
  background: '#FFFFFF',          // Clean light white background
  surface: '#F7F8FA',             // Soft neutral surface
  card: '#FFFFFF',                // Pure white crisp floating card
  cardElevated: '#FFFFFF',
  cardPressed: '#F2F4F7',

  border: '#E5E7EB',              // Minimal light border
  borderSubtle: '#F0F2F5',

  primary: '#16A34A',             // Botanical EV Green
  primaryForeground: '#FFFFFF',
  primarySubtle: '#DCFCE7',       // Muted light green

  accent: '#15803D',
  accentSubtle: '#F0FDF4',

  success: '#16A34A',
  successSubtle: '#DCFCE7',
  warning: '#D97706',
  warningSubtle: '#FEF3C7',
  danger: '#DC2626',
  dangerSubtle: '#FEE2E2',
  info: '#2563EB',
  infoSubtle: '#DBEAFE',

  text: '#111827',
  textSecondary: '#6B7280',
  textMuted: '#9CA3AF',
  textInverse: '#FFFFFF',

  tabBarBackground: '#FFFFFF',
  tabBarBorder: '#E5E7EB',
  tabBarActive: '#16A34A',
  tabBarInactive: '#9CA3AF',
  statusBar: 'dark',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const borderRadius = {
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
  round: 9999,
};

export const typography = {
  h1: {
    fontSize: 28,
    fontWeight: '800' as const,
    letterSpacing: -0.6,
  },
  h2: {
    fontSize: 22,
    fontWeight: '700' as const,
    letterSpacing: -0.4,
  },
  h3: {
    fontSize: 17,
    fontWeight: '700' as const,
    letterSpacing: -0.2,
  },
  body: {
    fontSize: 15,
    fontWeight: '400' as const,
    lineHeight: 22,
  },
  bodySecondary: {
    fontSize: 14,
    fontWeight: '400' as const,
    lineHeight: 20,
  },
  caption: {
    fontSize: 12,
    fontWeight: '500' as const,
    letterSpacing: 0.1,
  },
  overline: {
    fontSize: 10,
    fontWeight: '800' as const,
    letterSpacing: 0.9,
    textTransform: 'uppercase' as const,
  },
};
