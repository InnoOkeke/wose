import { Ionicons } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { compact, price } from '../lib/format'
import { colors, type, font, W } from '../theme'
import { Sparkline } from './charts'
import { ChangeBadge, GUTTER, groupItem, Separator, TokenLogo } from './primitives'

// One row of a grouped token list, styled as Apple Stocks: symbol and detail on the left,
// price and a solid change badge on the right.
export function TokenRow({
  first,
  last,
  symbol,
  name,
  imageUrl,
  priceUsd,
  change,
  meta,
  sparkline,
  tag,
  warning,
  onPress,
}: {
  first: boolean
  last: boolean
  symbol: string
  name: string | null
  imageUrl: string | null
  priceUsd: number | string | null
  change: number | null
  meta?: string
  sparkline?: number[]
  tag?: string
  warning?: string
  onPress: () => void
}) {
  return (
    <View style={groupItem(first, last)}>
      {!first ? <Separator inset={GUTTER + 48} /> : null}
      <Pressable
        onPress={() => {
          void Haptics.selectionAsync()
          onPress()
        }}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fill }]}
      >
        <TokenLogo uri={imageUrl} size={36} />
        <View style={styles.mid}>
          <View style={styles.titleRow}>
            <Text style={styles.symbol} numberOfLines={1}>
              {symbol}
            </Text>
            {warning ? (
              <View style={styles.warn}>
                <Ionicons name="warning" size={10} color={colors.down} />
                <Text style={styles.warnText}>{warning}</Text>
              </View>
            ) : tag ? (
              <Text style={styles.tag} numberOfLines={1}>
                {tag}
              </Text>
            ) : null}
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            {meta ?? name ?? ''}
          </Text>
        </View>
        {sparkline && sparkline.length > 1 ? <Sparkline values={sparkline} width={56} height={26} /> : null}
        <View style={styles.right}>
          <Text style={styles.price} numberOfLines={1}>
            {price(priceUsd)}
          </Text>
          <ChangeBadge value={change} />
        </View>
      </Pressable>
    </View>
  )
}

export function marketMeta(volume: number | null, liquidity: number | null) {
  return `Vol ${compact(volume)} · Liq ${compact(liquidity)}`
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 11 },
  mid: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  symbol: { ...type.headline, color: colors.ink, flexShrink: 1 },
  tag: { ...type.caption, color: colors.inkFaint, flexShrink: 1 },
  warn: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.downSoft, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 },
  warnText: { fontSize: 10.5, fontFamily: W['700'], color: colors.down },
  meta: { ...type.footnote, color: colors.inkSoft, marginTop: 2 },
  right: { alignItems: 'flex-end', gap: 5 },
  price: { ...type.headline, color: colors.ink, fontVariant: ['tabular-nums'] },
})
