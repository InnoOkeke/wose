import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { TopLogos } from '../components/SectorCard'
import {
  Attribution,
  ChangeBadge,
  EmptyState,
  ErrorState,
  GUTTER,
  groupItem,
  NavBar,
  RowSkeleton,
  SearchField,
  Segmented,
  Separator,
} from '../components/primitives'
import { api, Sector } from '../lib/api'
import { compact } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { colors, type } from '../theme'

type Sort = 'gainers' | 'losers' | 'largest'

export default function Sectors() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const [sort, setSort] = useState<Sort>('gainers')
  const [q, setQ] = useState('')
  const res = useAsync(() => api.sectors(), [])

  const rows = useMemo(() => {
    let list = res.data?.sectors ?? []
    const needle = q.trim().toLowerCase()
    if (needle) list = list.filter((s) => s.name.toLowerCase().includes(needle))
    const by = (a: Sector, b: Sector) => (b.change24h as number) - (a.change24h as number)
    if (sort === 'gainers') return [...list].sort(by)
    if (sort === 'losers') return [...list].sort((a, b) => -by(a, b))
    return [...list].sort((a, b) => (b.marketCapUsd as number) - (a.marketCapUsd as number))
  }, [res.data, sort, q])

  const data: (Sector | null)[] = res.data ? rows : res.loading ? Array(10).fill(null) : []

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title="Sectors" onBack={() => router.back()} />
      <FlatList
        data={data}
        keyExtractor={(item, i) => item?.id ?? `s${i}`}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        refreshControl={<RefreshControl refreshing={res.refreshing} onRefresh={() => void res.refresh()} tintColor={colors.inkSoft} colors={[colors.accent]} />}
        ListHeaderComponent={
          <View style={{ marginBottom: 12 }}>
            <SearchField placeholder="AI, memes, gaming, RWA" value={q} onChangeText={setQ} />
            <View style={{ paddingHorizontal: GUTTER, marginTop: 12 }}>
              <Segmented
                value={sort}
                onChange={setSort}
                options={[
                  { key: 'gainers', label: 'Gainers' },
                  { key: 'losers', label: 'Losers' },
                  { key: 'largest', label: 'Largest' },
                ]}
              />
            </View>
          </View>
        }
        renderItem={({ item, index }) => {
          const first = index === 0
          const last = index === data.length - 1
          if (!item) return <RowSkeleton first={first} last={last} />
          return (
            <View style={groupItem(first, last)}>
              {!first ? <Separator inset={GUTTER} /> : null}
              <Pressable
                onPress={() => router.push({ pathname: '/sector/[id]', params: { id: item.id, name: item.name } })}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fill }]}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TopLogos images={item.topImages} size={18} />
                    <Text style={styles.meta}>
                      {compact(item.marketCapUsd)} · Vol {compact(item.volume24h)}
                    </Text>
                  </View>
                </View>
                <ChangeBadge value={item.change24h} />
              </Pressable>
            </View>
          )
        }}
        ListEmptyComponent={
          res.error ? (
            <ErrorState message={res.error} onRetry={() => void res.reload()} />
          ) : res.data ? (
            <EmptyState icon="search" title="No sectors" text={`No sectors match “${q}”.`} />
          ) : undefined
        }
        ListFooterComponent={
          res.data ? (
            <>
              <Text style={styles.note}>Market cap change over 24 hours. Sectors under {compact(res.data.minMarketCapUsd)} are hidden.</Text>
              <Attribution />
            </>
          ) : undefined
        }
      />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 12 },
  name: { ...type.headline, color: colors.ink },
  meta: { ...type.footnote, color: colors.inkSoft },
  note: { ...type.footnote, color: colors.inkFaint, paddingHorizontal: GUTTER + 4, marginTop: 10 },
})
