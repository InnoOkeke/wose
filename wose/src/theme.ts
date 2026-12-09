import { reloadAppAsync } from 'expo'
import { File, Paths } from 'expo-file-system'
import { Appearance, type TextStyle } from 'react-native'

// Wose design tokens. Silver surfaces, graphite accents, solid colours only.
const light = {
  bg: '#EDEFF2', // grouped background
  surface: '#FAFBFC', // cells and sheets
  fill: '#E2E5E9', // search fields, segmented tracks, tinted buttons
  fillStrong: '#D2D7DD',
  separator: '#D6DAE0',
  ink: '#111317',
  inkSoft: '#5B636D',
  inkFaint: '#949BA5',
  silver: '#AFB6BF',
  accent: '#202429', // graphite: primary actions and active state
  onAccent: '#FFFFFF',
  up: '#1C9655',
  down: '#D23F2B',
  upSoft: '#DCF0E4',
  downSoft: '#F6DEDA',
  warn: '#AE7210',
  warnSoft: '#F4E9CF',
  white: '#FFFFFF',
  black: '#000000',
  scrim: '#0D0F12',
  scanShade: '#0B0C0E',
  scanControl: '#3A3F47',
}
const dark: typeof light = {
  bg: '#0E1013',
  surface: '#1A1D22',
  fill: '#262A30',
  fillStrong: '#343941',
  separator: '#2C3037',
  ink: '#F1F3F5',
  inkSoft: '#A3AAB3',
  inkFaint: '#6E757E',
  silver: '#8A929C',
  accent: '#E4E7EB', // silver: primary actions and active state
  onAccent: '#111317',
  up: '#34C47A',
  down: '#F0634F',
  upSoft: '#163020',
  downSoft: '#3A1C18',
  warn: '#E0A43A',
  warnSoft: '#3A2E14',
  white: '#FFFFFF',
  black: '#000000',
  scrim: '#000000',
  scanShade: '#0B0C0E',
  scanControl: '#3A3F47',
}

// Appearance: 'system' follows the phone. The choice is read synchronously at startup so every
// stylesheet is built with the right palette; changing it reloads the app.
export type ThemePref = 'system' | 'light' | 'dark'
const prefFile = new File(Paths.document, 'wose-theme.txt')
function readPref(): ThemePref {
  try {
    const v = prefFile.exists ? prefFile.textSync().trim() : ''
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}
export const themePref: ThemePref = readPref()
export const isDark = themePref === 'dark' || (themePref === 'system' && Appearance.getColorScheme() === 'dark')
export const colors = isDark ? dark : light

export async function setThemePref(p: ThemePref) {
  if (p === themePref) return
  prefFile.write(p)
  await reloadAppAsync('Theme changed')
}
// Shadow for floating docks (tab bar, action bar).
export const floating = {
  shadowColor: '#0D0F12',
  shadowOpacity: 0.14,
  shadowRadius: 20,
  shadowOffset: { width: 0, height: 8 },
  elevation: 12,
}

// Height of a floating dock, and the gap kept below it.
export const DOCK_HEIGHT = 64
export const DOCK_GAP = 12

// Space a scroll view must leave at the bottom so content clears a floating dock.
export function dockSpace(bottomInset: number) {
  return Math.max(bottomInset, DOCK_GAP) + DOCK_GAP + DOCK_HEIGHT + 16
}

// Portfolio allocation bar segments, largest holding first.
export const allocation = isDark ? ['#E4E7EB', '#B4BAC2', '#8A929C', '#646B74', '#474D55', '#33383F'] : ['#202429', '#4E5661', '#7C848F', '#A6ADB6', '#C8CDD3', '#E0E3E7']

export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 }

// Typefaces: Bricolage Grotesque for display (titles, big numbers), Plus Jakarta Sans for text.
// Android ignores fontWeight for custom fonts, so each weight maps to its own font file.
export const font = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
  display: 'BricolageGrotesque_700Bold',
  displayHeavy: 'BricolageGrotesque_800ExtraBold',
  displayMedium: 'BricolageGrotesque_600SemiBold',
}

// Weight to font family. Heavy weights use the display face for character.
export const W: Record<string, string> = {
  '400': font.regular,
  '500': font.medium,
  '600': font.semibold,
  '700': font.bold,
  '800': font.displayHeavy,
  '900': font.displayHeavy,
}

export const type = {
  largeTitle: { fontSize: 34, fontFamily: font.displayHeavy, letterSpacing: -0.8 },
  title1: { fontSize: 28, fontFamily: font.display, letterSpacing: -0.5 },
  title2: { fontSize: 23, fontFamily: font.display, letterSpacing: -0.3 },
  title3: { fontSize: 19, fontFamily: font.display, letterSpacing: -0.2 },
  headline: { fontSize: 16, fontFamily: font.semibold },
  body: { fontSize: 16, fontFamily: font.regular },
  subhead: { fontSize: 14, fontFamily: font.regular },
  footnote: { fontSize: 13, fontFamily: font.regular },
  caption: { fontSize: 12, fontFamily: font.medium },
} satisfies Record<string, TextStyle>
