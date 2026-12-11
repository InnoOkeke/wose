import { Ionicons } from '@expo/vector-icons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { GUARD } from '../components/guard'
import {
  Attribution,
  Button,
  EmptyState,
  ErrorState,
  GUTTER,
  Group,
  GroupFooter,
  GroupHeader,
  HAIRLINE,
  NavBar,
  Row,
  Separator,
  Skeleton,
  TokenLogo,
} from '../components/primitives'
import { HealthAccount, IssueKind, WalletHealth } from '../lib/api'
import { amount, shortAddress } from '../lib/format'
import { CLOSE_BATCH, closeInstruction, revokeInstruction } from '../lib/tokenActions'
import { useHealth } from '../lib/portfolio'
import { colors, type, font, W } from '../theme'
import { formatError } from '../utils/format-error'

const STATUS = {
  ok: { title: 'Your wallet looks healthy', text: 'No approvals or risky tokens found.', level: 'ok' as const },
  warn: { title: 'A few things to review', text: 'Nothing urgent, but some tokens need your attention.', level: 'warn' as const },
  danger: { title: 'Action recommended', text: 'Wose found approvals or tokens that put your funds at risk.', level: 'danger' as const },
}


function accountsOf(h: WalletHealth, kind: IssueKind): HealthAccount[] {
  const ids = new Set(h.issues.filter((i) => i.kind === kind).map((i) => i.account))
  return h.accounts.filter((a) => ids.has(a.account))
}

function TokenLine({
  a,
  subtitle,
  subtitleColor,
  right,
  onPress,
  divider,
}: {
  a: HealthAccount
  subtitle: string
  subtitleColor?: string
  right?: React.ReactNode
  onPress?: () => void
  divider?: boolean
}) {
  return (
    <View>
      {divider ? <Separator inset={GUTTER + 48} /> : null}
      <View style={styles.line}>
        <TokenLogo uri={a.imageUrl} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.lineTitle} numberOfLines={1} onPress={onPress}>
            {a.symbol ?? shortAddress(a.mint)}
            <Text style={styles.lineAmount}>  {amount(a.amount)}</Text>
          </Text>
          <Text style={[styles.lineSub, subtitleColor ? { color: subtitleColor } : null]} numberOfLines={2}>
            {subtitle}
          </Text>
        </View>
        {right}
      </View>
    </View>
  )
}

export default function HealthScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account, sendTransactions } = useMobileWallet()
  const health = useHealth()
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [showUnlisted, setShowUnlisted] = useState(false)

  const h = health.data
  const groups = useMemo(
    () =>
      h
        ? {
            approvals: accountsOf(h, 'approval'),
            risky: accountsOf(h, 'risky'),
            frozen: accountsOf(h, 'frozen'),
            unlisted: accountsOf(h, 'unlisted'),
            empty: accountsOf(h, 'empty'),
          }
        : null,
    [h],
  )

  async function run(key: string, label: string, action: () => Promise<void>) {
    setBusy(key)
    setActionError(null)
    setDone(null)
    try {
      await action()
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setDone(label)
      await health.refresh()
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      setActionError(formatError(e))
    } finally {
      setBusy(null)
    }
  }

  const revoke = (a: HealthAccount) =>
    run(`revoke-${a.account}`, `Approval removed for ${a.symbol ?? shortAddress(a.mint)}.`, async () => {
      if (!account) throw new Error('Connect your wallet first.')
      await sendTransactions([revokeInstruction(a.program, a.account, account.address)])
    })

  const reclaim = (list: HealthAccount[]) =>
    run('reclaim', 'Empty accounts closed. The rent is back in your wallet.', async () => {
      if (!account) throw new Error('Connect your wallet first.')
      for (let i = 0; i < list.length; i += CLOSE_BATCH) {
        await sendTransactions(list.slice(i, i + CLOSE_BATCH).map((a) => closeInstruction(a.program, a.account, account.address)))
      }
    })

  const open = (mint: string) => router.push({ pathname: '/token/[mint]', params: { mint } })

  if (!account) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <NavBar top={insets.top} title="Wallet security" onBack={() => router.back()} />
        <EmptyState icon="wallet-outline" title="Connect a wallet" text="Connect your wallet on the Wallet tab to scan it." />
      </View>
    )
  }

  const status = h ? STATUS[h.status] : null
  const g = status ? GUARD[status.level] : null
  const txCount = groups ? Math.ceil(groups.empty.length / CLOSE_BATCH) : 0

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title="Wallet security" onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
        refreshControl={<RefreshControl refreshing={health.refreshing} onRefresh={() => void health.refresh()} tintColor={colors.inkSoft} colors={[colors.accent]} />}
      >
        {health.loading ? (
          <View style={{ padding: GUTTER, gap: 12 }}>
            <Skeleton w="70%" h={22} />
            <Skeleton w="90%" h={14} />
            <Skeleton w="100%" h={90} r={16} style={{ marginTop: 8 }} />
            <Skeleton w="100%" h={160} r={16} />
            <Text style={styles.scanning}>Reading every token account in your wallet…</Text>
          </View>
        ) : health.error ? (
          <ErrorState message={health.error} onRetry={() => void health.reload()} />
        ) : h && groups && status && g ? (
          <>
            <View style={styles.hero}>
              <View style={[styles.heroIcon, { backgroundColor: g.soft }]}>
                <Ionicons name={h.status === 'ok' ? 'shield-checkmark' : g.icon} size={30} color={g.color} />
              </View>
              <Text style={styles.heroTitle}>{status.title}</Text>
              <Text style={styles.heroText}>{status.text}</Text>
            </View>

            <Group style={styles.counts}>
              {(
                [
                  ['Approvals', h.counts.approvals, h.counts.approvals ? colors.down : colors.ink],
                  ['Risky', h.counts.risky, h.counts.risky ? colors.down : colors.ink],
                  ['Frozen', h.counts.frozen, h.counts.frozen ? colors.warn : colors.ink],
                  ['Empty', h.counts.empty, colors.ink],
                ] as const
              ).map(([label, n, color], i) => (
                <View key={label} style={[styles.count, i > 0 && styles.countBorder]}>
                  <Text style={[styles.countNum, { color }]}>{n}</Text>
                  <Text style={styles.countLabel}>{label}</Text>
                </View>
              ))}
            </Group>
            <GroupFooter text={`Scanned ${h.counts.accounts} token accounts on Solana.`} />

            {done ? (
              <View style={[styles.note, { backgroundColor: colors.upSoft }]}>
                <Ionicons name="checkmark-circle" size={18} color={colors.up} />
                <Text style={[styles.noteText, { color: colors.up }]}>{done}</Text>
              </View>
            ) : null}
            {actionError ? (
              <View style={[styles.note, { backgroundColor: colors.downSoft }]}>
                <Ionicons name="alert-circle" size={18} color={colors.down} />
                <Text style={[styles.noteText, { color: colors.down }]}>{actionError}</Text>
              </View>
            ) : null}

            <GroupHeader title="Approvals" />
            {groups.approvals.length ? (
              <Group>
                {groups.approvals.map((a, i) => (
                  <TokenLine
                    key={a.account}
                    a={a}
                    divider={i > 0}
                    subtitle={`${shortAddress(a.delegate ?? '', 5)} can move ${a.delegatedAmount !== null ? amount(a.delegatedAmount) : 'your'} ${a.symbol ?? 'tokens'}`}
                    subtitleColor={colors.down}
                    right={
                      <Button
                        title="Revoke"
                        kind="tinted"
                        busy={busy === `revoke-${a.account}`}
                        disabled={!!busy}
                        style={styles.smallBtn}
                        onPress={() => void revoke(a)}
                      />
                    }
                  />
                ))}
              </Group>
            ) : (
              <GroupFooter text="No approvals. Nobody else can move tokens out of your wallet." />
            )}

            {groups.risky.length ? (
              <>
                <GroupHeader title="Risky tokens" />
                <Group>
                  {groups.risky.map((a, i) => (
                    <TokenLine
                      key={a.account}
                      a={a}
                      divider={i > 0}
                      subtitle={a.risks.map((r) => r.title).join(' · ')}
                      subtitleColor={a.risks.some((r) => r.level !== 'warn') ? colors.down : colors.warn}
                      onPress={() => open(a.mint)}
                      right={<Ionicons name="chevron-forward" size={16} color={colors.silver} onPress={() => open(a.mint)} />}
                    />
                  ))}
                </Group>
                <GroupFooter text="These tokens have contract rules that let someone freeze, move or tax your balance." />
              </>
            ) : null}

            {groups.frozen.length ? (
              <>
                <GroupHeader title="Frozen" />
                <Group>
                  {groups.frozen.map((a, i) => (
                    <TokenLine key={a.account} a={a} divider={i > 0} subtitle="This account is frozen. You can't move these tokens." subtitleColor={colors.warn} />
                  ))}
                </Group>
              </>
            ) : null}

            <GroupHeader title="Reclaim SOL" />
            {groups.empty.length ? (
              <>
                <Group>
                  <View style={styles.reclaim}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.reclaimNum}>{amount(h.reclaimSol, 4)} SOL</Text>
                      <Text style={styles.lineSub}>
                        Locked as rent in {groups.empty.length} empty token account{groups.empty.length > 1 ? 's' : ''}
                      </Text>
                    </View>
                    <Button title="Reclaim" busy={busy === 'reclaim'} disabled={!!busy} style={styles.smallBtn} onPress={() => void reclaim(groups.empty)} />
                  </View>
                </Group>
                <GroupFooter
                  text={`Closes empty accounts and returns their rent to you. Needs ${txCount} wallet approval${txCount > 1 ? 's' : ''}.`}
                />
              </>
            ) : (
              <GroupFooter text="No empty token accounts holding rent." />
            )}

            <Group style={{ marginTop: 14 }}>
              <Row
                icon="sparkles-outline"
                title="Sweep dust & unlock more rent"
                subtitle="Swap tiny leftover balances to SOL so their accounts can be closed too"
                chevron
                onPress={() => router.push('/sweep')}
              />
            </Group>

            {groups.unlisted.length ? (
              <>
                <GroupHeader
                  title={`Unlisted tokens · ${groups.unlisted.length}`}
                  action={showUnlisted ? 'Hide' : 'Show'}
                  onAction={() => setShowUnlisted(!showUnlisted)}
                />
                {showUnlisted ? (
                  <Group>
                    {groups.unlisted.slice(0, 50).map((a, i) => (
                      <TokenLine key={a.account} a={a} divider={i > 0} subtitle="Not listed or priced by CoinGecko" onPress={() => open(a.mint)} />
                    ))}
                  </Group>
                ) : null}
                <GroupFooter text="Often airdropped spam. Don't interact with links or sites these tokens point you to." />
              </>
            ) : null}

            <Attribution />
          </>
        ) : null}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  scanning: { ...type.footnote, color: colors.inkSoft, textAlign: 'center', marginTop: 8 },
  hero: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 8, paddingBottom: 18 },
  heroIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { ...type.title2, color: colors.ink, marginTop: 12, textAlign: 'center' },
  heroText: { ...type.subhead, color: colors.inkSoft, marginTop: 4, textAlign: 'center' },
  counts: { flexDirection: 'row', paddingVertical: 12 },
  count: { flex: 1, alignItems: 'center' },
  countBorder: { borderLeftWidth: HAIRLINE, borderLeftColor: colors.separator },
  countNum: { fontSize: 22, fontFamily: W['700'], fontVariant: ['tabular-nums'] },
  countLabel: { ...type.caption, color: colors.inkSoft, marginTop: 2 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: GUTTER, marginTop: 16, padding: 12, borderRadius: 12 },
  noteText: { ...type.subhead, fontFamily: W['600'], flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 11 },
  lineTitle: { ...type.headline, color: colors.ink },
  lineAmount: { ...type.footnote, color: colors.inkFaint, fontFamily: W['400'] },
  lineSub: { ...type.footnote, color: colors.inkSoft, marginTop: 2, lineHeight: 18 },
  smallBtn: { minWidth: 96 },
  reclaim: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: GUTTER },
  reclaimNum: { ...type.title3, color: colors.ink, fontVariant: ['tabular-nums'] },
})
