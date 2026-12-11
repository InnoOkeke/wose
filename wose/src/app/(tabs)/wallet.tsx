import { Ionicons } from '@expo/vector-icons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  Attribution,
  Button,
  ErrorState,
  GUTTER,
  Group,
  GroupFooter,
  GroupHeader,
  IconButton,
  IconName,
  LargeHeader,
  Row,
  RowSkeleton,
  Tap,
} from '../../components/primitives'
import { TokenRow } from '../../components/rows'
import { SeekerCard } from '../../components/SeekerCard'
import { api } from '../../lib/api'
import { signed, summary } from '../../lib/movers'
import { summarize, useHoldings } from '../../lib/portfolio'
import { useSkrDomain } from '../../lib/seeker'
import { amount, pct, price, shortAddress, usd } from '../../lib/format'
import { useAsync } from '../../lib/hooks'
import { allocation, colors, type, dockSpace, font, W } from '../../theme'
import { formatError } from '../../utils/format-error'


function Onboarding() {
  const insets = useSafeAreaInsets()
  const { connect } = useMobileWallet()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const features: [IconName, string, string][] = [
    ['shield-checkmark-outline', 'Check before you buy', 'Eight safety checks on every token, from CoinGecko onchain data.'],
    ['swap-horizontal-outline', 'Swap in one tap', 'Best route across Solana DEXs via Jupiter, signed in your wallet.'],
    ['pie-chart-outline', 'Track your holdings', 'Live value and 24h change for everything you hold.'],
  ]
  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: dockSpace(insets.bottom) }}>
      <LargeHeader top={insets.top} title="Wallet" />
      <View style={styles.onbHero}>
        <View style={styles.onbIcon}>
          <Ionicons name="wallet-outline" size={34} color={colors.accent} />
        </View>
        <Text style={styles.onbTitle}>Connect a wallet</Text>
        <Text style={styles.onbText}>See your holdings and trade with a safety check on every token.</Text>
      </View>
      <Group>
        {features.map(([icon, title, text], i) => (
          <Row key={title} divider={i > 0} icon={icon} title={title} subtitle={text} />
        ))}
      </Group>
      <View style={{ paddingHorizontal: GUTTER, marginTop: 24 }}>
        <Button
          title="Connect wallet"
          busy={busy}
          onPress={async () => {
            setBusy(true)
            setError(null)
            try {
              await connect()
            } catch (e) {
              setError(formatError(e))
            } finally {
              setBusy(false)
            }
          }}
        />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <GroupFooter text="Works with Seeker, Phantom, Solflare, Jupiter and any Mobile Wallet Adapter wallet." />
    </ScrollView>
  )
}

function Action({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Tap onPress={onPress} style={styles.action}>
      <View style={styles.actionIcon}>
        <Ionicons name={icon} size={21} color={colors.accent} />
      </View>
      <Text style={styles.actionText}>{label}</Text>
    </Tap>
  )
}

export default function Wallet() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account, disconnect } = useMobileWallet()
  const [copied, setCopied] = useState(false)
  const owner = account?.address

  const data = useHoldings()
  const skrDomain = useSkrDomain(owner)

  const pnl = useAsync(() => api.pnl(owner as string), [owner], !!owner)

  if (!account) return <Onboarding />

  const { priced, unpriced, total, change, changeUsd, moved } = summarize(data.data ?? [])

  const story = summary(moved, changeUsd, change)
  const pnlByMint = new Map((pnl.data?.tokens ?? []).map((t) => [t.address, t]))
  const open = priced.map((h) => ({ h, p: pnlByMint.get(h.mint) })).filter((x) => x.p && x.p.unrealizedUsd !== null)
  const top = priced.slice(0, 5)
  const rest = priced.slice(5).reduce((s, h) => s + (h.value as number), 0)

  return (
    <ScrollView
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingBottom: dockSpace(insets.bottom) }}
      refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={() => { void data.refresh(); void pnl.refresh() }} tintColor={colors.inkSoft} colors={[colors.accent]} />}
    >
      <LargeHeader top={insets.top} title="Wallet" right={<IconButton icon="log-out-outline" onPress={() => void disconnect()} />} />

      <View style={styles.balance}>
        <Tap
          onPress={() => {
            void Clipboard.setStringAsync(account.address)
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
          style={styles.addr}
        >
          <View style={styles.addrDot} />
          <Text style={styles.addrText}>
            {skrDomain ? `${skrDomain} · ${shortAddress(account.address, 4)}` : (account.label ?? shortAddress(account.address, 5))}
          </Text>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={13} color={colors.inkSoft} />
        </Tap>
        <Text style={styles.total}>{data.data ? usd(total) : ' '}</Text>
        {change !== null && changeUsd !== null ? (
          <Text style={[styles.change, { color: change >= 0 ? colors.up : colors.down }]}>
            {changeUsd >= 0 ? '+' : '−'}
            {usd(Math.abs(changeUsd))} ({pct(change)}) <Text style={styles.changeLabel}>Today</Text>
          </Text>
        ) : null}
        {total > 0 ? (
          <View style={styles.alloc}>
            {top.map((h, i) => (
              <View key={h.mint} style={{ flex: (h.value as number) / total, backgroundColor: allocation[i] }} />
            ))}
            {rest > 0 ? <View style={{ flex: rest / total, backgroundColor: allocation[5] }} /> : null}
          </View>
        ) : null}
      </View>

      <View style={styles.actions}>
        <Action icon="scan-outline" label="Pay" onPress={() => router.push('/scan')} />
        <Action icon="qr-code-outline" label="Receive" onPress={() => router.push('/receive')} />
        <Action icon="shield-checkmark-outline" label="Security" onPress={() => router.push('/health')} />
        <Action icon="open-outline" label="Explorer" onPress={() => void WebBrowser.openBrowserAsync(`https://solscan.io/account/${account.address}`)} />
      </View>

      {story ? (
        <>
          <GroupHeader title="Today" />
          <Group>
            <Text style={styles.story}>{story}</Text>
            {moved.slice(0, 3).map((m) => (
              <Row
                key={m.mint}
                divider
                title={m.symbol}
                subtitle={`${pct(m.changePct)} in 24h`}
                value={signed(m.contributionUsd)}
                valueColor={m.contributionUsd >= 0 ? colors.up : colors.down}
                chevron
                onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: m.mint } })}
              />
            ))}
          </Group>
          <GroupFooter text="Each holding's share of today's change, from its live value and CoinGecko's 24h change." />
        </>
      ) : null}

      <GroupHeader title="Profit and loss" />
      {pnl.loading ? (
        <RowSkeleton first last />
      ) : pnl.error ? (
        <GroupFooter text={`Profit and loss unavailable: ${pnl.error}`} />
      ) : pnl.data && !pnl.data.tokensTraded ? (
        <GroupFooter text="CoinGecko has no recorded trades for this wallet on Solana yet. Profit and loss appears after your first swap." />
      ) : pnl.data ? (
        <>
          <Group>
            <Row
              title="Unrealized"
              subtitle="On what you hold now"
              value={pnl.data.unrealizedUsd === null ? null : signed(pnl.data.unrealizedUsd)}
              valueColor={pnl.data.unrealizedUsd === null ? undefined : pnl.data.unrealizedUsd >= 0 ? colors.up : colors.down}
            />
            <Row
              divider
              title="Realized"
              subtitle="From everything you've sold"
              value={pnl.data.realizedUsd === null ? null : signed(pnl.data.realizedUsd)}
              valueColor={pnl.data.realizedUsd === null ? undefined : pnl.data.realizedUsd >= 0 ? colors.up : colors.down}
            />
            {open.slice(0, 5).map(({ h, p }) => (
              <Row
                key={h.mint}
                divider
                title={h.info?.symbol ?? shortAddress(h.mint)}
                subtitle={p?.avgBuyUsd ? `Avg buy ${price(p.avgBuyUsd)}` : null}
                value={signed(p?.unrealizedUsd as number)}
                valueColor={(p?.unrealizedUsd as number) >= 0 ? colors.up : colors.down}
                chevron
                onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: h.mint } })}
              />
            ))}
          </Group>
          <GroupFooter text={`All-time, from ${pnl.data.tokensTraded ?? 0} tokens this wallet traded on Solana. Calculated by CoinGecko.`} />
        </>
      ) : null}

      <SeekerCard holdings={data.data} />

      <Group style={{ marginTop: 22 }}>
        <Row
          icon="shield-checkmark-outline"
          title="Wallet security"
          subtitle="Check approvals, risky tokens and SOL you can reclaim"
          chevron
          onPress={() => router.push('/health')}
        />
        <Row
          divider
          icon="sparkles-outline"
          title="Sweep dust & unlock rent"
          subtitle="Swap leftover small tokens to SOL and close emptied accounts"
          chevron
          onPress={() => router.push('/sweep')}
        />
        <Row
          divider
          icon="notifications-outline"
          title="Holdings watchdog"
          subtitle="Auto-alert on 24h crashes or pool liquidity drains"
          chevron
          onPress={() => router.push('/alerts')}
        />
      </Group>

      <GroupHeader title="Assets" />
      {data.loading ? (
        [0, 1, 2, 3].map((i) => <RowSkeleton key={i} first={i === 0} last={i === 3} />)
      ) : data.error ? (
        <ErrorState message={data.error} onRetry={() => void data.reload()} />
      ) : priced.length ? (
        priced.map((h, i) => (
          <TokenRow
            key={h.mint}
            first={i === 0}
            last={i === priced.length - 1}
            symbol={h.info?.symbol ?? shortAddress(h.mint)}
            name={h.info?.name ?? null}
            imageUrl={h.info?.imageUrl ?? null}
            priceUsd={h.value}
            change={h.change}
            meta={`${amount(h.amount)} ${h.info?.symbol ?? ''}${total > 0 ? ` · ${(((h.value as number) / total) * 100).toFixed(1)}%` : ''}`}
            onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: h.mint } })}
          />
        ))
      ) : (
        <GroupFooter text="No priced assets in this wallet." />
      )}

      {unpriced.length ? (
        <>
          <GroupHeader title="Not priced by CoinGecko" />
          {unpriced.map((h, i) => (
            <TokenRow
              key={h.mint}
              first={i === 0}
              last={i === unpriced.length - 1}
              symbol={h.info?.symbol ?? shortAddress(h.mint)}
              name={h.info?.name ?? null}
              imageUrl={h.info?.imageUrl ?? null}
              priceUsd={null}
              change={null}
              meta={`${amount(h.amount)} · ${shortAddress(h.mint)}`}
              onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: h.mint } })}
            />
          ))}
        </>
      ) : null}
      {data.data ? <Attribution /> : null}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  onbHero: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 12, paddingBottom: 24 },
  onbIcon: { width: 76, height: 76, borderRadius: 38, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  onbTitle: { ...type.title2, color: colors.ink, marginTop: 16 },
  onbText: { ...type.subhead, color: colors.inkSoft, textAlign: 'center', marginTop: 6, lineHeight: 20 },
  error: { ...type.footnote, color: colors.down, textAlign: 'center', marginTop: 12, paddingHorizontal: GUTTER },
  balance: { paddingHorizontal: GUTTER, paddingTop: 4 },
  addr: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.fill, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  addrDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.up },
  story: { ...type.body, color: colors.ink, padding: GUTTER, lineHeight: 23 },
  addrText: { ...type.caption, color: colors.inkSoft, fontFamily: W['600'] },
  total: { fontSize: 44, fontFamily: font.display, letterSpacing: -1.4, color: colors.ink, marginTop: 14, fontVariant: ['tabular-nums'] },
  change: { ...type.subhead, fontFamily: W['600'], marginTop: 2, fontVariant: ['tabular-nums'] },
  changeLabel: { color: colors.inkFaint, fontFamily: W['400'] },
  alloc: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 18, gap: 2 },
  actions: { flexDirection: 'row', justifyContent: 'space-evenly', marginTop: 22 },
  action: { alignItems: 'center', gap: 6, width: 76 },
  actionIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  actionText: { ...type.caption, color: colors.ink, fontFamily: W['600'] },
})
