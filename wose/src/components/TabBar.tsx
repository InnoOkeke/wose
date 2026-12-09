import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import { Tabs, useRouter } from 'expo-router'
import type { ComponentProps } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors, DOCK_GAP, DOCK_HEIGHT, floating, font, W } from '../theme'
import { HAIRLINE, IconName } from './primitives'

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

const ICONS: Record<string, { on: IconName; off: IconName; label: string }> = {
  index: { on: 'compass', off: 'compass-outline', label: 'Discover' },
  market: { on: 'stats-chart', off: 'stats-chart-outline', label: 'Market' },
  earn: { on: 'trending-up', off: 'trending-up-outline', label: 'Earn' },
  wallet: { on: 'wallet', off: 'wallet-outline', label: 'Wallet' },
}

// Floating tab dock with Scan as the centre action.
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()
  const router = useRouter()

  const items = state.routes.map((route, index) => {
    const focused = state.index === index
    const meta = ICONS[route.name] ?? { on: 'ellipse', off: 'ellipse-outline', label: route.name }
    return (
      <Pressable
        key={route.key}
        style={styles.item}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        onPress={() => {
          const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
          if (!focused && !e.defaultPrevented) {
            void Haptics.selectionAsync()
            navigateToTab(route.key)
          }
        }}
      >
        <Ionicons name={focused ? meta.on : meta.off} size={22} color={focused ? colors.accent : colors.inkFaint} />
        <Text style={[styles.label, focused && styles.labelOn]} numberOfLines={1}>
          {meta.label}
        </Text>
      </Pressable>
    )
  })

  const mid = Math.ceil(items.length / 2)
  const scan = (
    <Pressable
      key="scan"
      style={styles.item}
      accessibilityLabel="Scan token QR code"
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
        router.push('/scan')
      }}
    >
      {({ pressed }) => (
        <View style={[styles.scan, pressed && { opacity: 0.85, transform: [{ scale: 0.94 }] }]}>
          <Ionicons name="scan" size={22} color={colors.onAccent} />
        </View>
      )}
    </Pressable>
  )

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, DOCK_GAP) }]}>
      <View style={[styles.dock, floating]}>{[...items.slice(0, mid), scan, ...items.slice(mid)]}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16 },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    height: DOCK_HEIGHT,
    borderRadius: DOCK_HEIGHT / 2,
    backgroundColor: colors.surface,
    borderWidth: HAIRLINE,
    borderColor: colors.separator,
    paddingHorizontal: 6,
  },
  item: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { fontSize: 10.5, fontFamily: W['600'], color: colors.inkFaint },
  labelOn: { color: colors.accent },
  scan: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
})
