import { useLocalSearchParams, useRouter } from 'expo-router'
import { ReactNode, useMemo, useState } from 'react'
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  Attribution,
  EmptyState,
  ErrorState,
  GUTTER,
  Group,
  HAIRLINE,
  IconButton,
  LargeHeader,
  RowSkeleton,
  SearchField,
  Segmented,
} from '../../components/primitives'
import { marketMeta, TokenRow } from '../../components/rows'
import { api, MarketRow, Stock } from '../../lib/api'
import { age, compact, pct } from '../../lib/format'
import { useAsync } from '../../lib/hooks'
import { colors, type, dockSpace } from '../../theme'

type Section = 'crypto' | 'stocks' | 'commodities'
type List = 'trending' | 'new' | 'top'
type Sort = 'cap' | 'gainers' | 'losers'

const SECTIONS: { key: Section; label: string }[] = [
  { key: 'crypto', label: 'Crypto' },
  { key: 'stocks', label: 'Stocks' },
  { key: 'commodities', label: 'Commodities' },
]
const LISTS: List[] = ['trending', 'new', 'top']

export default function Market() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  // Section and list live in the route params, so Discover can link straight to e.g. Crypto › Trending.
  const params = useLocalSearchParams<{ section?: string; list?: string }>()
  const section: Section = SECTIONS.some((s) => s.key === params.section) ? (params.section as Section) : 'crypto'
  const list: List = LISTS.includes(params.list as List) ? (params.list as List) : 'trending'
  const setSection = (s: Section) => router.setParams({ section: s })
  const setList = (l: List) => router.setParams({ list: l })

  const top = (
    <View>
      <LargeHeader top={insets.top} title="Market" right={<View style={{ flexDirection: 'row', gap: 8 }}><IconButton icon="star-outline" onPress={() => router.push('/watchlist')} /><IconButton icon="search" onPress={() => router.push('/search')} /></View>} />
      <View style={styles.sections}>
        <Segmented value={section} onChange={setSection} options={SECTIONS} />
      </View>
    </View>
  )

  if (section === 'crypto') return <Crypto top={top} list={list} setList={setList} />
  if (section === 'stocks')
    return <Coins key="stocks" top={top} load={() => api.stocks().then((r) => r.stocks)} placeholder="Apple, Tesla, S&P 500" what="stocks" />
  return <Coins key="commodities" top={top} load={() => api.commodities().then((r) => r.commodities)} placeholder="Gold" what="commodities" />
}

function Crypto({ top, list, setList }: { top: ReactNode; list: List; setList: (l: List) => void }) {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const rows = useAsync(() => api.markets(list).then((r) => r.rows), [list])
  const data: (MarketRow | null)[] = rows.data ?? (rows.loading ? Array(8).fill(null) : [])

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      data={data}
      keyExtractor={(item, i) => item?.poolAddress ?? `s${i}`}
      ListHeaderComponent={
        <View>
          {top}
          <View style={styles.listHead}>
            <Segmented
              value={list}
              onChange={setList}
              options={[
                { key: 'trending', label: 'Trending' },
                { key: 'new', label: 'New' },
                { key: 'top', label: 'Top volume' },
              ]}
            />
          </View>
        </View>
      }
      contentContainerStyle={{ paddingBottom: dockSpace(insets.bottom) }}
      refreshControl={<RefreshControl refreshing={rows.refreshing} onRefresh={() => void rows.refresh()} tintColor={colors.inkSoft} colors={[colors.accent]} />}
      renderItem={({ item, index }) => {
        const first = index === 0
        const last = index === data.length - 1
        return item ? (
          <TokenRow
            first={first}
            last={last}
            symbol={item.token.symbol}
            name={item.token.name}
            imageUrl={item.token.imageUrl}
            priceUsd={item.priceUsd}
            change={item.change24h}
            tag={list === 'new' ? `${age(item.createdAt)} old` : (item.dex ?? undefined)}
            warning={item.liquidityLevel === 'danger' ? 'Low liquidity' : undefined}
            meta={marketMeta(item.volume24h, item.liquidityUsd)}
            onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: item.token.address } })}
          />
        ) : (
          <RowSkeleton first={first} last={last} />
        )
      }}
      ListEmptyComponent={rows.error ? <ErrorState message={rows.error} onRetry={() => void rows.reload()} /> : undefined}
      ListFooterComponent={rows.data?.length ? <Attribution /> : undefined}
    />
  )
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, color ? { color } : null]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  )
}

// Stocks and commodities: CoinGecko coins that trade on Solana. Rows open the coin screen,
// which resolves the Solana mint and compares the onchain price with CoinGecko's market price.
function Coins({ top, load, placeholder, what }: { top: ReactNode; load: () => Promise<Stock[]>; placeholder: string; what: string }) {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const [sort, setSort] = useState<Sort>('cap')
  const [q, setQ] = useState('')
  const coins = useAsync(load, [])

  const rows = useMemo(() => {
    let list = coins.data ?? []
    const needle = q.trim().toLowerCase()
    if (needle) list = list.filter((s) => s.symbol.toLowerCase().includes(needle) || s.name.toLowerCase().includes(needle))
    const withChange = list.filter((s) => s.change24h !== null)
    if (sort === 'gainers') return [...withChange].sort((a, b) => (b.change24h as number) - (a.change24h as number))
    if (sort === 'losers') return [...withChange].sort((a, b) => (a.change24h as number) - (b.change24h as number))
    return list
  }, [coins.data, sort, q])

  const movers = (coins.data ?? []).filter((s) => s.change24h !== null)
  const best = movers.length ? movers.reduce((m, s) => (Math.abs(s.change24h as number) > Math.abs(m.change24h as number) ? s : m)) : null
  const caps = (coins.data ?? []).filter((s) => s.marketCapUsd !== null)
  const totalCap = caps.length ? caps.reduce((sum, s) => sum + (s.marketCapUsd as number), 0) : null

  const data: (Stock | null)[] = coins.data ? rows : coins.loading ? Array(8).fill(null) : []

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      data={data}
      keyExtractor={(item, i) => item?.id ?? `s${i}`}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View>
          {top}
          <SearchField placeholder={placeholder} value={q} onChangeText={setQ} style={{ marginTop: 14 }} />
          {coins.data ? (
            <Group style={styles.stats}>
              <Stat label="On Solana" value={String(coins.data.length)} />
              <View style={styles.statDivider} />
              <Stat label="Market cap" value={compact(totalCap)} />
              <View style={styles.statDivider} />
              <Stat
                label="Top mover"
                value={best ? `${best.symbol} ${pct(best.change24h)}` : '—'}
                color={best ? ((best.change24h as number) >= 0 ? colors.up : colors.down) : undefined}
              />
            </Group>
          ) : null}
          <View style={styles.listHead}>
            <Segmented
              value={sort}
              onChange={setSort}
              options={[
                { key: 'cap', label: 'Market cap' },
                { key: 'gainers', label: 'Gainers' },
                { key: 'losers', label: 'Losers' },
              ]}
            />
          </View>
        </View>
      }
      contentContainerStyle={{ paddingBottom: dockSpace(insets.bottom) }}
      refreshControl={<RefreshControl refreshing={coins.refreshing} onRefresh={() => void coins.refresh()} tintColor={colors.inkSoft} colors={[colors.accent]} />}
      renderItem={({ item, index }) => {
        const first = index === 0
        const last = index === data.length - 1
        return item ? (
          <TokenRow
            first={first}
            last={last}
            symbol={item.symbol}
            name={item.name}
            imageUrl={item.imageUrl}
            priceUsd={item.priceUsd}
            change={item.change24h}
            meta={item.name}
            sparkline={item.sparkline}
            onPress={() => router.push({ pathname: '/stock/[id]', params: { id: item.id } })}
          />
        ) : (
          <RowSkeleton first={first} last={last} />
        )
      }}
      ListEmptyComponent={
        coins.error ? (
          <ErrorState message={coins.error} onRetry={() => void coins.reload()} />
        ) : coins.data ? (
          <EmptyState
            icon="search"
            title="No matches"
            text={q ? `No ${what} match “${q}”.` : coins.data.length ? 'CoinGecko returned no change data for this sort.' : `CoinGecko lists no ${what} on Solana right now.`}
          />
        ) : undefined
      }
      ListFooterComponent={coins.data?.length ? <Attribution /> : undefined}
    />
  )
}

const styles = StyleSheet.create({
  sections: { paddingHorizontal: GUTTER, marginTop: 4 },
  stats: { flexDirection: 'row', marginTop: 16, paddingVertical: 12 },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 6 },
  statDivider: { width: HAIRLINE, backgroundColor: colors.separator },
  statLabel: { ...type.caption, color: colors.inkSoft },
  statValue: { ...type.headline, color: colors.ink, marginTop: 3, fontVariant: ['tabular-nums'] },
  listHead: { paddingHorizontal: GUTTER, marginTop: 16, marginBottom: 12 },
})
