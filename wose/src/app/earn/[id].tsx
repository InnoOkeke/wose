import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useState } from 'react'
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, EmptyState, ErrorState, GUTTER, Group, GroupFooter, NavBar, Row, Segmented, Skeleton, TokenLogo } from '../../components/primitives'
import { TxReview, TxReviewPanel } from '../../components/TxReview'
import { api, EarnRow } from '../../lib/api'
import { amount as fmtAmount, compact } from '../../lib/format'
import { useAsync } from '../../lib/hooks'
import { Rpc, tokenBalance } from '../../lib/wallet'
import { colors, font, radius, type, W } from '../../theme'
import { formatError } from '../../utils/format-error'

const pct = (v: number | null, digits = 2) => (v === null ? '—' : `${v.toFixed(digits)}%`)

export default function EarnDetail() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { id } = useLocalSearchParams<{ id: string }>()
  const res = useAsync(() => api.earn().then((r) => r.rows.find((x) => x.id === id) ?? null), [id])
  const r = res.data

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title={r ? r.protocol : 'Earn'} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
        {res.error ? (
          <ErrorState message={res.error} onRetry={() => void res.reload()} />
        ) : !r ? (
          res.loading ? <Skeleton w="90%" h={200} r={14} style={{ margin: GUTTER }} /> : <EmptyState icon="alert-circle-outline" title="Pool not found" text="This pool is no longer listed." />
        ) : (
          <>
            <View style={styles.hero}>
              <TokenLogo uri={r.imageUrl} size={56} />
              <Text style={styles.apy}>{pct(r.apy)}</Text>
              <Text style={styles.sub}>
                APY on {r.symbol}
                {r.poolMeta ? ` · ${r.poolMeta}` : ''}
              </Text>
            </View>

            {r.venue === 'jupiter' || r.venue === 'kamino' ? <Position row={r} /> : null}
            {r.venue === 'swap' && r.mint ? (
              <View style={{ paddingHorizontal: GUTTER, marginBottom: 14 }}>
                <Button title={`Get ${r.symbol}`} icon="swap-horizontal-outline" onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: r.mint as string } })} />
                <Text style={styles.hint}>Staking here means swapping SOL for {r.symbol}, which keeps earning. Wose checks the swap before you sign.</Text>
              </View>
            ) : null}

            <Group>
              <Row title="Base rate" value={pct(r.apyBase)} />
              <Row divider title="Reward rate" value={pct(r.apyReward)} />
              <Row divider title="30 day average" value={pct(r.apyMean30d)} />
              <Row divider title="Change over 7 days" value={r.apyChange7d === null ? '—' : `${r.apyChange7d > 0 ? '+' : ''}${r.apyChange7d.toFixed(2)} pts`} />
            </Group>
            <GroupFooter text="Reward rates come from incentive tokens and can end without notice. The base rate is what the protocol itself pays." />

            <Group style={{ marginTop: 8 }}>
              <Row title="Total value locked" value={compact(r.tvlUsd)} />
              <Row divider title="Type" value={r.kind === 'lending' ? 'Lending' : 'Liquid staking'} />
              <Row divider title="Stablecoin" value={r.stablecoin ? 'Yes' : 'No'} />
            </Group>
            <GroupFooter text={r.kind === 'lending' ? 'Your deposit is lent to borrowers. Risks include bad debt, smart contract bugs and withdrawals being limited when most funds are borrowed.' : 'Your SOL is staked by the protocol and you receive a token that grows in value. Risks include smart contract bugs and the token trading below the value of the SOL behind it.'} />

            {r.protocolUrl ? (
              <View style={{ paddingHorizontal: GUTTER, marginTop: 18 }}>
                <Button title={`Open ${r.protocol}`} icon="open-outline" kind="tinted" onPress={() => void WebBrowser.openBrowserAsync(r.protocolUrl as string)} />
              </View>
            ) : null}
            <Text style={styles.attr}>Yields and TVL by DefiLlama · Prices and logos by CoinGecko</Text>
          </>
        )}
      </ScrollView>
    </View>
  )
}

type Mode = 'deposit' | 'withdraw'

// Deposit into, or withdraw everything from, a pool Wose can transact with. The exact transaction is simulated and
// reviewed before the wallet is asked to sign.
function Position({ row }: { row: EarnRow }) {
  const { account, connect, client } = useMobileWallet()
  const owner = account?.address
  const [mode, setMode] = useState<Mode>('deposit')
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [review, setReview] = useState<TxReview | null>(null)

  const bal = useAsync(
    async () => {
      const rpc = client.rpc as unknown as Rpc
      const [asset, receipt] = await Promise.all([tokenBalance(rpc, owner as never, row.mint as string), tokenBalance(rpc, owner as never, row.receiptMint as string)])
      return { asset, receipt }
    },
    [owner, client, row.mint, row.receiptMint],
    !!owner && !!row.mint && !!row.receiptMint,
  )
  const deposited = bal.data && row.assetPerReceipt !== null ? bal.data.receipt.amount * row.assetPerReceipt : null
  const hasPosition = !!bal.data && bal.data.receipt.raw > 0n

  async function start() {
    Keyboard.dismiss()
    setError(null)
    setBusy(true)
    try {
      const who = owner ?? (await connect()).address
      if (mode === 'deposit') {
        const out = await api.earnTx({ id: row.id, action: 'deposit', account: who, amount: value.trim() })
        if (out.kind !== 'transaction') throw new Error(out.message)
        setReview(out)
      } else {
        const receipt = bal.data?.receipt
        if (!receipt || receipt.raw === 0n) throw new Error('You have nothing deposited here.')
        const out = await api.earnTx({ id: row.id, action: 'withdraw', account: who, all: true, shares: receipt.raw.toString() })
        if (out.kind !== 'transaction') throw new Error(out.message)
        setReview(out)
      }
    } catch (e) {
      setError(formatError(e))
    } finally {
      setBusy(false)
    }
  }

  if (review) {
    return (
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{mode === 'deposit' ? `Deposit ${value} ${row.symbol}` : `Withdraw all ${row.symbol}`}</Text>
        <TxReviewPanel
          review={review}
          onCancel={() => setReview(null)}
          onDone={() => {
            setValue('')
            void bal.reload()
          }}
        />
      </View>
    )
  }

  const valid = mode === 'deposit' ? /^\d{1,18}(\.\d{1,12})?$/.test(value.trim()) && Number(value) > 0 : hasPosition
  return (
    <View style={styles.card}>
      <Segmented
        value={mode}
        onChange={(m) => {
          setMode(m)
          setError(null)
        }}
        options={[
          { key: 'deposit', label: 'Deposit' },
          { key: 'withdraw', label: 'Withdraw' },
        ]}
      />
      {owner ? (
        <View style={{ gap: 2, marginTop: 12 }}>
          <Text style={styles.cardLabel}>Your deposit</Text>
          <Text style={styles.cardValue}>{bal.error ? 'Could not load' : deposited === null ? (bal.loading ? '…' : '—') : `${fmtAmount(deposited)} ${row.symbol}`}</Text>
        </View>
      ) : null}
      {mode === 'deposit' ? (
        <>
          <View style={styles.field}>
            <TextInput
              value={value}
              onChangeText={setValue}
              placeholder={`Amount of ${row.symbol}`}
              placeholderTextColor={colors.inkFaint}
              keyboardType="decimal-pad"
              style={styles.input}
            />
            {bal.data ? (
              <Pressable hitSlop={8} onPress={() => setValue(String(bal.data!.asset.amount))} style={styles.max}>
                <Text style={styles.maxText}>Max</Text>
              </Pressable>
            ) : null}
          </View>
          {bal.data ? <Text style={styles.hint}>Wallet balance: {fmtAmount(bal.data.asset.amount)} {row.symbol}</Text> : null}
        </>
      ) : (
        <Text style={styles.hint}>{hasPosition ? 'Withdraws your whole deposit and its earnings back to your wallet.' : owner ? 'You have nothing deposited here.' : 'Connect your wallet to see your deposit.'}</Text>
      )}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!owner ? (
        <Button
          title="Connect wallet"
          busy={busy}
          onPress={async () => {
            setError(null)
            setBusy(true)
            try {
              await connect()
            } catch (e) {
              setError(formatError(e))
            } finally {
              setBusy(false)
            }
          }}
          style={{ marginTop: 12 }}
        />
      ) : (
        <Button
          title={mode === 'deposit' ? 'Review deposit' : 'Review withdrawal'}
          busy={busy}
          disabled={!valid}
          onPress={() => void start()}
          style={{ marginTop: 12 }}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingVertical: 22, gap: 6 },
  apy: { fontSize: 44, fontFamily: font.displayHeavy, color: colors.up, marginTop: 6 },
  sub: { ...type.subhead, color: colors.inkSoft },
  attr: { ...type.footnote, color: colors.inkFaint, textAlign: 'center', marginTop: 16 },
  card: { marginHorizontal: GUTTER, marginBottom: 14, padding: GUTTER, borderRadius: radius.xl, backgroundColor: colors.surface },
  cardTitle: { ...type.title3, color: colors.ink, marginBottom: 12 },
  cardLabel: { ...type.footnote, color: colors.inkSoft },
  cardValue: { ...type.title3, color: colors.ink },
  field: { flexDirection: 'row', alignItems: 'center', marginTop: 12, height: 48, borderRadius: radius.md, backgroundColor: colors.fill, paddingLeft: 14, paddingRight: 8 },
  input: { flex: 1, ...type.body, color: colors.ink, paddingVertical: 0 },
  max: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.bg },
  maxText: { ...type.footnote, fontFamily: W['600'], color: colors.accent },
  hint: { ...type.footnote, color: colors.inkSoft, marginTop: 8 },
  error: { ...type.footnote, color: colors.down, marginTop: 8 },
})
