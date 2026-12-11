import { Ionicons } from '@expo/vector-icons'
import { getTransactionDecoder, getTransactionEncoder } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { useMemo, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { fromByteArray, toByteArray } from 'react-native-quick-base64'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  Attribution,
  Button,
  EmptyState,
  ErrorState,
  GUTTER,
  Group,
  GroupFooter,
  GroupHeader,
  NavBar,
  RowSkeleton,
  Segmented,
  Separator,
  Tap,
  TokenLogo,
} from '../components/primitives'
import { api, tokensBatched, TokenInfo } from '../lib/api'
import { SOL_DECIMALS, SOL_MINT, USDC_MINT } from '../lib/config'
import { amount, shortAddress, usd } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { CLOSE_BATCH, closeInstruction } from '../lib/tokenActions'
import { scanInputs } from '../lib/wallet'
import { colors, font, radius, type, W } from '../theme'
import { formatError } from '../utils/format-error'

const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
const SKIP_MINTS = new Set([SOL_MINT, USDC_MINT, USDT_MINT])
const MAX_SWEEP_BATCH = 5

type Threshold = '1' | '5' | '10'

interface RawAccountInfo {
  mint: string
  state?: string
  tokenAmount: { amount: string; decimals: number }
}

interface AccountItem {
  pubkey: string
  program: string
  mint: string
  raw: string
  amount: number
  decimals: number
  rentSol: number
  frozen: boolean
  info: TokenInfo | null
  valueUsd: number | null
}

export default function SweepScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account, client, signTransactions, sendTransactions } = useMobileWallet()
  const [threshold, setThreshold] = useState<Threshold>('5')
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [phase, setPhase] = useState<'idle' | 'quoting' | 'signing' | 'sending' | 'closing'>('idle')
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const scan = useAsync(
    async () => {
      if (!account) return null
      const [{ accounts }, sol] = await Promise.all([scanInputs(client.rpc, account.address), api.sol()])
      const nonEmptyMints = [
        ...new Set(
          accounts
            .map((a) => a.info as RawAccountInfo)
            .filter((i) => BigInt(i.tokenAmount.amount) > 0n && !SKIP_MINTS.has(i.mint))
            .map((i) => i.mint),
        ),
      ]
      const infos = nonEmptyMints.length ? await tokensBatched(nonEmptyMints) : new Map<string, TokenInfo>()
      const items: AccountItem[] = accounts.map((a) => {
        const parsed = a.info as RawAccountInfo
        const raw = parsed.tokenAmount.amount
        const decimals = parsed.tokenAmount.decimals
        const amt = Number(BigInt(raw)) / 10 ** decimals
        const info = infos.get(parsed.mint) ?? null
        const p = info?.priceUsd ? Number(info.priceUsd) : null
        return {
          pubkey: a.pubkey,
          program: a.program,
          mint: parsed.mint,
          raw,
          amount: amt,
          decimals,
          rentSol: a.lamports / 10 ** SOL_DECIMALS,
          frozen: parsed.state === 'frozen',
          info,
          valueUsd: p !== null && amt > 0 ? amt * p : null,
        }
      })
      return { items, solUsd: sol.priceUsd }
    },
    [account?.address, client],
    !!account,
  )

  const maxUsd = Number(threshold)
  const { dust, empty } = useMemo(() => {
    const items = scan.data?.items ?? []
    const d = items
      .filter((i) => !i.frozen && !SKIP_MINTS.has(i.mint) && BigInt(i.raw) > 0n && i.valueUsd !== null && i.valueUsd > 0 && i.valueUsd < maxUsd)
      .sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0))
    const e = items.filter((i) => !i.frozen && BigInt(i.raw) === 0n)
    return { dust: d, empty: e }
  }, [scan.data, maxUsd])

  const selected = useMemo(() => dust.filter((d) => !excluded.has(d.pubkey)), [dust, excluded])
  const batch = selected.slice(0, MAX_SWEEP_BATCH)
  const selectedUsd = selected.reduce((s, d) => s + (d.valueUsd ?? 0), 0)
  const selectedRentSol = selected.reduce((s, d) => s + d.rentSol, 0)
  const emptyRentSol = empty.reduce((s, e) => s + e.rentSol, 0)
  const solUsd = scan.data?.solUsd ?? null

  function toggle(pubkey: string) {
    void Haptics.selectionAsync()
    setExcluded((prev) => {
      const next = new Set(prev)
      if (next.has(pubkey)) next.delete(pubkey)
      else next.add(pubkey)
      return next
    })
  }

  async function sweepBatch() {
    if (!account || !batch.length) return
    setError(null)
    setNotice(null)
    setPhase('quoting')
    try {
      const prepared = await Promise.all(
        batch.map(async (item) => {
          try {
            const order = await api.swapOrder({
              inputMint: item.mint,
              outputMint: SOL_MINT,
              amount: item.raw,
              taker: account.address,
            })
            if (!order.transaction) return { item, ok: false as const, reason: order.errorMessage ?? 'No Jupiter route' }
            const review = await api.swapReview({
              transaction: order.transaction,
              taker: account.address,
              inputMint: item.mint,
              outputMint: SOL_MINT,
              side: 'sell',
              outAmount: order.outAmount,
              priceImpact: order.priceImpact ?? null,
              inUsdValue: order.inUsdValue ?? null,
            })
            if (review.gate === 'block' || !review.simulation.ok) {
              return { item, ok: false as const, reason: review.simulation.error ?? 'Blocked by simulation' }
            }
            return { item, ok: true as const, order }
          } catch (e) {
            return { item, ok: false as const, reason: formatError(e) }
          }
        }),
      )

      const runnable = prepared.filter((p) => p.ok)
      const skipped = prepared.filter((p) => !p.ok)
      if (!runnable.length) {
        throw new Error(`Jupiter could not route the selected token${batch.length > 1 ? 's' : ''} (${skipped[0]?.reason ?? 'no liquidity'}).`)
      }

      setPhase('signing')
      const decoded = runnable.map((r) => getTransactionDecoder().decode(toByteArray(r.order.transaction as string)))
      const signedList = await signTransactions(decoded)

      setPhase('sending')
      const results = await Promise.allSettled(
        signedList.map((signed, idx) => {
          const signedTransaction = fromByteArray(new Uint8Array(getTransactionEncoder().encode(signed)))
          return api.swapExecute({ signedTransaction, requestId: runnable[idx].order.requestId })
        }),
      )

      let succeeded = 0
      let outLamports = 0n
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value.status === 'Success') {
          succeeded++
          if (r.value.totalOutputAmount) outLamports += BigInt(r.value.totalOutputAmount)
        }
      }
      if (!succeeded) {
        const firstErr = results.find((r) => r.status === 'rejected')
        throw new Error(firstErr && firstErr.status === 'rejected' ? formatError(firstErr.reason) : 'Swaps did not land on Solana.')
      }

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      const receivedSol = Number(outLamports) / 10 ** SOL_DECIMALS
      const skipNote = skipped.length ? ` (${skipped.length} unroutable skipped)` : ''
      setNotice(
        `Swept ${succeeded} token${succeeded === 1 ? '' : 's'} for +${amount(receivedSol, 4)} SOL${skipNote}. You can now close the emptied accounts below to reclaim their rent.`,
      )
      await scan.reload()
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      setError(formatError(e))
    } finally {
      setPhase('idle')
    }
  }

  async function closeEmpty() {
    if (!account || !empty.length) return
    setError(null)
    setNotice(null)
    setPhase('closing')
    try {
      for (let i = 0; i < empty.length; i += CLOSE_BATCH) {
        const slice = empty.slice(i, i + CLOSE_BATCH)
        await sendTransactions(slice.map((a) => closeInstruction(a.program, a.pubkey, account.address)))
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setNotice(`Closed ${empty.length} empty account${empty.length === 1 ? '' : 's'} and returned +${amount(emptyRentSol, 4)} SOL rent to your wallet.`)
      await scan.reload()
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      setError(formatError(e))
    } finally {
      setPhase('idle')
    }
  }

  if (!account) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <NavBar top={insets.top} title="Sweep dust" onBack={() => router.back()} />
        <EmptyState icon="wallet-outline" title="Connect a wallet" text="Connect your wallet on the Wallet tab to sweep small balances and reclaim locked rent." />
      </View>
    )
  }

  const busy = phase !== 'idle'

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title="Sweep dust" onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 36 }}
        refreshControl={<RefreshControl refreshing={scan.refreshing} onRefresh={() => void scan.refresh()} tintColor={colors.inkSoft} colors={[colors.accent]} />}
      >
        <View style={{ paddingHorizontal: GUTTER, marginTop: 8 }}>
          <Segmented
            value={threshold}
            onChange={setThreshold}
            options={[
              { key: '1', label: 'Under $1' },
              { key: '5', label: 'Under $5' },
              { key: '10', label: 'Under $10' },
            ]}
          />
        </View>

        {scan.loading ? (
          <View style={{ marginTop: 14 }}>
            {[0, 1, 2, 3].map((i) => (
              <RowSkeleton key={i} first={i === 0} last={i === 3} />
            ))}
          </View>
        ) : scan.error ? (
          <ErrorState message={scan.error} onRetry={() => void scan.reload()} />
        ) : (
          <>
            <Group style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.summaryLabel}>Selected dust value</Text>
                  <Text style={styles.summaryBig}>{usd(selectedUsd)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.summaryLabel}>Rent unlocked on close</Text>
                  <Text style={[styles.summaryBig, { color: colors.up }]}>+{amount(selectedRentSol + emptyRentSol, 4)} SOL</Text>
                  {solUsd !== null ? (
                    <Text style={styles.summarySub}>≈ {usd((selectedRentSol + emptyRentSol) * solUsd)}</Text>
                  ) : null}
                </View>
              </View>
            </Group>
            <GroupFooter text="Swaps selected small tokens into SOL via Jupiter (simulated first), then lets you close the emptied token accounts to unlock their ~0.002 SOL rent." />

            {notice ? (
              <View style={[styles.banner, { backgroundColor: colors.upSoft }]}>
                <Ionicons name="checkmark-circle" size={18} color={colors.up} />
                <Text style={[styles.bannerText, { color: colors.up }]}>{notice}</Text>
              </View>
            ) : null}
            {error ? (
              <View style={[styles.banner, { backgroundColor: colors.downSoft }]}>
                <Ionicons name="alert-circle" size={18} color={colors.down} />
                <Text style={[styles.bannerText, { color: colors.down }]}>{error}</Text>
              </View>
            ) : null}

            <GroupHeader
              title={`Small balances · ${dust.length}`}
              action={dust.length ? (excluded.size === 0 ? 'Unselect all' : 'Select all') : undefined}
              onAction={() => {
                if (excluded.size === 0) setExcluded(new Set(dust.map((d) => d.pubkey)))
                else setExcluded(new Set())
              }}
            />
            {dust.length ? (
              <>
                <Group>
                  {dust.map((item, i) => {
                    const checked = !excluded.has(item.pubkey)
                    return (
                      <View key={item.pubkey}>
                        {i > 0 ? <Separator inset={GUTTER + 48} /> : null}
                        <Tap onPress={() => toggle(item.pubkey)}>
                          <View style={styles.row}>
                            <Ionicons
                              name={checked ? 'checkbox' : 'square-outline'}
                              size={21}
                              color={checked ? colors.accent : colors.silver}
                            />
                            <TokenLogo uri={item.info?.imageUrl ?? null} size={34} />
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={styles.rowTitle} numberOfLines={1}>
                                {item.info?.symbol ?? shortAddress(item.mint)}
                              </Text>
                              <Text style={styles.rowSub} numberOfLines={1}>
                                {amount(item.amount)} · +{amount(item.rentSol, 4)} SOL rent
                              </Text>
                            </View>
                            <Text style={styles.rowVal}>{usd(item.valueUsd)}</Text>
                          </View>
                        </Tap>
                      </View>
                    )
                  })}
                </Group>
                <View style={{ paddingHorizontal: GUTTER, marginTop: 14 }}>
                  <Button
                    title={
                      phase === 'quoting'
                        ? 'Simulating swaps…'
                        : phase === 'signing'
                          ? 'Approve batch in wallet…'
                          : phase === 'sending'
                            ? 'Executing on Solana…'
                            : selected.length > MAX_SWEEP_BATCH
                              ? `Sweep next ${MAX_SWEEP_BATCH} of ${selected.length} to SOL`
                              : `Sweep ${selected.length} token${selected.length === 1 ? '' : 's'} to SOL`
                    }
                    icon="sparkles-outline"
                    busy={phase === 'quoting' || phase === 'signing' || phase === 'sending'}
                    disabled={busy || selected.length === 0}
                    onPress={() => void sweepBatch()}
                  />
                </View>
                {selected.length > MAX_SWEEP_BATCH ? (
                  <GroupFooter text={`Sweeps up to ${MAX_SWEEP_BATCH} tokens per wallet approval so Jupiter quotes stay fresh.`} />
                ) : null}
              </>
            ) : (
              <GroupFooter text={`No priced tokens under $${threshold} in this wallet (SOL and stablecoins are never swept).`} />
            )}

            <GroupHeader title={`Empty accounts · ${empty.length}`} />
            {empty.length ? (
              <Group>
                <View style={styles.reclaimRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reclaimVal}>+{amount(emptyRentSol, 4)} SOL</Text>
                    <Text style={styles.rowSub}>
                      Ready to reclaim from {empty.length} empty token account{empty.length === 1 ? '' : 's'}
                    </Text>
                  </View>
                  <Button
                    title="Reclaim rent"
                    kind="tinted"
                    busy={phase === 'closing'}
                    disabled={busy}
                    onPress={() => void closeEmpty()}
                  />
                </View>
              </Group>
            ) : (
              <GroupFooter text="No empty accounts right now. Any dust tokens you sweep above will move here so you can close them." />
            )}

            <Attribution />
          </>
        )}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  summaryCard: { marginTop: 14, padding: GUTTER },
  summaryRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  summaryLabel: { ...type.caption, color: colors.inkSoft, fontFamily: W['600'] },
  summaryBig: { fontSize: 26, fontFamily: font.displayHeavy, color: colors.ink, marginTop: 4, fontVariant: ['tabular-nums'] },
  summarySub: { ...type.caption, color: colors.inkSoft, marginTop: 2 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: GUTTER, marginTop: 14, padding: 12, borderRadius: radius.md },
  bannerText: { ...type.footnote, fontFamily: W['600'], flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: GUTTER, paddingVertical: 11 },
  rowTitle: { ...type.headline, color: colors.ink },
  rowSub: { ...type.footnote, color: colors.inkSoft, marginTop: 1 },
  rowVal: { ...type.subhead, fontFamily: W['600'], color: colors.ink, fontVariant: ['tabular-nums'] },
  reclaimRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: GUTTER },
  reclaimVal: { ...type.title3, color: colors.up, fontVariant: ['tabular-nums'] },
})
