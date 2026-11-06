/**
 * BaaS Customer Mobile — Modern Organic EV Theme System
 * Strict compliance with user specifications:
 * - Light Mode: Clean white (#FFFFFF), soft organic green surfaces, botanical EV green (#16A34A), charcoal text.
 * - Dark Mode (AMOLED): Pure black canvas (#000000), secondary #101010, cards #151515, borders #292929, text #FFFFFF/#A3A3A3, EV green #9BEA51.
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
  card: '#151515',                // Card background
  cardElevated: '#1F1F1F',        // Elevated/modal
  cardPressed: '#222222',

  border: '#292929',              // Clean subtle border
  borderSubtle: '#1C1C1C',

  primary: '#9BEA51',             // Organic EV Green
  primaryForeground: '#000000',
  primarySubtle: 'rgba(155, 234, 81, 0.12)',

  accent: '#75D829',
  accentSubtle: 'rgba(117, 216, 41, 0.10)',

  success: '#9BEA51',
  successSubtle: 'rgba(155, 234, 81, 0.12)',
  warning: '#F5A623',
  warningSubtle: 'rgba(245, 166, 35, 0.12)',
  danger: '#FF4D4F',
  dangerSubtle: 'rgba(255, 77, 79, 0.12)',
  info: '#40A9FF',
  infoSubtle: 'rgba(64, 169, 255, 0.12)',

  text: '#FFFFFF',
  textSecondary: '#A3A3A3',
  textMuted: '#666666',
  textInverse: '#000000',

  tabBarBackground: '#000000',
  tabBarBorder: '#1F1F1F',
  tabBarActive: '#9BEA51',
  tabBarInactive: '#737373',
  statusBar: 'light',
};

export const lightTheme: ThemeColors = {
  isDark: false,
  background: '#FFFFFF',          // Clean White
  surface: '#F8FAF8',             // Soft organic surface
  card: '#FFFFFF',                // Clean White Card
  cardElevated: '#F2F5F2',        // Subtle green-tinted neutral
  cardPressed: '#EAEFEA',

  border: '#E5E7EB',              // Minimal light border
  borderSubtle: '#F1F5F1',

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
  textSecondary: '#4B5563',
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
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  round: 9999,
};

export const typography = {
  h1: {
    fontSize: 28,
    fontWeight: '700' as const,
    letterSpacing: -0.5,
  },
  h2: {
    fontSize: 22,
    fontWeight: '700' as const,
    letterSpacing: -0.3,
  },
  h3: {
    fontSize: 17,
    fontWeight: '600' as const,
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
    letterSpacing: 0.2,
  },
  overline: {
    fontSize: 11,
    fontWeight: '700' as const,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },
};
