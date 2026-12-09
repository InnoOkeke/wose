import { Ionicons } from '@expo/vector-icons'
import { StyleSheet, Text, View } from 'react-native'
import Svg, { Circle } from 'react-native-svg'
import type { Finding, FindingGroup, GuardLevel, TokenGuard } from '../lib/api'
import { colors, type, font, W } from '../theme'
import { FindingList, GATE_SUMMARY } from './guard'
import { GUTTER, Group, IconName, Separator } from './primitives'

const VERDICT: Record<GuardLevel, { label: string; color: string; icon: IconName }> = {
  ok: { label: 'Looks safe', color: colors.up, icon: 'shield-checkmark' },
  warn: { label: 'Use caution', color: colors.warn, icon: 'alert-circle' },
  danger: { label: 'High risk', color: colors.down, icon: 'warning' },
  block: { label: 'Blocked', color: colors.down, icon: 'hand-left' },
}

const GROUPS: { key: FindingGroup; title: string; icon: IconName }[] = [
  { key: 'contract', title: 'Contract', icon: 'document-lock-outline' },
  { key: 'market', title: 'Market', icon: 'water-outline' },
  { key: 'holders', title: 'Holders', icon: 'people-outline' },
]

// Score out of 100 from findings that have data: passed = full, caution = half, risk = none.
export function safetyScore(findings: Finding[]): number | null {
  const known = findings.filter((f) => f.level !== 'unknown')
  if (!known.length) return null
  const pts = known.reduce((sum, f) => sum + (f.level === 'ok' ? 1 : f.level === 'warn' ? 0.5 : 0), 0)
  return Math.round((pts / known.length) * 100)
}

function Ring({ score, color }: { score: number | null; color: string }) {
  const size = 64
  const stroke = 6
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const frac = score === null ? 0 : score / 100
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.fill} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeDasharray={`${c * frac} ${c}`} strokeLinecap="round" />
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.ringCenter]}>
        <Text style={[styles.ringNum, { color }]}>{score === null ? '—' : score}</Text>
      </View>
    </View>
  )
}

// The one safety section on the token screen. Its verdict is the same gate the Buy flow enforces.
export function SafetySection({ guard }: { guard: TokenGuard }) {
  const v = VERDICT[guard.gate]
  const score = safetyScore(guard.findings)
  const count = (l: string) => guard.findings.filter((f) => f.level === l).length
  const parts = [
    count('block') ? `${count('block')} blocking` : null,
    count('danger') ? `${count('danger')} high risk` : null,
    count('warn') ? `${count('warn')} caution` : null,
    `${count('ok')} passed`,
  ].filter(Boolean)

  return (
    <Group>
      <View style={styles.head}>
        <Ring score={score} color={v.color} />
        <View style={{ flex: 1 }}>
          <View style={styles.verdictRow}>
            <Ionicons name={v.icon} size={18} color={v.color} />
            <Text style={[styles.verdict, { color: v.color }]}>{v.label}</Text>
          </View>
          <Text style={styles.summary}>{parts.join(' · ')}</Text>
          <Text style={styles.gateText}>{GATE_SUMMARY[guard.gate]}</Text>
        </View>
      </View>

      {GROUPS.map((g) => {
        const items = guard.findings.filter((f) => (f.group ?? 'contract') === g.key)
        if (!items.length) return null
        return (
          <View key={g.key}>
            <Separator inset={0} />
            <View style={styles.groupHead}>
              <Ionicons name={g.icon} size={15} color={colors.inkSoft} />
              <Text style={styles.groupTitle}>{g.title.toUpperCase()}</Text>
            </View>
            <FindingList findings={items} />
          </View>
        )
      })}
    </Group>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: GUTTER },
  ringCenter: { alignItems: 'center', justifyContent: 'center' },
  ringNum: { fontSize: 20, fontFamily: W['800'], letterSpacing: -0.5 },
  verdictRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  verdict: { ...type.title3 },
  summary: { ...type.footnote, color: colors.inkSoft, marginTop: 3 },
  gateText: { ...type.footnote, color: colors.inkFaint, marginTop: 2 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: GUTTER, paddingTop: 12, paddingBottom: 2 },
  groupTitle: { ...type.caption, fontFamily: W['700'], color: colors.inkSoft, letterSpacing: 0.6 },
})
