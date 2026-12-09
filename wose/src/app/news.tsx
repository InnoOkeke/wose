import { useRouter } from 'expo-router'
import { FlatList, RefreshControl, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { NewsRow } from '../components/NewsRow'
import { Attribution, EmptyState, ErrorState, NavBar, RowSkeleton } from '../components/primitives'
import { api, NewsItem } from '../lib/api'
import { useAsync } from '../lib/hooks'
import { colors } from '../theme'

// Latest crypto news from CoinGecko.
export default function News() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const res = useAsync(() => api.news().then((r) => r.items), [])
  const data: (NewsItem | null)[] = res.data ?? (res.loading ? Array(8).fill(null) : [])

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title="News" onBack={() => router.back()} />
      <FlatList
        data={data}
        keyExtractor={(item, i) => item?.url ?? `s${i}`}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 24 }}
        refreshControl={<RefreshControl refreshing={res.refreshing} onRefresh={() => void res.refresh()} tintColor={colors.inkSoft} colors={[colors.accent]} />}
        renderItem={({ item, index }) =>
          item ? <NewsRow item={item} first={index === 0} last={index === data.length - 1} /> : <RowSkeleton first={index === 0} last={index === data.length - 1} />
        }
        ListEmptyComponent={
          res.error ? <ErrorState message={res.error} onRetry={() => void res.reload()} /> : res.data ? <EmptyState icon="newspaper-outline" title="No news" text="CoinGecko has no news right now." /> : undefined
        }
        ListFooterComponent={res.data?.length ? <Attribution /> : undefined}
      />
    </View>
  )
}
