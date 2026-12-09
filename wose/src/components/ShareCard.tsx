import { Ionicons } from '@expo/vector-icons'
import * as Sharing from 'expo-sharing'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { captureRef } from 'react-native-view-shot'
import { api, GuardLevel, TokenCheck } from '../lib/api'
import { compact, pct, price } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { colors, font, radius, type } from '../theme'
import { formatError } from '../utils/format-error'
import { Sparkline } from './charts'
import { TokenLogo } from './primitives'

const LOGO = require('../../assets/icon.png')
const CARD_W = 340

const VERDICT: Record<GuardLevel, { label: string; color: string }> = {
  ok: { label: 'No major risks found', color: colors.up },
  warn: { label: 'Some risks found', color: colors.warn },
  danger: { label: 'High risk', color: colors.down },
  block: { label: 'Unsafe to buy', color: colors.down },
}

export interface ShareInfo {
  check: TokenCheck
  kind: string // Token, Tokenized stock, Commodity
  gate: GuardLevel | null
  // Stocks and commodities: CoinGecko's market price and change for the real-world asset.
  marketPriceUsd: number | null
  marketChange24h: number | null
}

// A branded image of the token, built from the data on screen, shared through the system share sheet.
export function ShareSheet({ visible, onClose, info }: { visible: boolean; onClose: () => void; info: ShareInfo }) {
  const insets = useSafeAreaInsets()
  const card = useRef<any>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const c = info.check
  const chart = useAsync(() => api.chart(c.chartPool as string, c.mint, '1D').then((r) => r.points.map((p) => p.c)), [c.chartPool, c.mint], visible && !!c.chartPool)

  // Open the system share sheet as soon as the card has rendered with its chart; close when sharing ends.
  const chartDone = !c.chartPool || !chart.loading
  useEffect(() => {
    if (!visible || !chartDone) return
    const t = setTimeout(() => void share(), 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, chartDone])

  async function share() {
    setBusy(true)
    setError(null)
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.')
      const uri = await captureRef(card, { format: 'png', quality: 1, result: 'tmpfile' })
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `Share ${c.symbol}` })
      onClose()
    } catch (e) {
      setError(formatError(e))
    } finally {
      setBusy(false)
    }
  }

  const priceUsd = info.marketPriceUsd ?? (c.priceUsd ? Number(c.priceUsd) : null)
  const change = info.marketPriceUsd !== null ? info.marketChange24h : c.change24h
  const v = info.gate ? VERDICT[info.gate] : null

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.center, { paddingTop: insets.top, paddingBottom: insets.bottom }]} pointerEvents="box-none">
          <View ref={card} collapsable={false} style={styles.card}>
            <View style={styles.brand}>
              <Image source={LOGO} style={styles.brandLogo} />
              <Text style={styles.brandName}>Wose</Text>
              <Text style={styles.kind}>{info.kind}</Text>
            </View>

            <View style={styles.tokenRow}>
              <TokenLogo uri={c.imageUrl} size={52} />
              <View style={{ flex: 1 }}>
                <Text style={styles.symbol} numberOfLines={1}>
                  {c.symbol}
                </Text>
                <Text style={styles.name} numberOfLines={1}>
                  {c.name}
                </Text>
              </View>
            </View>

            <Text style={styles.price}>{priceUsd === null ? '—' : price(priceUsd)}</Text>
            {change !== null ? (
              <Text style={[styles.change, { color: change >= 0 ? colors.up : colors.down }]}>
                {pct(change)} today
              </Text>
            ) : null}

            {chart.data && chart.data.length > 1 ? (
              <View style={{ marginTop: 14 }}>
                <Sparkline values={chart.data} width={CARD_W - 40} height={70} />
              </View>
            ) : null}

            <View style={styles.stats}>
              <Stat label="Market cap" value={c.marketCapUsd ? compact(Number(c.marketCapUsd)) : '—'} />
              <Stat label="24h volume" value={c.volume24hUsd ? compact(Number(c.volume24hUsd)) : '—'} />
              <Stat label="Liquidity" value={c.liquidityUsd !== null ? compact(c.liquidityUsd) : '—'} />
              <Stat label="Holders" value={c.holderCount !== null ? compact(c.holderCount, '') : '—'} />
            </View>

            {v ? (
              <View style={styles.verdict}>
                <View style={[styles.dot, { backgroundColor: v.color }]} />
                <Text style={styles.verdictText}>Wose safety check: {v.label}</Text>
              </View>
            ) : null}

            <View style={styles.footer}>
              <Text style={styles.mint} numberOfLines={1}>
                {c.mint}
              </Text>
              <Text style={styles.attr}>Data by CoinGecko · Solana</Text>
            </View>
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : busy ? <ActivityIndicator color={colors.white} style={{ marginTop: 16 }} /> : null}
      </View>
    </Modal>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.scrim, opacity: 0.6 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { width: CARD_W, padding: 20, borderRadius: radius.xl, backgroundColor: colors.surface },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandLogo: { width: 26, height: 26, borderRadius: 7 },
  brandName: { fontSize: 18, fontFamily: font.displayHeavy, color: colors.ink, flex: 1 },
  kind: { ...type.caption, fontFamily: font.semibold, color: colors.inkSoft, backgroundColor: colors.fill, paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill, overflow: 'hidden' },
  tokenRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20 },
  symbol: { fontSize: 24, fontFamily: font.displayHeavy, color: colors.ink },
  name: { ...type.subhead, color: colors.inkSoft },
  price: { fontSize: 40, fontFamily: font.displayHeavy, color: colors.ink, marginTop: 16 },
  change: { ...type.headline, marginTop: 2 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 16, rowGap: 12 },
  stat: { width: '50%' },
  statLabel: { ...type.caption, color: colors.inkSoft },
  statValue: { ...type.headline, color: colors.ink },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, padding: 10, borderRadius: radius.md, backgroundColor: colors.fill },
  dot: { width: 8, height: 8, borderRadius: 4 },
  verdictText: { ...type.footnote, fontFamily: font.semibold, color: colors.ink, flex: 1 },
  footer: { marginTop: 16, gap: 2 },
  mint: { ...type.caption, color: colors.inkFaint },
  attr: { ...type.caption, color: colors.inkSoft },
  error: { ...type.footnote, color: colors.white, textAlign: 'center', marginTop: 12, paddingHorizontal: 24 },
})
