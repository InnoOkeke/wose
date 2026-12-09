import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import { Image } from 'expo-image'
import { ReactNode, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Linking,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native'
import { pct } from '../lib/format'
import { colors, radius, type, font, W } from '../theme'

export type IconName = keyof typeof Ionicons.glyphMap
export const HAIRLINE = StyleSheet.hairlineWidth
export const GUTTER = 16

// Pressable with a subtle scale and selection haptic.
export function Tap({
  children,
  style,
  haptic = true,
  scale = 0.98,
  onPress,
  ...rest
}: PressableProps & { style?: StyleProp<ViewStyle>; haptic?: boolean; scale?: number; children: ReactNode }) {
  const v = useRef(new Animated.Value(1)).current
  const to = (x: number) => Animated.spring(v, { toValue: x, useNativeDriver: true, speed: 50, bounciness: 4 }).start()
  return (
    <Pressable
      {...rest}
      onPressIn={() => to(scale)}
      onPressOut={() => to(1)}
      onPress={(e) => {
        if (haptic) void Haptics.selectionAsync()
        onPress?.(e)
      }}
    >
      <Animated.View style={[style, { transform: [{ scale: v }] }]}>{children}</Animated.View>
    </Pressable>
  )
}

// Real CoinGecko logo only. Missing or broken images leave an empty slot.
export function TokenLogo({ uri, size = 36 }: { uri: string | null | undefined; size?: number }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [uri])
  const s = { width: size, height: size, borderRadius: size / 2 }
  if (!uri || failed) return <View style={s} />
  return <Image source={{ uri }} style={s} contentFit="cover" transition={150} onError={() => setFailed(true)} />
}

function finiteOrNull(v: number | null | undefined): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

// Solid change badge, as in Apple Stocks.
export function ChangeBadge({ value, width = 76 }: { value: number | null | undefined; width?: number }) {
  const v = finiteOrNull(value)
  const bg = v === null ? colors.fill : v >= 0 ? colors.up : colors.down
  return (
    <View style={[styles.badge, { backgroundColor: bg, minWidth: width }]}>
      <Text style={[styles.badgeText, v === null && { color: colors.inkFaint }]}>{v === null ? '—' : pct(v)}</Text>
    </View>
  )
}

export function ChangeText({ value, suffix, size = 15 }: { value: number | null | undefined; suffix?: string; size?: number }) {
  const v = finiteOrNull(value)
  const color = v === null ? colors.inkFaint : v >= 0 ? colors.up : colors.down
  return (
    <Text style={{ color, fontSize: size, fontFamily: W['600'], fontVariant: ['tabular-nums'] }}>
      {v === null ? '—' : pct(v)}
      {suffix ? <Text style={{ color: colors.inkFaint, fontFamily: W['400'] }}> {suffix}</Text> : null}
    </Text>
  )
}

export function LargeHeader({ title, eyebrow, right, top }: { title: string; eyebrow?: string | null; right?: ReactNode; top: number }) {
  return (
    <View style={[styles.lh, { paddingTop: top + 14 }]}>
      <View style={{ flex: 1 }}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.largeTitle} numberOfLines={1}>
          {title}
        </Text>
      </View>
      {right ? <View style={styles.lhRight}>{right}</View> : null}
    </View>
  )
}
export function NavBar({ top, title, onBack, right }: { top: number; title?: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <View style={[styles.nav, { paddingTop: top + 4 }]}>
      <View style={styles.navSide}>{onBack ? <IconButton icon="chevron-back" onPress={onBack} /> : null}</View>
      <Text style={styles.navTitle} numberOfLines={1}>
        {title ?? ''}
      </Text>
      <View style={[styles.navSide, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  )
}

// Inset grouped container.
export function Group({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.group, style]}>{children}</View>
}

export function GroupHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.gh}>
      <Text style={styles.ghTitle}>{title}</Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={10}>
          <Text style={styles.ghAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

export function GroupFooter({ text }: { text: string }) {
  return <Text style={styles.gf}>{text}</Text>
}

// Style for one row of a grouped list rendered item by item (FlatList).
export function groupItem(first: boolean, last: boolean): ViewStyle {
  return {
    backgroundColor: colors.surface,
    marginHorizontal: GUTTER,
    borderTopLeftRadius: first ? radius.lg : 0,
    borderTopRightRadius: first ? radius.lg : 0,
    borderBottomLeftRadius: last ? radius.lg : 0,
    borderBottomRightRadius: last ? radius.lg : 0,
    overflow: 'hidden',
  }
}

export function Separator({ inset = GUTTER }: { inset?: number }) {
  return <View style={{ height: HAIRLINE, backgroundColor: colors.separator, marginLeft: inset }} />
}

// Generic list row: optional icon, title/subtitle, value or custom right content.
export function Row({
  icon,
  iconColor,
  iconBg,
  title,
  subtitle,
  value,
  valueColor,
  right,
  onPress,
  chevron,
  divider,
}: {
  icon?: IconName
  iconColor?: string
  iconBg?: string
  title: string
  subtitle?: string | null
  value?: string | null
  valueColor?: string
  right?: ReactNode
  onPress?: () => void
  chevron?: boolean
  divider?: boolean
}) {
  const body = (
    <>
      {divider ? <Separator inset={icon ? 60 : GUTTER} /> : null}
      <View style={styles.row}>
        {icon ? (
          <View style={[styles.rowIcon, { backgroundColor: iconBg ?? colors.fill }]}>
            <Ionicons name={icon} size={17} color={iconColor ?? colors.accent} />
          </View>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.rowSub}>{subtitle}</Text> : null}
        </View>
        {right}
        {value !== undefined ? (
          <Text style={[styles.rowValue, valueColor ? { color: valueColor } : null]} numberOfLines={1}>
            {value ?? '—'}
          </Text>
        ) : null}
        {chevron ? <Ionicons name="chevron-forward" size={16} color={colors.silver} /> : null}
      </View>
    </>
  )
  if (!onPress) return <View>{body}</View>
  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync()
        onPress()
      }}
      style={({ pressed }) => pressed && { backgroundColor: colors.fill }}
    >
      {body}
    </Pressable>
  )
}

export function Button({
  title,
  onPress,
  busy,
  disabled,
  icon,
  kind = 'filled',
  style,
}: {
  title: string
  onPress: () => void
  busy?: boolean
  disabled?: boolean
  icon?: IconName
  kind?: 'filled' | 'tinted' | 'plain'
  style?: StyleProp<ViewStyle>
}) {
  const off = busy || disabled
  const fg = kind === 'filled' ? colors.onAccent : colors.accent
  return (
    <View style={style}>
    <Tap onPress={onPress} disabled={off} style={{ opacity: off ? 0.45 : 1 }}>
      <View style={[styles.btn, kind === 'filled' && styles.btnFilled, kind === 'tinted' && styles.btnTinted]}>
        {busy ? (
          <ActivityIndicator color={fg} />
        ) : (
          <View style={styles.btnRow}>
            {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
            <Text style={[styles.btnText, { color: fg }]}>{title}</Text>
          </View>
        )}
      </View>
    </Tap>
    </View>
  )
}

export function IconButton({ icon, onPress, active, size = 36 }: { icon: IconName; onPress: () => void; active?: boolean; size?: number }) {
  return (
    <Tap
      onPress={onPress}
      scale={0.9}
      style={[styles.iconBtn, { width: size, height: size, borderRadius: size / 2 }, active && { backgroundColor: colors.accent }]}
    >
      <Ionicons name={icon} size={size * 0.5} color={active ? colors.onAccent : colors.accent} />
    </Tap>
  )
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { key: T; label: string }[]
  value: T
  onChange: (v: T) => void
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View style={[styles.seg, style]}>
      {options.map((o) => {
        const on = o.key === value
        return (
          <Pressable
            key={o.key}
            onPress={() => {
              if (!on) void Haptics.selectionAsync()
              onChange(o.key)
            }}
            style={[styles.segItem, on && styles.segOn]}
          >
            <Text style={[styles.segText, on && styles.segTextOn]}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

export function SearchField({
  placeholder,
  value,
  onChangeText,
  onPress,
  autoFocus,
  style,
}: {
  placeholder: string
  value?: string
  onChangeText?: (t: string) => void
  onPress?: () => void
  autoFocus?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const inner = (
    <>
      <Ionicons name="search" size={17} color={colors.inkFaint} />
      {onPress ? (
        <Text style={styles.searchPlaceholder}>{placeholder}</Text>
      ) : (
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.inkFaint}
          style={styles.searchInput}
          autoFocus={autoFocus}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
      )}
      {value && onChangeText ? (
        <Pressable onPress={() => onChangeText('')} hitSlop={10}>
          <Ionicons name="close-circle" size={17} color={colors.inkFaint} />
        </Pressable>
      ) : null}
    </>
  )
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={[styles.search, style]}>
        {inner}
      </Pressable>
    )
  }
  return <View style={[styles.search, style]}>{inner}</View>
}

export function Skeleton({ w, h, r = 6, style }: { w: number | `${number}%`; h: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0.45)).current
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.45, duration: 650, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [v])
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: colors.fillStrong, opacity: v }, style]} />
}

export function RowSkeleton({ first, last }: { first: boolean; last: boolean }) {
  return (
    <View style={groupItem(first, last)}>
      {!first ? <Separator inset={64} /> : null}
      <View style={styles.skelRow}>
        <Skeleton w={36} h={36} r={18} />
        <View style={{ flex: 1, gap: 7 }}>
          <Skeleton w="38%" h={12} />
          <Skeleton w="58%" h={10} />
        </View>
        <View style={{ alignItems: 'flex-end', gap: 7 }}>
          <Skeleton w={64} h={12} />
          <Skeleton w={76} h={24} r={7} />
        </View>
      </View>
    </View>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.state}>
      <Ionicons name="cloud-offline-outline" size={34} color={colors.silver} />
      <Text style={styles.stateTitle}>Couldn’t load this</Text>
      <Text style={styles.stateText}>{message}</Text>
      {onRetry ? <Button title="Try again" kind="tinted" onPress={onRetry} style={{ marginTop: 16, alignSelf: 'center', minWidth: 160 }} /> : null}
    </View>
  )
}

export function EmptyState({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: ReactNode }) {
  return (
    <View style={styles.state}>
      <Ionicons name={icon} size={34} color={colors.silver} />
      <Text style={styles.stateTitle}>{title}</Text>
      <Text style={styles.stateText}>{text}</Text>
      {children}
    </View>
  )
}

// CoinGecko attribution per https://brand.coingecko.com/resources/attribution-guide.
// "Powered by CoinGecko API" is approved for CoinGecko and onchain data, linked to the API page.
const COINGECKO_API_URL = 'https://www.coingecko.com/en/api?utm_source=wose&utm_medium=referral'

export function Attribution({ compact }: { compact?: boolean }) {
  return (
    <Pressable
      onPress={() => void Linking.openURL(COINGECKO_API_URL)}
      hitSlop={8}
      style={[styles.attr, compact && styles.attrCompact]}
      accessibilityRole="link"
    >
      <Text style={styles.attrText}>
        Powered by <Text style={styles.attrLink}>CoinGecko API</Text>
      </Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  badge: { height: 28, borderRadius: 7, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: colors.white, fontSize: 13, fontFamily: W['700'], fontVariant: ['tabular-nums'] },
  lh: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: GUTTER, paddingBottom: 12, gap: 12 },
  lhRight: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginTop: 2 },
  eyebrow: { ...type.footnote, color: colors.inkSoft, fontFamily: W['600'], marginBottom: 2 },
  largeTitle: { ...type.largeTitle, color: colors.ink },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingBottom: 6, minHeight: 44 },
  navSide: { width: 124, flexDirection: 'row', gap: 8 },
  navTitle: { flex: 1, textAlign: 'center', ...type.headline, color: colors.ink },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, marginHorizontal: GUTTER, overflow: 'hidden' },
  gh: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: GUTTER, marginTop: 26, marginBottom: 10 },
  ghTitle: { ...type.title3, color: colors.ink },
  ghAction: { ...type.subhead, color: colors.inkSoft, fontFamily: W['600'] },
  gf: { ...type.footnote, color: colors.inkFaint, paddingHorizontal: GUTTER + 4, marginTop: 8, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 12, minHeight: 50 },
  rowIcon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { ...type.body, color: colors.ink },
  rowSub: { ...type.footnote, color: colors.inkSoft, marginTop: 2, lineHeight: 18 },
  rowValue: { ...type.body, color: colors.inkSoft, fontVariant: ['tabular-nums'], maxWidth: '55%', textAlign: 'right' },
  btn: { height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  btnFilled: { backgroundColor: colors.accent },
  btnTinted: { backgroundColor: colors.fill },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btnText: { fontSize: 16, fontFamily: W['600'] },
  iconBtn: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.fill },
  seg: { flexDirection: 'row', backgroundColor: colors.fill, borderRadius: 9, padding: 2 },
  segItem: { flex: 1, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 7 },
  segOn: { backgroundColor: colors.surface },
  segText: { fontSize: 13, fontFamily: W['500'], color: colors.inkSoft },
  segTextOn: { color: colors.ink, fontFamily: W['600'] },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.fill,
    borderRadius: 11,
    paddingHorizontal: 10,
    height: 40,
    marginHorizontal: GUTTER,
  },
  searchPlaceholder: { flex: 1, fontSize: 16, color: colors.inkFaint },
  searchInput: { flex: 1, fontSize: 16, color: colors.ink, paddingVertical: 0 },
  skelRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 12 },
  state: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 32 },
  stateTitle: { ...type.headline, color: colors.ink, marginTop: 12 },
  stateText: { ...type.subhead, color: colors.inkSoft, textAlign: 'center', marginTop: 4, lineHeight: 20 },
  attr: { alignItems: 'center', paddingVertical: 20 },
  attrCompact: { alignItems: 'flex-start', paddingVertical: 8, paddingHorizontal: GUTTER },
  attrText: { ...type.caption, color: colors.inkFaint },
  attrLink: { color: colors.inkSoft, fontFamily: W['700'], textDecorationLine: 'underline' },
})
