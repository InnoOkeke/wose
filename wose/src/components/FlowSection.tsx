import { Ionicons } from '@expo/vector-icons'
import * as WebBrowser from 'expo-web-browser'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { api, FlowWindow } from '../lib/api'
import { age, compact, pct, shortAddress } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { colors, font, type } from '../theme'
import { Sparkline } from './charts'
import { ErrorState, GUTTER, Group, GroupFooter, GroupHeader, Row, Segmented, Separator, Skeleton } from './primitives'

const LABEL: Record<FlowWindow, string> = { m5: '5 minutes', h1: 'hour', h6: '6 hours', h24: '24 hours' }

// Plain-English read of who is in control over the window.
function readout(buys: number | null, sells: number | null, buyers: number | null, sellers: number | null, w: FlowWindow) {
  if (buys === null || sells === null || buys + sells === 0) return 'No trades in this window.'
  const period = w === 'm5' ? 'the last 5 minutes' : `the last ${LABEL[w]}`
  if (buyers !== null && sellers !== null && buyers + sellers > 0) {
    if (sellers >= buyers * 1.5) return `Sellers outnumber buyers ${(sellers / Math.max(buyers, 1)).toFixed(1)} to 1 over ${period}.`
    if (buyers >= sellers * 1.5) return `Buyers outnumber sellers ${(buyers / Math.max(sellers, 1)).toFixed(1)} to 1 over ${period}.`
  }
  return `Buying and selling are roughly balanced over ${period}.`
}

function Bar({ buys, sells }: { buys: number; sells: number }) {
  const total = buys + sells
  return (
    <View style={styles.bar}>
      {total > 0 ? (
        <>
          <View style={{ flex: buys / total, backgroundColor: colors.up }} />
          <View style={{ flex: sells / total, backgroundColor: colors.down }} />
        </>
      ) : (
        <View style={{ flex: 1, backgroundColor: colors.fill }} />
      )}
    </View>
  )
}

export function FlowSection({ pool, token, symbol }: { pool: string; token: string; symbol: string }) {
  const [w, setW] = useState<FlowWindow>('h1')
  const flow = useAsync(() => api.flow(pool, token), [pool, token])

  if (flow.loading) {
    return (
      <>
        <GroupHeader title="Activity" />
        <Group>
          <View style={{ padding: GUTTER, gap: 10 }}>
            <Skeleton w="100%" h={10} r={5} />
            <Skeleton w="70%" h={14} />
            <Skeleton w="50%" h={12} />
          </View>
        </Group>
      </>
    )
  }
  if (flow.error || !flow.data) {
    return (
      <>
        <GroupHeader title="Activity" />
        <ErrorState message={flow.error ?? 'No activity data.'} onRetry={() => void flow.reload()} />
      </>
    )
  }

  const f = flow.data
  const cur = f.windows.find((x) => x.window === w)
  const buys = cur?.buys ?? null
  const sells = cur?.sells ?? null
  const liq = f.liquidity

  return (
    <>
      <GroupHeader title="Activity" />
      <View style={{ paddingHorizontal: GUTTER, marginBottom: 10 }}>
        <Segmented
          value={w}
          onChange={setW}
          options={[
            { key: 'm5', label: '5m' },
            { key: 'h1', label: '1h' },
            { key: 'h6', label: '6h' },
            { key: 'h24', label: '24h' },
          ]}
        />
      </View>
      <Group>
        <View style={{ padding: GUTTER }}>
          <View style={styles.counts}>
            <Text style={[styles.count, { color: colors.up }]}>{buys ?? '—'} buys</Text>
            <Text style={[styles.count, { color: colors.down }]}>{sells ?? '—'} sells</Text>
          </View>
          {buys !== null && sells !== null ? <Bar buys={buys} sells={sells} /> : null}
          <Text style={styles.readout}>{readout(buys, sells, cur?.buyers ?? null, cur?.sellers ?? null, w)}</Text>
        </View>
        <Row divider title="Unique buyers" value={cur?.buyers !== null && cur?.buyers !== undefined ? String(cur.buyers) : null} />
        <Row divider title="Unique sellers" value={cur?.sellers !== null && cur?.sellers !== undefined ? String(cur.sellers) : null} />
        <Row divider title="Volume" value={compact(cur?.volumeUsd ?? null)} />
        <Row
          divider
          title="Price change"
          value={pct(cur?.priceChange ?? null)}
          valueColor={cur?.priceChange === null || cur?.priceChange === undefined ? undefined : cur.priceChange >= 0 ? colors.up : colors.down}
        />
      </Group>
      <GroupFooter text={`From the ${f.name} pool, the deepest for ${symbol}.`} />

      <GroupHeader title="Liquidity" />
      <Group>
        <Row title="In the pool" value={compact(f.liquidityUsd)} />
        <Row
          divider
          title="Locked"
          value={f.lockedPct === null ? null : `${f.lockedPct.toFixed(0)}%`}
          valueColor={f.lockedPct !== null && f.lockedPct < 50 ? colors.warn : undefined}
        />
        {liq.points.length > 1 ? (
          <>
            <Separator />
            <View style={styles.trend}>
              <View style={{ flex: 1 }}>
                <Text style={styles.trendTitle}>Trend</Text>
                <Text style={[styles.trendChange, { color: (liq.changePct ?? 0) >= 0 ? colors.up : colors.down }]}>
                  {pct(liq.changePct)} <Text style={styles.trendSince}>since {liq.since ? `${age(new Date(liq.since).toISOString())} ago` : '—'}</Text>
                </Text>
              </View>
              <Sparkline values={liq.points.map((p) => p.v)} width={120} height={36} />
            </View>
          </>
        ) : null}
      </Group>
      <GroupFooter
        text={
          liq.points.length > 1
            ? `Recorded by Wose from CoinGecko pool data. ${liq.points.length} readings.`
            : 'Wose started recording this pool’s liquidity now. The trend appears after the next readings, about every 10 minutes.'
        }
      />

      <GroupHeader title="Large trades" />
      {f.whales.length ? (
        <Group>
          {f.whales.map((t, i) => (
            <Pressable
              key={t.tx}
              onPress={() => void WebBrowser.openBrowserAsync(`https://solscan.io/tx/${t.tx}`)}
              style={({ pressed }) => pressed && { backgroundColor: colors.fill }}
            >
              {i > 0 ? <Separator inset={GUTTER + 40} /> : null}
              <View style={styles.trade}>
                <View style={[styles.tradeIcon, { backgroundColor: t.side === 'buy' ? colors.upSoft : colors.downSoft }]}>
                  <Ionicons name={t.side === 'buy' ? 'arrow-down' : 'arrow-up'} size={15} color={t.side === 'buy' ? colors.up : colors.down} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.tradeTitle}>
                    {t.side === 'buy' ? 'Bought' : 'Sold'} {compact(t.usd)}
                    {t.anomalous ? <Text style={styles.anomalous}>  unusual</Text> : null}
                  </Text>
                  <Text style={styles.tradeSub}>
                    {shortAddress(t.wallet, 4)} · {age(t.time)} ago
                  </Text>
                </View>
                <Ionicons name="open-outline" size={15} color={colors.silver} />
              </View>
            </Pressable>
          ))}
        </Group>
      ) : (
        <GroupFooter text={`No trades over ${compact(f.whaleMinUsd)} in recent activity.`} />
      )}
    </>
  )
}

const styles = StyleSheet.create({
  counts: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  count: { ...type.headline, fontVariant: ['tabular-nums'] },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 },
  readout: { ...type.subhead, color: colors.ink, marginTop: 10 },
  trend: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 12 },
  trendTitle: { ...type.body, color: colors.ink },
  trendChange: { ...type.subhead, fontFamily: font.semibold, marginTop: 2 },
  trendSince: { color: colors.inkFaint, fontFamily: font.regular },
  trade: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 11 },
  tradeIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tradeTitle: { ...type.headline, color: colors.ink },
  anomalous: { ...type.caption, color: colors.warn },
  tradeSub: { ...type.footnote, color: colors.inkSoft, marginTop: 2 },
})
