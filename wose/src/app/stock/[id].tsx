import { useLocalSearchParams, useRouter } from 'expo-router'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, EmptyState, ErrorState, GUTTER, NavBar, Skeleton } from '../../components/primitives'
import { TokenDetail } from '../../components/TokenDetail'
import { api } from '../../lib/api'
import { useAsync } from '../../lib/hooks'
import { colors } from '../../theme'

// Tokenized stock: resolve the CoinGecko coin to its Solana mint, then show the token
// screen with a price check against CoinGecko's market price.
export default function StockScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const coin = useAsync(() => api.coin(id), [id])

  if (coin.data?.mint) {
    return (
      <TokenDetail
        mint={coin.data.mint}
        title={coin.data.symbol}
        reference={{
          label: 'CoinGecko market',
          priceUsd: coin.data.marketPriceUsd,
          change24h: coin.data.change24h,
          description: coin.data.description,
          homepage: coin.data.homepage,
          kind: coin.data.categories.some((x) => /commodit|gold|silver/i.test(x)) ? 'Commodity' : 'Tokenized stock',
        }}
      />
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} onBack={() => router.back()} />
      {coin.loading ? (
        <View style={{ gap: 12, padding: GUTTER }}>
          <Skeleton w={160} h={20} />
          <Skeleton w="100%" h={220} r={12} />
        </View>
      ) : coin.error ? (
        <ErrorState message={coin.error} onRetry={() => void coin.reload()} />
      ) : (
        <EmptyState icon="alert-circle-outline" title="Not on Solana" text={`CoinGecko lists no Solana mint for ${coin.data?.name ?? id}.`}>
          <Button title="Go back" kind="tinted" onPress={() => router.back()} style={{ marginTop: 16, minWidth: 160 }} />
        </EmptyState>
      )}
    </View>
  )
}
