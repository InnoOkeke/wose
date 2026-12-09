import { Ionicons } from '@expo/vector-icons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { ReactNode, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { api } from '../lib/api'
import { amount, pct, shortAddress, usd } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { signed } from '../lib/movers'
import { summarize, useHoldings, useHealth } from '../lib/portfolio'
import { colors, font, radius, type, W } from '../theme'
import { formatError } from '../utils/format-error'
import { Button, GUTTER, HAIRLINE, Skeleton, Tap } from './primitives'

// Discover hero. Without a wallet it asks to connect; with one it shows today's report.
export function WalletToday() {
  const { account } = useMobileWallet()
  return <View style={styles.card}>{account ? <Report address={account.address} label={account.label ?? null} /> : <Connect />}</View>
}

function Connect() {
  const { connect } = useMobileWallet()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return (
    <View style={styles.pad}>
      <View style={styles.connectHead}>
        <View style={styles.icon}>
          <Ionicons name="wallet-outline" size={22} color={colors.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Your wallet today</Text>
          <Text style={styles.sub}>Connect to see your balance, what moved, profit and loss, and security issues.</Text>
        </View>
      </View>
      <Button
        title="Connect wallet"
        icon="link-outline"
        busy={busy}
        style={{ marginTop: 16 }}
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
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  )
}

function Line({ icon, label, children, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; children: ReactNode; onPress: () => void }) {
  return (
    <Tap onPress={onPress} style={styles.line}>
      <Ionicons name={icon} size={16} color={colors.inkSoft} />
      <Text style={styles.lineLabel}>{label}</Text>
      <View style={styles.lineValue}>{children}</View>
      <Ionicons name="chevron-forward" size={14} color={colors.silver} />
    </Tap>
  )
}

function Report({ address, label }: { address: string; label: string | null }) {
  const router = useRouter()
  const holdings = useHoldings()
  const health = useHealth()
  const pnl = useAsync(() => api.pnl(address), [address])
  const s = holdings.data ? summarize(holdings.data) : null
  const up = s?.moved.find((m) => m.contributionUsd > 0.005) ?? null
  const down = s?.moved.find((m) => m.contributionUsd < -0.005) ?? null
  const h = health.data
  const issues = h ? [h.counts.approvals ? `${h.counts.approvals} approval${h.counts.approvals > 1 ? 's' : ''}` : null, h.counts.risky ? `${h.counts.risky} risky` : null, h.counts.frozen ? `${h.counts.frozen} frozen` : null].filter(Boolean) : []
  const wallet = () => router.navigate('/wallet')

  return (
    <View>
      <Tap onPress={wallet} style={styles.pad}>
        <View style={styles.headRow}>
          <Text style={styles.eyebrow}>Your wallet today</Text>
          <View style={styles.addr}>
            <View style={styles.dot} />
            <Text style={styles.addrText}>{label ?? shortAddress(address, 4)}</Text>
          </View>
        </View>
        {holdings.error ? (
          <Text style={styles.error}>{holdings.error}</Text>
        ) : s ? (
          <>
            <Text style={styles.total}>{usd(s.total)}</Text>
            {s.change !== null && s.changeUsd !== null ? (
              <Text style={[styles.change, { color: s.change >= 0 ? colors.up : colors.down }]}>
                {signed(s.changeUsd)} ({pct(s.change)})
              </Text>
            ) : null}
          </>
        ) : (
          <View style={{ gap: 8, marginTop: 10 }}>
            <Skeleton w={170} h={34} />
            <Skeleton w={110} h={14} />
          </View>
        )}
      </Tap>

      {up || down ? (
        <Line icon="swap-vertical-outline" label="What moved" onPress={wallet}>
          {up ? <Text style={[styles.value, { color: colors.up }]}>{up.symbol} {signed(up.contributionUsd)}</Text> : null}
          {down ? <Text style={[styles.value, { color: colors.down }]}>{down.symbol} {signed(down.contributionUsd)}</Text> : null}
        </Line>
      ) : null}

      <Line icon="trending-up-outline" label="Profit and loss" onPress={wallet}>
        {pnl.loading ? (
          <Skeleton w={90} h={12} />
        ) : pnl.error ? (
          <Text style={styles.valueSoft}>Unavailable</Text>
        ) : pnl.data && pnl.data.tokensTraded ? (
          <Text style={styles.value}>
            <Text style={{ color: (pnl.data.unrealizedUsd ?? 0) >= 0 ? colors.up : colors.down }}>
              {pnl.data.unrealizedUsd === null ? '—' : signed(pnl.data.unrealizedUsd)}
            </Text>
            <Text style={styles.valueSoft}> open · </Text>
            <Text style={{ color: (pnl.data.realizedUsd ?? 0) >= 0 ? colors.up : colors.down }}>
              {pnl.data.realizedUsd === null ? '—' : signed(pnl.data.realizedUsd)}
            </Text>
            <Text style={styles.valueSoft}> sold</Text>
          </Text>
        ) : (
          <Text style={styles.valueSoft}>No trades yet</Text>
        )}
      </Line>

      <Line icon="shield-checkmark-outline" label="Security" onPress={() => router.push('/health')}>
        {health.loading ? (
          <Skeleton w={90} h={12} />
        ) : health.error ? (
          <Text style={styles.valueSoft}>Scan failed</Text>
        ) : h ? (
          <Text style={[styles.value, { color: issues.length ? colors.down : colors.up }]}>
            {issues.length ? issues.join(' · ') : 'No issues'}
            {h.reclaimSol > 0 ? <Text style={styles.valueSoft}> · {amount(h.reclaimSol, 4)} SOL to reclaim</Text> : null}
          </Text>
        ) : null}
      </Line>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { marginHorizontal: GUTTER, marginTop: 16, backgroundColor: colors.surface, borderRadius: radius.xl, overflow: 'hidden' },
  pad: { padding: GUTTER + 2 },
  connectHead: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  title: { ...type.headline, color: colors.ink },
  sub: { ...type.footnote, color: colors.inkSoft, marginTop: 3, lineHeight: 18 },
  error: { ...type.footnote, color: colors.down, marginTop: 10 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { ...type.footnote, color: colors.inkSoft, fontFamily: W['600'] },
  addr: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.fill, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.up },
  addrText: { ...type.caption, color: colors.inkSoft, fontFamily: W['600'] },
  total: { fontSize: 38, fontFamily: font.display, letterSpacing: -1.2, color: colors.ink, marginTop: 8, fontVariant: ['tabular-nums'] },
  change: { ...type.subhead, fontFamily: W['600'], marginTop: 2, fontVariant: ['tabular-nums'] },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: GUTTER + 2, paddingVertical: 13, borderTopWidth: HAIRLINE, borderTopColor: colors.separator },
  lineLabel: { ...type.subhead, color: colors.ink },
  lineValue: { flex: 1, alignItems: 'flex-end', gap: 2 },
  value: { ...type.footnote, fontFamily: W['600'], color: colors.ink, textAlign: 'right', fontVariant: ['tabular-nums'] },
  valueSoft: { ...type.footnote, color: colors.inkSoft, fontFamily: W['400'] },
})
