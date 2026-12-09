import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Attribution, EmptyState, ErrorState, GUTTER, Group, Row, RowSkeleton, SearchField } from '../components/primitives'
import { marketMeta, TokenRow } from '../components/rows'
import { extractAddress } from '../lib/address'
import { api, MarketRow } from '../lib/api'
import { shortAddress } from '../lib/format'
import { useAsync, useDebounced } from '../lib/hooks'
import { colors, type, font, W } from '../theme'

export default function Search() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  // Opened from 'Check a token' on Discover: results go straight to the Safety tab.
  const { check } = useLocalSearchParams<{ check?: string }>()
  const [q, setQ] = useState('')
  const query = useDebounced(q.trim(), 350)
  const asAddress = extractAddress(query)
  const results = useAsync(() => api.search(query).then((r) => r.rows), [query], query.length >= 2 && !asAddress)

  const open = (mint: string) => router.replace({ pathname: '/token/[mint]', params: check ? { mint, tab: 'safety' } : { mint } })
  const data: (MarketRow | null)[] = query.length >= 2 ? (results.data ?? (results.loading ? Array(6).fill(null) : [])) : []

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 8 }}>
      <View style={styles.bar}>
        <SearchField placeholder={check ? "Token name, symbol or address to check" : "Name, symbol or address"} value={q} onChangeText={setQ} autoFocus style={{ flex: 1, marginHorizontal: 0 }} />
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={styles.cancel}>Cancel</Text>
        </Pressable>
      </View>

      {asAddress ? (
        <Group style={{ marginTop: 8 }}>
          <Row icon="shield-checkmark-outline" title="Check this token" subtitle={shortAddress(asAddress, 8)} chevron onPress={() => open(asAddress)} />
        </Group>
      ) : (
        <FlatList
          data={data}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(item, i) => item?.poolAddress ?? `s${i}`}
          contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 24, flexGrow: 1 }}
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
                warning={item.liquidityLevel === 'danger' ? 'Low liquidity' : undefined}
                meta={[item.token.name, marketMeta(item.volume24h, item.liquidityUsd)].filter(Boolean).join(' · ')}
                onPress={() => open(item.token.address)}
              />
            ) : (
              <RowSkeleton first={first} last={last} />
            )
          }}
          ListEmptyComponent={
            results.error ? (
              <ErrorState message={results.error} onRetry={() => void results.reload()} />
            ) : query.length < 2 ? (
              <EmptyState icon="search" title="Search Solana" text="Find a token by name or symbol, or paste a contract address to check it." />
            ) : results.data ? (
              <EmptyState icon="search" title="No results" text={`CoinGecko found no Solana pools for “${query}”.`} />
            ) : undefined
          }
          ListFooterComponent={results.data?.length ? <Attribution /> : undefined}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, marginBottom: 8 },
  cancel: { ...type.body, color: colors.accent, fontFamily: W['500'] },
})
