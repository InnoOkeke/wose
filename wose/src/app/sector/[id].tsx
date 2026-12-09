import { useLocalSearchParams, useRouter } from 'expo-router'
import { FlatList, RefreshControl, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Attribution, ErrorState, GroupFooter, NavBar, RowSkeleton } from '../../components/primitives'
import { TokenRow } from '../../components/rows'
import { api, Stock } from '../../lib/api'
import { compact } from '../../lib/format'
import { useAsync } from '../../lib/hooks'
import { colors } from '../../theme'

// Coins in one CoinGecko category. Tapping a coin opens it through the coin resolver,
// which finds its Solana mint or explains that it isn't on Solana.
export default function SectorScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const res = useAsync(() => api.sectorCoins(id).then((r) => r.coins), [id])
  const data: (Stock | null)[] = res.data ?? (res.loading ? Array(10).fill(null) : [])

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title={name ?? 'Sector'} onBack={() => router.back()} />
      <FlatList
        data={data}
        keyExtractor={(item, i) => item?.id ?? `s${i}`}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 24 }}
        refreshControl={<RefreshControl refreshing={res.refreshing} onRefresh={() => void res.refresh()} tintColor={colors.inkSoft} colors={[colors.accent]} />}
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
              meta={`${item.name} · ${compact(item.marketCapUsd)}`}
              sparkline={item.sparkline}
              onPress={() => router.push({ pathname: '/stock/[id]', params: { id: item.id } })}
            />
          ) : (
            <RowSkeleton first={first} last={last} />
          )
        }}
        ListEmptyComponent={res.error ? <ErrorState message={res.error} onRetry={() => void res.reload()} /> : undefined}
        ListFooterComponent={
          res.data?.length ? (
            <>
              <GroupFooter text="Largest coins in this sector by market cap, with 7-day price lines. Coins that aren't on Solana open with that noted." />
              <Attribution />
            </>
          ) : undefined
        }
      />
    </View>
  )
}
