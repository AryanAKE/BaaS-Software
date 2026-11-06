/**
 * BaaS Customer Mobile — Design System Theme
 * Modern EV-tech aesthetic with dark navy background and electric blue/teal accents.
 */

export const colors = {
  // Backgrounds
  background: '#070C18',
  backgroundSecondary: '#0B132B',
  surface: '#0F1A30',
  surfaceCard: '#13203D',
  surfaceElevated: '#1B2A4E',

  // Borders & Dividers
  border: '#1F3158',
  borderLight: '#2C4270',
  borderGlow: 'rgba(0, 210, 255, 0.35)',

  // Brand Accents
  primary: '#00D2FF',        // Electric Blue
  primaryLight: '#4DE1FF',
  primaryDark: '#008FB8',
  primaryGlow: 'rgba(0, 210, 255, 0.25)',

  accent: '#00F5D4',         // Bright Teal / Mint
  accentLight: '#5CFFE7',
  accentDark: '#00B89F',
  accentGlow: 'rgba(0, 245, 212, 0.2)',

  teal: '#10B981',
  purple: '#8B5CF6',
  indigo: '#6366F1',

  // Status Colors
  success: '#10B981',
  successBackground: 'rgba(16, 185, 129, 0.15)',
  warning: '#F59E0B',
  warningBackground: 'rgba(245, 158, 11, 0.15)',
  danger: '#EF4444',
  dangerBackground: 'rgba(239, 68, 68, 0.15)',
  info: '#3B82F6',
  infoBackground: 'rgba(59, 130, 246, 0.15)',

  // Typography
  text: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  textInverse: '#070C18',

  // Overlay
  overlay: 'rgba(7, 12, 24, 0.85)',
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
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  round: 9999,
};

export const typography = {
  h1: {
    fontSize: 28,
    fontWeight: '700' as const,
    color: colors.text,
  },
  h2: {
    fontSize: 22,
    fontWeight: '700' as const,
    color: colors.text,
  },
  h3: {
    fontSize: 18,
    fontWeight: '600' as const,
    color: colors.text,
  },
  body: {
    fontSize: 15,
    fontWeight: '400' as const,
    color: colors.text,
  },
  bodySecondary: {
    fontSize: 14,
    fontWeight: '400' as const,
    color: colors.textSecondary,
  },
  caption: {
    fontSize: 12,
    fontWeight: '500' as const,
    color: colors.textMuted,
  },
};
