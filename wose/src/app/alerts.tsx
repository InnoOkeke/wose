import { Ionicons } from '@expo/vector-icons'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, EmptyState, ErrorState, GUTTER, groupItem, GroupFooter, IconButton, NavBar, RowSkeleton, Separator } from '../components/primitives'
import { AlertKind, api, PriceAlert } from '../lib/api'
import { age, compact, price } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { getPushToken } from '../lib/notifications'
import { colors, type } from '../theme'
import { formatError } from '../utils/format-error'

function describe(a: PriceAlert): string {
  const labels: Record<AlertKind, string> = {
    price_above: `Price rises to ${price(a.value)}`,
    price_below: `Price falls to ${price(a.value)}`,
    drop_24h: `Drops ${a.value}% in 24h`,
    liquidity_below: `Liquidity below ${compact(a.value)}`,
  }
  return labels[a.kind]
}

export default function AlertsScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const [removing, setRemoving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const res = useAsync(async () => {
    const token = await getPushToken()
    return (await api.alerts(token)).alerts
  }, [])
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const list = (res.data ?? []).filter((a) => !hidden.has(a.id))
  const data: (PriceAlert | null)[] = res.data ? list : res.loading ? [null, null, null] : []

  async function remove(a: PriceAlert) {
    setRemoving(a.id)
    setError(null)
    try {
      await api.deleteAlert(await getPushToken(), a.id)
      setHidden((s) => new Set(s).add(a.id))
    } catch (e) {
      setError(formatError(e))
    } finally {
      setRemoving(null)
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title="Alerts" onBack={() => router.back()} />
      <FlatList
        data={data}
        keyExtractor={(item, i) => item?.id ?? `s${i}`}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={res.refreshing} onRefresh={() => void res.refresh()} tintColor={colors.inkSoft} colors={[colors.accent]} />}
        renderItem={({ item, index }) => {
          const first = index === 0
          const last = index === data.length - 1
          if (!item) return <RowSkeleton first={first} last={last} />
          return (
            <View style={groupItem(first, last)}>
              {!first ? <Separator inset={GUTTER + 44} /> : null}
              <View style={styles.row}>
                <View style={styles.icon}>
                  <Ionicons name={item.kind === 'liquidity_below' ? 'water-outline' : 'notifications-outline'} size={17} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title} onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: item.mint } })}>
                    {item.symbol || item.mint.slice(0, 6)}
                  </Text>
                  <Text style={styles.sub}>
                    {describe(item)} · set {age(new Date(item.createdAt).toISOString())} ago
                  </Text>
                </View>
                <IconButton icon={removing === item.id ? 'hourglass-outline' : 'trash-outline'} onPress={() => void remove(item)} />
              </View>
            </View>
          )
        }}
        ListEmptyComponent={
          res.error ? (
            <ErrorState message={res.error} onRetry={() => void res.reload()} />
          ) : res.data ? (
            <EmptyState icon="notifications-outline" title="No alerts" text="Open any token and tap the bell to get notified about price or liquidity changes.">
              <Button title="Browse markets" kind="tinted" style={{ marginTop: 16, minWidth: 180 }} onPress={() => router.navigate('/')} />
            </EmptyState>
          ) : undefined
        }
        ListFooterComponent={
          <>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {list.length ? <GroupFooter text="Each alert fires once, then is removed. Checked every 2 minutes with CoinGecko data." /> : null}
          </>
        }
      />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 11 },
  icon: { width: 32, height: 32, borderRadius: 8, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  title: { ...type.headline, color: colors.ink },
  sub: { ...type.footnote, color: colors.inkSoft, marginTop: 2 },
  error: { ...type.footnote, color: colors.down, paddingHorizontal: GUTTER + 4, marginTop: 10 },
})
