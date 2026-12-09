import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import { useRef, useState } from 'react'
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native'
import type { Finding, FindingLevel, GuardLevel } from '../lib/api'
import { colors, type, font, W } from '../theme'
import { GUTTER, IconName, Separator } from './primitives'

export const GUARD: Record<FindingLevel, { color: string; soft: string; icon: IconName; label: string }> = {
  unknown: { color: colors.inkFaint, soft: colors.fill, icon: 'help-circle', label: 'No data' },
  block: { color: colors.down, soft: colors.downSoft, icon: 'hand-left', label: 'Blocked' },
  danger: { color: colors.down, soft: colors.downSoft, icon: 'warning', label: 'High risk' },
  warn: { color: colors.warn, soft: colors.warnSoft, icon: 'alert-circle', label: 'Caution' },
  ok: { color: colors.up, soft: colors.upSoft, icon: 'checkmark-circle', label: 'Passed' },
}

export const GATE_SUMMARY: Record<GuardLevel, string> = {
  block: 'Wose blocked this trade to protect you.',
  danger: 'Serious risks found. Hold the button to confirm.',
  warn: 'Some things to know before you trade.',
  ok: 'All protection checks passed.',
}

export function FindingRow({ f, divider }: { f: Finding; divider?: boolean }) {
  const g = GUARD[f.level]
  return (
    <View>
      {divider ? <Separator inset={GUTTER + 34} /> : null}
      <View style={styles.row}>
        <Ionicons name={g.icon} size={20} color={g.color} style={{ marginTop: 1 }} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{f.title}</Text>
          <Text style={styles.detail}>{f.detail}</Text>
        </View>
      </View>
    </View>
  )
}

// Findings list: problems shown in full, passed checks collapsed behind a toggle.
export function FindingList({ findings }: { findings: Finding[] }) {
  const [showOk, setShowOk] = useState(false)
  const issues = findings.filter((f) => f.level !== 'ok')
  const passed = findings.filter((f) => f.level === 'ok')
  const shown = showOk ? [...issues, ...passed] : issues
  return (
    <View>
      {shown.map((f, i) => (
        <FindingRow key={`${f.id}-${i}`} f={f} divider={i > 0} />
      ))}
      {passed.length ? (
        <>
          {shown.length ? <Separator inset={0} /> : null}
          <Pressable onPress={() => setShowOk(!showOk)} style={({ pressed }) => [styles.toggle, pressed && { backgroundColor: colors.fill }]}>
            <Ionicons name="checkmark-circle" size={16} color={colors.up} />
            <Text style={styles.toggleText}>
              {showOk ? 'Hide passed checks' : `${passed.length} check${passed.length > 1 ? 's' : ''} passed`}
            </Text>
            <Ionicons name={showOk ? 'chevron-up' : 'chevron-down'} size={14} color={colors.inkSoft} />
          </Pressable>
        </>
      ) : null}
    </View>
  )
}

export function GateBanner({ gate }: { gate: GuardLevel }) {
  const g = GUARD[gate]
  return (
    <View style={[styles.banner, { backgroundColor: g.soft }]}>
      <Ionicons name={g.icon} size={18} color={g.color} />
      <Text style={[styles.bannerText, { color: g.color }]}>{GATE_SUMMARY[gate]}</Text>
    </View>
  )
}

const HOLD_MS = 1600

// Press and hold to confirm a risky action. Releasing early cancels.
export function HoldButton({ title, onConfirm, disabled }: { title: string; onConfirm: () => void; disabled?: boolean }) {
  const progress = useRef(new Animated.Value(0)).current
  const anim = useRef<Animated.CompositeAnimation | null>(null)
  const [width, setWidth] = useState(0)

  const start = () => {
    if (disabled) return
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
    anim.current = Animated.timing(progress, { toValue: 1, duration: HOLD_MS, useNativeDriver: false })
    anim.current.start(({ finished }) => {
      if (finished) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
        progress.setValue(0)
        onConfirm()
      }
    })
  }
  const cancel = () => {
    anim.current?.stop()
    Animated.timing(progress, { toValue: 0, duration: 180, useNativeDriver: false }).start()
  }
  const fill = progress.interpolate({ inputRange: [0, 1], outputRange: [0, width] })

  return (
    <Pressable onPressIn={start} onPressOut={cancel} disabled={disabled} style={{ opacity: disabled ? 0.45 : 1 }}>
      <View style={styles.hold} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <Animated.View style={[styles.holdFill, { width: fill }]} />
        <Ionicons name="finger-print" size={18} color={colors.white} />
        <Text style={styles.holdText}>{title}</Text>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 14, paddingHorizontal: GUTTER, paddingVertical: 12 },
  title: { ...type.headline, color: colors.ink },
  detail: { ...type.footnote, color: colors.inkSoft, marginTop: 2, lineHeight: 18 },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  toggleText: { ...type.subhead, fontFamily: W['600'], color: colors.inkSoft },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12 },
  bannerText: { ...type.subhead, fontFamily: W['600'], flex: 1 },
  hold: {
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.down,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    overflow: 'hidden',
  },
  holdFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.scrim },
  holdText: { fontSize: 16, fontFamily: W['600'], color: colors.white },
})
