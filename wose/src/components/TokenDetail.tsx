import { Ionicons } from '@expo/vector-icons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api, ChartPoint, GuardLevel, Timeframe, TIMEFRAMES, TokenCheck } from '../lib/api'
import { age, amount, compact, pct, price, shortAddress, usd } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { Balance, Rpc, tokenBalance } from '../lib/wallet'
import { toggleWatch, useWatchlist } from '../lib/watchlist'
import { colors, DOCK_GAP, DOCK_HEIGHT, dockSpace, floating, type, font, W } from '../theme'
import { formatError } from '../utils/format-error'
import { PriceChart } from './charts'
import {
  Attribution,
  Button,
  ChangeText,
  EmptyState,
  ErrorState,
  GUTTER,
  Group,
  GroupFooter,
  GroupHeader,
  HAIRLINE,
  IconButton,
  NavBar,
  Row,
  Skeleton,
  TokenLogo,
} from './primitives'
import { AlertSheet } from './AlertSheet'
import { ShareSheet } from './ShareCard'
import { FlowSection } from './FlowSection'
import { SafetySection } from './SafetySection'
import { SwapSheet } from './SwapSheet'

export interface Reference {
  label: string
  priceUsd: number | null
  change24h: number | null
  description: string | null
  homepage: string | null
  kind?: string
}

const TF_LABEL: Record<Timeframe, string> = { '1H': 'Past hour', '1D': 'Past day', '1W': 'Past week', '1M': 'Past month', '1Y': 'Past year' }

function PriceBlock({ check }: { check: TokenCheck }) {
  const [tf, setTf] = useState<Timeframe>('1D')
  const [scrub, setScrub] = useState<ChartPoint | null>(null)
  const pool = check.chartPool
  const chart = useAsync(() => api.chart(pool as string, check.mint, tf).then((r) => r.points), [pool, check.mint, tf], !!pool)
  const pts = chart.data ?? []
  const first = pts[0]?.c
  const ref = scrub?.c ?? pts[pts.length - 1]?.c
  const change = first && ref ? ((ref - first) / first) * 100 : null
  const shown = scrub ? scrub.c : check.priceUsd

  return (
    <View>
      <View style={{ paddingHorizontal: GUTTER }}>
        <Text style={styles.price}>{price(shown)}</Text>
        <ChangeText
          value={change}
          suffix={scrub ? new Date(scrub.t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : TF_LABEL[tf]}
        />
      </View>
      <View style={styles.chart}>
        {!pool ? (
          <Text style={styles.muted}>CoinGecko has no pool with chart data for this token.</Text>
        ) : chart.loading ? (
          <ActivityIndicator color={colors.inkSoft} />
        ) : chart.error ? (
          <Text style={styles.muted}>{chart.error}</Text>
        ) : pts.length < 2 ? (
          <Text style={styles.muted}>Not enough trades in this period to draw a chart.</Text>
        ) : (
          <PriceChart points={pts} height={220} onScrub={setScrub} />
        )}
      </View>
      <View style={styles.tfRow}>
        {TIMEFRAMES.map((t) => (
          <Pressable
            key={t}
            onPress={() => {
              void Haptics.selectionAsync()
              setTf(t)
            }}
            style={[styles.tf, t === tf && styles.tfOn]}
          >
            <Text style={[styles.tfText, t === tf && styles.tfTextOn]}>{t}</Text>
          </Pressable>
        ))}
      </View>
      <Attribution compact />
    </View>
  )
}

type Tab = 'overview' | 'safety' | 'activity' | 'about'
const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'safety', label: 'Safety' },
  { key: 'activity', label: 'Activity' },
  { key: 'about', label: 'About' },
]
const GATE_DOT: Record<GuardLevel, string> = { ok: colors.up, warn: colors.warn, danger: colors.down, block: colors.down }

// Sticky underline tabs. The Safety tab carries a dot in the colour of the token's verdict.
function TabStrip({ tab, onChange, gate }: { tab: Tab; onChange: (t: Tab) => void; gate: GuardLevel | null }) {
  return (
    <View style={styles.tabs}>
      {TABS.map((t) => {
        const on = t.key === tab
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) void Haptics.selectionAsync()
              onChange(t.key)
            }}
            style={styles.tab}
          >
            <View style={styles.tabLabelRow}>
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{t.label}</Text>
              {t.key === 'safety' && gate ? <View style={[styles.tabDot, { backgroundColor: GATE_DOT[gate] }]} /> : null}
            </View>
            <View style={[styles.tabLine, on && styles.tabLineOn]} />
          </Pressable>
        )
      })}
    </View>
  )
}

function About({ text }: { text: string }) {
  const [more, setMore] = useState(false)
  return (
    <Pressable onPress={() => setMore(!more)} style={{ padding: GUTTER }}>
      <Text style={styles.about} numberOfLines={more ? undefined : 4}>
        {text}
      </Text>
      {text.length > 220 ? <Text style={styles.more}>{more ? 'Show less' : 'More'}</Text> : null}
    </Pressable>
  )
}

function LoadingSkeleton() {
  return (
    <View style={{ paddingHorizontal: GUTTER, gap: 12, paddingTop: 8 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Skeleton w={44} h={44} r={22} />
        <View style={{ gap: 8 }}>
          <Skeleton w={150} h={16} />
          <Skeleton w={70} h={12} />
        </View>
      </View>
      <Skeleton w={190} h={34} style={{ marginTop: 10 }} />
      <Skeleton w={110} h={14} />
      <Skeleton w="100%" h={220} r={12} style={{ marginTop: 10 }} />
      <Skeleton w="100%" h={120} r={16} style={{ marginTop: 10 }} />
    </View>
  )
}

export function TokenDetail({ mint, title, reference, initialTab, initialAction }: { mint: string; title?: string; reference?: Reference; initialTab?: string; initialAction?: 'buy' | 'sell' }) {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account, client } = useMobileWallet()
  const { list } = useWatchlist()
  const watched = list.includes(mint)
  const check = useAsync(() => api.checkToken(mint), [mint])
  const guard = useAsync(() => api.guard(mint), [mint])
  const pnl = useAsync(() => api.pnl(account?.address as string), [account?.address], !!account)
  const myPnl = pnl.data?.tokens.find((t) => t.address === mint) ?? null
  const [sheet, setSheet] = useState<'buy' | 'sell' | null>(null)
  const [holding, setHolding] = useState<Balance | null>(null)
  const [holdingError, setHoldingError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.key === initialTab) ? (initialTab as Tab) : 'overview')
  const [alertOpen, setAlertOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)

  useEffect(() => {
    setHolding(null)
    setHoldingError(null)
    if (!account) return
    tokenBalance(client.rpc as unknown as Rpc, account.address, mint)
      .then(setHolding)
      .catch((e) => setHoldingError(formatError(e)))
  }, [account, client, mint, sheet])

  const c = check.data
  const swapToken = useMemo(
    () => (c ? { mint: c.mint, symbol: c.symbol, decimals: c.decimals, imageUrl: c.imageUrl, priceUsd: c.priceUsd ? Number(c.priceUsd) : null } : null),
    [c],
  )
  const autoOpened = useRef(false)
  useEffect(() => {
    autoOpened.current = false
  }, [mint, initialAction])
  useEffect(() => {
    if (!initialAction || autoOpened.current || !swapToken) return
    if (initialAction === 'buy') {
      if (!guard.data) return
      autoOpened.current = true
      if (guard.data.gate !== 'block') setSheet('buy')
      return
    }
    autoOpened.current = true
    setSheet('sell')
  }, [initialAction, swapToken, guard.data])
  // Stocks show CoinGecko's coin description; other tokens show the onchain token description.
  const aboutText = reference ? reference.description : (c?.description ?? null)
  const gap = reference?.priceUsd && c?.priceUsd ? ((Number(c.priceUsd) - reference.priceUsd) / reference.priceUsd) * 100 : null
  const oldestPool = c?.topPools.map((p) => p.createdAt).filter(Boolean).sort()[0] ?? null
  const holds = !!holding && holding.amount > 0

  const right = (
    <>
      <IconButton icon="notifications-outline" onPress={() => setAlertOpen(true)} />
      <IconButton icon="share-outline" onPress={() => c && setShareOpen(true)} />
      <IconButton
        icon={watched ? 'star' : 'star-outline'}
        active={watched}
        onPress={() => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          void toggleWatch(mint)
        }}
      />
    </>
  )

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title={c?.symbol ?? title} onBack={() => router.back()} right={right} />
      {check.loading ? (
        <LoadingSkeleton />
      ) : check.error || !c ? (
        <ErrorState message={check.error ?? 'CoinGecko returned no data for this token.'} onRetry={() => void check.reload()} />
      ) : (
        <>
          <ScrollView
            stickyHeaderIndices={[1]}
            contentContainerStyle={{ paddingBottom: dockSpace(insets.bottom) }}
            refreshControl={<RefreshControl refreshing={check.refreshing} onRefresh={() => { void check.refresh(); void guard.refresh() }} tintColor={colors.inkSoft} colors={[colors.accent]} />}
          >
            <View>
            <View style={styles.identity}>
              <TokenLogo uri={c.imageUrl} size={44} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={[styles.name, { flexShrink: 1 }]} numberOfLines={1}>
                    {c.name}
                  </Text>
                  {guard.data?.listed ? <Ionicons name="checkmark-circle" size={18} color={colors.accent} accessibilityLabel="Listed on CoinGecko" /> : null}
                </View>
                <Text style={styles.sub}>
                  {c.symbol}
                  {oldestPool ? ` · Trading for ${age(oldestPool)}` : ''}
                </Text>
              </View>
            </View>

            <PriceBlock check={c} />

            </View>

            <TabStrip tab={tab} onChange={setTab} gate={guard.data?.gate ?? null} />

            <View style={styles.tabBody}>
              {tab === 'overview' ? (
                <>
            {holds && holding ? (
              <>
                <GroupHeader title="Your position" />
                <Group>
                  <Row title="Balance" value={`${amount(holding.amount)} ${c.symbol}`} />
                  <Row divider title="Value" value={c.priceUsd ? usd(holding.amount * Number(c.priceUsd)) : null} />
                  {myPnl?.avgBuyUsd ? <Row divider title="Average buy price" value={price(myPnl.avgBuyUsd)} /> : null}
                  {myPnl && myPnl.unrealizedUsd !== null ? (
                    <Row
                      divider
                      title="Unrealized profit"
                      value={`${myPnl.unrealizedUsd >= 0 ? '+' : '−'}${usd(Math.abs(myPnl.unrealizedUsd))}`}
                      valueColor={myPnl.unrealizedUsd >= 0 ? colors.up : colors.down}
                    />
                  ) : null}
                  {myPnl && myPnl.realizedUsd !== null && myPnl.realizedUsd !== 0 ? (
                    <Row
                      divider
                      title="Realized profit"
                      value={`${myPnl.realizedUsd >= 0 ? '+' : '−'}${usd(Math.abs(myPnl.realizedUsd))}`}
                      valueColor={myPnl.realizedUsd >= 0 ? colors.up : colors.down}
                    />
                  ) : null}
                </Group>
              </>
            ) : holdingError ? (
              <GroupFooter text={`Couldn’t read your balance: ${holdingError}`} />
            ) : null}

            {reference ? (
              <>
                <GroupHeader title="Price check" />
                <Group>
                  <Row title="Onchain price" subtitle="Solana DEX" value={price(c.priceUsd)} />
                  <Row divider title="Market price" subtitle={reference.label} value={price(reference.priceUsd)} />
                  <Row
                    divider
                    title="Difference"
                    value={gap === null ? null : `${pct(gap)} ${gap >= 0 ? 'above' : 'below'}`}
                    valueColor={colors.ink}
                  />
                </Group>
                <GroupFooter text="Compares the price you'd pay on Solana with the reference market price from CoinGecko." />
              </>
            ) : null}

            <GroupHeader title="Statistics" />
            <Group>
              <Row title="Market cap" value={compact(c.marketCapUsd)} />
              <Row divider title="Fully diluted value" value={compact(c.fdvUsd)} />
              <Row divider title="Volume (24h)" value={compact(c.volume24hUsd)} />
              <Row divider title="Liquidity" value={compact(c.liquidityUsd)} />
              <Row divider title="Holders" value={compact(c.holderCount, '')} />
              <Row divider title="GeckoTerminal score" value={c.gtScore !== null ? c.gtScore.toFixed(0) : null} />
            </Group>

                </>
              ) : null}
              {tab === 'safety' ? (
                <>
            <View style={{ height: 16 }} />
            {guard.loading ? (
              <Group>
                <View style={{ padding: GUTTER, gap: 8, flexDirection: 'row', alignItems: 'center' }}>
                  <Skeleton w={64} h={64} r={32} />
                  <View style={{ flex: 1, gap: 8 }}>
                    <Skeleton w="50%" h={16} />
                    <Skeleton w="80%" h={12} />
                  </View>
                </View>
              </Group>
            ) : guard.error ? (
              <ErrorState message={`Safety checks unavailable: ${guard.error}`} onRetry={() => void guard.reload()} />
            ) : guard.data ? (
              <>
                <SafetySection guard={guard.data} />
                <GroupFooter text="Contract rules are read from the token's mint account on Solana. Market and holder data comes from CoinGecko. Every buy is re-checked and simulated before you sign." />
              </>
            ) : null}

                </>
              ) : null}
              {tab === 'activity' ? (
                c.chartPool ? (
                  <FlowSection pool={c.chartPool} token={c.mint} symbol={c.symbol} />
                ) : (
                  <EmptyState icon="pulse-outline" title="No activity data" text="CoinGecko has no trading pool for this token." />
                )
              ) : null}
              {tab === 'about' ? (
                <>
            {aboutText || reference?.homepage || c.websites.length || c.twitter || c.telegram ? (
              <>
                <GroupHeader title="About" />
                <Group>
                  {aboutText ? <About text={aboutText} /> : null}
                  {[
                    ...(reference?.homepage ? [{ icon: 'globe-outline' as const, label: 'Website', url: reference.homepage }] : []),
                    ...c.websites.slice(0, 2).map((w) => ({ icon: 'globe-outline' as const, label: w.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], url: w })),
                    ...(c.twitter ? [{ icon: 'logo-twitter' as const, label: `@${c.twitter}`, url: `https://x.com/${c.twitter}` }] : []),
                    ...(c.telegram ? [{ icon: 'paper-plane-outline' as const, label: 'Telegram', url: `https://t.me/${c.telegram}` }] : []),
                  ].map((l, i) => (
                    <Row
                      key={l.url}
                      divider={!!aboutText || i > 0}
                      icon={l.icon}
                      title={l.label}
                      chevron
                      onPress={() => void WebBrowser.openBrowserAsync(l.url)}
                    />
                  ))}
                </Group>
              </>
            ) : null}

            {c.topPools.length ? (
              <>
                <GroupHeader title="Top pools" />
                <Group>
                  {c.topPools.map((p, i) => (
                    <Row
                      key={p.address}
                      divider={i > 0}
                      title={p.name}
                      subtitle={p.createdAt ? `Created ${age(p.createdAt)} ago` : null}
                      value={compact(p.reserveUsd)}
                      chevron
                      onPress={() => void WebBrowser.openBrowserAsync(`https://www.geckoterminal.com/solana/pools/${p.address}`)}
                    />
                  ))}
                </Group>
              </>
            ) : null}

            <GroupHeader title="Contract" />
            <Group>
              <Row
                title={shortAddress(c.mint, 8)}
                right={<Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={18} color={copied ? colors.up : colors.inkSoft} />}
                onPress={() => {
                  void Clipboard.setStringAsync(c.mint)
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1500)
                }}
              />
              <Row divider title="View on Solscan" chevron onPress={() => void WebBrowser.openBrowserAsync(`https://solscan.io/token/${c.mint}`)} />
            </Group>

                </>
              ) : null}
            </View>

            <Attribution />
          </ScrollView>

          <View pointerEvents="box-none" style={[styles.dockWrap, { bottom: Math.max(insets.bottom, DOCK_GAP) }]}>
            <View style={[styles.dock, floating]}>
              {holds ? <Button title="Sell" kind="tinted" icon="arrow-down" style={styles.dockBtn} onPress={() => setSheet('sell')} /> : null}
              <Button
                title={guard.data?.gate === 'block' ? 'Buying blocked' : guard.data?.gate === 'danger' ? 'Buy anyway' : `Buy ${c.symbol}`}
                icon={guard.data?.gate === 'block' ? 'hand-left' : 'flash'}
                disabled={guard.data?.gate === 'block'}
                style={styles.dockBtn}
                onPress={() => setSheet('buy')}
              />
            </View>
          </View>

          <AlertSheet
            visible={alertOpen}
            onClose={() => setAlertOpen(false)}
            mint={c.mint}
            symbol={c.symbol}
            priceUsd={c.priceUsd ? Number(c.priceUsd) : null}
            liquidityUsd={c.liquidityUsd}
            avgBuyUsd={myPnl?.avgBuyUsd ?? null}
          />
          <ShareSheet
            visible={shareOpen}
            onClose={() => setShareOpen(false)}
            info={{ check: c, kind: reference?.kind ?? 'Token', gate: guard.data?.gate ?? null, marketPriceUsd: reference?.priceUsd ?? null, marketChange24h: reference?.change24h ?? null }}
          />
          {swapToken ? <SwapSheet visible={sheet !== null} mode={sheet ?? 'buy'} token={swapToken} onClose={() => setSheet(null)} /> : null}
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', backgroundColor: colors.bg, paddingHorizontal: GUTTER - 4, marginTop: 6, borderBottomWidth: HAIRLINE, borderBottomColor: colors.separator },
  tab: { flex: 1, alignItems: 'center', paddingTop: 12 },
  tabLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingBottom: 10 },
  tabText: { ...type.subhead, fontFamily: font.semibold, color: colors.inkFaint },
  tabTextOn: { color: colors.ink },
  tabDot: { width: 7, height: 7, borderRadius: 4 },
  tabLine: { height: 3, alignSelf: 'stretch', marginHorizontal: 10, borderRadius: 2, backgroundColor: 'transparent' },
  tabLineOn: { backgroundColor: colors.accent },
  tabBody: { minHeight: 480 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingTop: 6, paddingBottom: 16 },
  name: { ...type.title2, color: colors.ink },
  sub: { ...type.subhead, color: colors.inkSoft, marginTop: 1 },
  price: { fontSize: 36, fontFamily: font.display, letterSpacing: -1, color: colors.ink, fontVariant: ['tabular-nums'] },
  chart: { height: 220, marginTop: 16, justifyContent: 'center', paddingHorizontal: GUTTER },
  muted: { textAlign: 'center', color: colors.inkSoft, ...type.footnote },
  tfRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, paddingHorizontal: GUTTER },
  tf: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8 },
  tfOn: { backgroundColor: colors.fill },
  tfText: { fontSize: 14, fontFamily: W['600'], color: colors.inkFaint },
  tfTextOn: { color: colors.ink },
  about: { ...type.subhead, color: colors.ink, lineHeight: 21 },
  more: { ...type.subhead, color: colors.inkSoft, fontFamily: W['600'], marginTop: 6 },
  dockWrap: { position: 'absolute', left: 16, right: 16 },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: DOCK_HEIGHT,
    borderRadius: DOCK_HEIGHT / 2,
    paddingHorizontal: 8,
    backgroundColor: colors.surface,
    borderWidth: HAIRLINE,
    borderColor: colors.separator,
  },
  dockBtn: { flex: 1 },
})
