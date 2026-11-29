export const THEME = {
  colors: {
    // Core dark architectural surfaces
    bgCanvas: '#090B0D',
    bgPhone: '#111316',
    bgSurface: '#181B20',
    bgSurface2: '#20242B',
    bgSurface3: '#1E2228',
    bgBlueprint: '#0D0F12',
    bgPanel: '#14171B',

    // Brand & semantic accents
    accentLime: '#C8F169',
    accentLavender: '#D4C4FB',
    accentPink: '#F9B4C4',
    accentTeal: '#1A3A32',
    accentMint: '#34D399',

    // Typography inks
    textPrimary: '#F4F5F7',
    textWhite: '#FFFFFF',
    textLight: '#E4E4E7',
    textSilver: '#D4D4D8',
    textSecondary: '#9CA3AF',
    textMuted: '#6B7280',

    // Controls & statuses
    sliderTrack: '#272B33',
    statusVacantStroke: '#4B5563',
    toggleTrackOff: '#3F3F46',
    badgeVacantBg: '#27272A',

    // Light-surface printable receipt card
    receiptBg: '#FFFFFF',
    receiptHeading: '#1F2937',
    receiptBody: '#374151',
    receiptDivider: '#D1D5DB',
    receiptPaid: '#059669',
    receiptPending: '#DC2626',

    // RGBA surface, border, and fill tokens
    borderSubtle: 'rgba(255, 255, 255, 0.08)',
    borderCard: 'rgba(255, 255, 255, 0.10)',
    borderBlueprintCorridor: 'rgba(255, 255, 255, 0.12)',
    borderModal: 'rgba(255, 255, 255, 0.15)',
    borderBlueprintOuter: 'rgba(255, 255, 255, 0.18)',
    borderOverdueCard: 'rgba(249, 180, 196, 0.30)',
    gridLine: 'rgba(255, 255, 255, 0.03)',
    paidFill: 'rgba(200, 241, 105, 0.14)',
    overdueFill: 'rgba(249, 180, 196, 0.16)',
    vacantFill: 'rgba(255, 255, 255, 0.03)',
    backdrop: 'rgba(0, 0, 0, 0.70)',
    navBarBg: 'rgba(20, 23, 27, 0.95)',
    limePillBg: 'rgba(200, 241, 105, 0.15)',
    limeThumbGlow: 'rgba(200, 241, 105, 0.25)',
    lavenderPillBg: 'rgba(212, 196, 251, 0.15)',
    pinkPillBg: 'rgba(249, 180, 196, 0.15)',
    white03: 'rgba(255, 255, 255, 0.03)',
    white05: 'rgba(255, 255, 255, 0.05)',
  },

  fonts: {
    displayRegular: 'SpaceGrotesk_400Regular',
    displayMedium: 'SpaceGrotesk_500Medium',
    displaySemiBold: 'SpaceGrotesk_600SemiBold',
    displayBold: 'SpaceGrotesk_700Bold',
    bodyRegular: 'Inter_400Regular',
    bodyMedium: 'Inter_500Medium',
    bodySemiBold: 'Inter_600SemiBold',
    bodyBold: 'Inter_700Bold',
    tabular: { fontVariant: ['tabular-nums'] as const },
  },

  spacing: {
    xxs: 2,
    xs: 4,
    sm: 8,
    md: 12,
    card: 14,
    lg: 16,
    xl: 20,
    xxl: 24,
  },

  radii: {
    xs: 5,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
    sheetTop: 28,
    full: 9999,
  },

  layout: {
    archGridSize: 20,
    blueprintViewBox: '0 0 296 230',
    blueprintWidth: 296,
    blueprintHeight: 230,
    blueprintAspectRatio: 296 / 230,
    minTouchTarget: 48,
  },
} as const;

export type AppTheme = typeof THEME;
