import { Ionicons } from '@expo/vector-icons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, EmptyState, ErrorState, GUTTER, Group, GroupFooter, GroupHeader, groupItem, IconButton, NavBar, Row, RowSkeleton, Separator } from '../components/primitives'
import { AlertKind, api, PriceAlert, Watchdog } from '../lib/api'
import { SOL_MINT, USDC_MINT } from '../lib/config'
import { age, compact, price, shortAddress } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { getPushToken } from '../lib/notifications'
import { useHoldings } from '../lib/portfolio'
import { colors, type } from '../theme'
import { formatError } from '../utils/format-error'

const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
const SKIP_WATCHDOG = new Set([SOL_MINT, USDC_MINT, USDT_MINT])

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
  const { account, connect } = useMobileWallet()
  const holdings = useHoldings()
  const [removing, setRemoving] = useState<string | null>(null)
  const [wdBusy, setWdBusy] = useState(false)
  const [wdOverride, setWdOverride] = useState<Watchdog | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  const res = useAsync(async () => {
    const token = await getPushToken()
    const [a, w] = await Promise.all([api.alerts(token), api.watchdog(token)])
    return { alerts: a.alerts, watchdog: w.watchdog }
  }, [])

  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const list = (res.data?.alerts ?? []).filter((a) => !hidden.has(a.id))
  const wd = wdOverride !== undefined ? wdOverride : (res.data?.watchdog ?? null)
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

  async function enableOrSyncWatchdog() {
    setWdBusy(true)
    setError(null)
    try {
      const owner = account?.address ?? (await connect()).address
      const pushToken = await getPushToken()
      const all = (holdings.data ?? []).filter((h) => !SKIP_WATCHDOG.has(h.mint) && h.amount > 0)
      const meaningful = all.filter((h) => (h.value ?? 0) >= 1)
      const chosen = (meaningful.length ? meaningful : all).slice(0, 25).map((h) => ({
        mint: h.mint,
        symbol: h.info?.symbol ?? shortAddress(h.mint),
      }))
      if (!chosen.length) {
        throw new Error('No eligible token holdings found to watch yet (SOL and stablecoins are skipped).')
      }
      const out = await api.setWatchdog({ pushToken, owner, tokens: chosen })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setWdOverride(out.watchdog)
    } catch (e) {
      setError(formatError(e))
    } finally {
      setWdBusy(false)
    }
  }

  async function disableWatchdog() {
    setWdBusy(true)
    setError(null)
    try {
      await api.deleteWatchdog(await getPushToken())
      void Haptics.selectionAsync()
      setWdOverride(null)
    } catch (e) {
      setError(formatError(e))
    } finally {
      setWdBusy(false)
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title="Alerts" onBack={() => router.back()} />
      <FlatList
        data={data}
        keyExtractor={(item, i) => item?.id ?? `s${i}`}
        contentContainerStyle={{ paddingTop: 4, paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={res.refreshing}
            onRefresh={() => {
              setWdOverride(undefined)
              void res.refresh()
              void holdings.refresh()
            }}
            tintColor={colors.inkSoft}
            colors={[colors.accent]}
          />
        }
        ListHeaderComponent={
          <View style={{ marginBottom: 14 }}>
            <GroupHeader title="Holdings watchdog" />
            <Group>
              <Row
                icon={wd ? 'shield-checkmark' : 'shield-outline'}
                iconColor={wd ? colors.up : colors.accent}
                iconBg={wd ? colors.upSoft : colors.fill}
                title={wd ? `Protecting ${wd.tokens.length} holding${wd.tokens.length === 1 ? '' : 's'}` : 'Auto-protect my holdings'}
                subtitle={
                  wd
                    ? `Alerts on -${wd.dropPct}% 24h drop or -${wd.liqDropPct}% liquidity drain · ${wd.tokens
                        .slice(0, 4)
                        .map((t) => t.symbol)
                        .join(', ')}${wd.tokens.length > 4 ? '…' : ''}`
                    : 'Get push alerts with one-tap Sell if any token you hold crashes 20% or loses 50% of pool liquidity.'
                }
              />
              <Separator inset={GUTTER} />
              <View style={styles.wdActions}>
                {wd ? (
                  <>
                    {account ? (
                      <Button
                        title="Sync holdings"
                        kind="tinted"
                        busy={wdBusy || holdings.loading}
                        style={{ flex: 1 }}
                        onPress={() => void enableOrSyncWatchdog()}
                      />
                    ) : null}
                    <Button title="Turn off" kind="plain" busy={wdBusy} style={{ flex: 1 }} onPress={() => void disableWatchdog()} />
                  </>
                ) : (
                  <Button
                    title={account ? 'Protect my holdings' : 'Connect wallet to protect'}
                    icon="shield-checkmark-outline"
                    busy={wdBusy || (!!account && holdings.loading)}
                    style={{ flex: 1 }}
                    onPress={() => void enableOrSyncWatchdog()}
                  />
                )}
              </View>
            </Group>
            {list.length ? <GroupHeader title="Custom alerts" /> : null}
          </View>
        }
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
            <EmptyState icon="notifications-outline" title="No custom alerts" text="Open any token and tap the bell to set break-even, take-profit, or liquidity alerts.">
              <Button title="Browse markets" kind="tinted" style={{ marginTop: 16, minWidth: 180 }} onPress={() => router.navigate('/')} />
            </EmptyState>
          ) : undefined
        }
        ListFooterComponent={
          <>
            {error ? <Text style={styles.error}>{error}</Text> : null}
            {list.length || wd ? <GroupFooter text="Checked every 2 minutes with live CoinGecko data. Tap a notification to swap or review safety." /> : null}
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
  wdActions: { flexDirection: 'row', gap: 10, padding: 12 },
  error: { ...type.footnote, color: colors.down, paddingHorizontal: GUTTER + 4, marginTop: 10 },
})
