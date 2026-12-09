import { useRouter } from 'expo-router'
import { FlatList, RefreshControl, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Attribution, Button, EmptyState, ErrorState, NavBar, RowSkeleton } from '../components/primitives'
import { TokenRow } from '../components/rows'
import { tokensBatched, TokenInfo } from '../lib/api'
import { compact } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { useWatchlist } from '../lib/watchlist'
import { colors } from '../theme'

export default function Watchlist() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { list, ready } = useWatchlist()
  const key = list.join(',')
  const tokens = useAsync(
    () => (list.length ? tokensBatched(list).then((m) => list.map((a) => m.get(a)).filter((t): t is TokenInfo => !!t)) : Promise.resolve([])),
    [key],
    ready,
  )

  const data: (TokenInfo | null)[] = tokens.data ?? (tokens.loading && list.length ? list.map(() => null) : [])

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
    <NavBar top={insets.top} title="Watchlist" onBack={() => router.back()} />
    <FlatList
      style={{ backgroundColor: colors.bg }}
      data={data}
      keyExtractor={(item, i) => item?.address ?? `s${i}`}
      contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
      refreshControl={<RefreshControl refreshing={tokens.refreshing} onRefresh={() => void tokens.refresh()} tintColor={colors.inkSoft} colors={[colors.accent]} />}
      ListHeaderComponent={
        <View style={{ height: 8 }} />
      }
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
            meta={`${item.name} · MC ${compact(item.marketCapUsd)}`}
            onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: item.address } })}
          />
        ) : (
          <RowSkeleton first={first} last={last} />
        )
      }}
      ListEmptyComponent={
        tokens.error ? (
          <ErrorState message={tokens.error} onRetry={() => void tokens.reload()} />
        ) : ready && !list.length ? (
          <EmptyState icon="star-outline" title="No tokens yet" text="Tap the star on any token to follow its price and safety here.">
            <Button title="Browse markets" kind="tinted" style={{ marginTop: 16, minWidth: 180 }} onPress={() => router.navigate('/market')} />
          </EmptyState>
        ) : undefined
      }
      ListFooterComponent={tokens.data?.length ? <Attribution /> : undefined}
    />
    </View>
  )
}
