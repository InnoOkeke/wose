import { Ionicons } from '@expo/vector-icons'
import { address, getTransactionDecoder, getTransactionEncoder } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { fromByteArray, toByteArray } from 'react-native-quick-base64'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FindingList, GateBanner, HoldButton } from '../components/guard'
import { Attribution, Button, EmptyState, ErrorState, GUTTER, Group, GroupFooter, GroupHeader, NavBar, Row, Separator, Skeleton, TokenLogo } from '../components/primitives'
import { toBaseUnits } from '../lib/address'
import { api, SwapOrder, SwapReview, tokensBatched, TokenInfo } from '../lib/api'
import { SOL_DECIMALS, SOL_MINT } from '../lib/config'
import { amount as fmtAmount, shortAddress, usd } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { checkPayment } from '../lib/payVerify'
import { ata, createAtaIdempotent, parsePayUrl, PayRequest, solTransfer, tokenTransfer } from '../lib/solanaPay'
import { allBalances, Balance, Rpc } from '../lib/wallet'
import { colors, font, radius, type } from '../theme'
import { formatError } from '../utils/format-error'

type Step = 'choose' | 'quoting' | 'review' | 'swapping' | 'sending' | 'verifying' | 'done'

interface Asked {
  mint: string // SOL_MINT for native SOL
  decimals: number
  program: string | null // token program, null for native SOL
  info: TokenInfo | null
}

async function readMint(rpc: any, mint: string): Promise<{ decimals: number; program: string }> {
  const r = await rpc.getAccountInfo(address(mint), { encoding: 'jsonParsed' }).send()
  const v = r.value
  if (!v || v.data?.parsed?.type !== 'mint') throw new Error('The payment QR asks for a token that does not exist on Solana.')
  return { decimals: v.data.parsed.info.decimals, program: v.owner }
}

export default function Pay() {
  const { url } = useLocalSearchParams<{ url: string }>()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account, client, signTransaction, sendTransactions } = useMobileWallet()
  const [payWith, setPayWith] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [step, setStep] = useState<Step>('choose')
  const [error, setError] = useState<string | null>(null)
  const [quote, setQuote] = useState<{ order: SwapOrder; review: SwapReview } | null>(null)
  const [done, setDone] = useState<{ signature: string; verified: boolean } | null>(null)

  const request = useMemo((): { req: PayRequest | null; error: string | null } => {
    try {
      return { req: parsePayUrl(String(url ?? '')), error: null }
    } catch (e) {
      return { req: null, error: formatError(e) }
    }
  }, [url])
  const req = request.req

  const setup = useAsync(
    async () => {
      if (!req || !account) return null
      const askedMint = req.splToken ?? SOL_MINT
      const [mintInfo, balances] = await Promise.all([
        askedMint === SOL_MINT ? Promise.resolve({ decimals: SOL_DECIMALS, program: null as string | null }) : readMint(client.rpc, askedMint),
        allBalances(client.rpc as unknown as Rpc, account.address),
      ])
      const infos = await tokensBatched([...new Set([askedMint, ...balances.map((b) => b.mint)])])
      const asked: Asked = { mint: askedMint, decimals: mintInfo.decimals, program: mintInfo.program, info: infos.get(askedMint) ?? null }
      const holdings = balances
        .map((b) => ({ ...b, info: infos.get(b.mint) ?? null }))
        .filter((h) => h.amount > 0 && h.info?.priceUsd)
        .map((h) => ({ ...h, value: h.amount * Number(h.info!.priceUsd) }))
        .sort((a, b) => b.value - a.value)
      return { asked, holdings }
    },
    [req, account?.address, client],
    !!req && !!account,
  )

  if (request.error || !req) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <NavBar top={insets.top} title="Pay" onBack={() => router.back()} />
        <ErrorState message={request.error ?? 'No payment request.'} />
      </View>
    )
  }
  if (!account) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <NavBar top={insets.top} title="Pay" onBack={() => router.back()} />
        <EmptyState icon="wallet-outline" title="Connect a wallet" text="Connect your wallet on the Wallet tab to pay." />
      </View>
    )
  }

  const s = setup.data
  const askedSymbol = s ? (s.asked.mint === SOL_MINT ? 'SOL' : (s.asked.info?.symbol ?? shortAddress(s.asked.mint))) : ''
  const amountStr = req.amount ?? typed
  const amountRaw = s ? toBaseUnits(amountStr || '0', s.asked.decimals) : null
  const amountNum = amountRaw !== null && s ? Number(amountRaw) / 10 ** s.asked.decimals : 0
  const askedUsd = s?.asked.info?.priceUsd ? amountNum * Number(s.asked.info.priceUsd) : null
  const holding = s?.holdings.find((h) => h.mint === payWith) ?? null
  const direct = payWith === s?.asked.mint
  const directShort = direct && holding && amountRaw !== null ? holding.raw < amountRaw : false
  const busy = step === 'quoting' || step === 'swapping' || step === 'sending' || step === 'verifying'

  async function getQuote() {
    if (!s || !payWith || !amountRaw || amountRaw <= 0n || !account) return
    setError(null)
    setQuote(null)
    if (direct) {
      setStep('review')
      return
    }
    setStep('quoting')
    try {
      const order = await api.swapOrderExactOut({ inputMint: payWith, outputMint: s.asked.mint, amount: amountRaw.toString(), taker: account.address })
      if (!order.transaction) throw new Error(order.errorMessage ?? `Jupiter could not route ${holding?.info?.symbol ?? 'this token'} to ${askedSymbol}.`)
      const review = await api.swapReview({
        transaction: order.transaction,
        taker: account.address,
        inputMint: payWith,
        outputMint: s.asked.mint,
        side: 'sell',
        outAmount: order.outAmount,
        priceImpact: order.priceImpact ?? null,
        inUsdValue: order.inUsdValue ?? null,
      })
      setQuote({ order, review })
      setStep('review')
    } catch (e) {
      setError(formatError(e))
      setStep('choose')
    }
  }

  // Transfer the requested amount to the recipient, with the request's reference keys attached.
  async function sendPayment(): Promise<string> {
    if (!s || !amountRaw || !account) throw new Error('Payment is not ready.')
    if (s.asked.mint === SOL_MINT) {
      return sendTransactions([solTransfer(account.address, req!.recipient, amountRaw, req!.references)])
    }
    const program = s.asked.program as string
    const from = await ata(account.address, s.asked.mint, program)
    const to = await ata(req!.recipient, s.asked.mint, program)
    const exists = await (client.rpc as any).getAccountInfo(to, { encoding: 'base64' }).send()
    const ixs = []
    if (!exists.value) ixs.push(createAtaIdempotent(account.address, to, req!.recipient, s.asked.mint, program))
    ixs.push(tokenTransfer(program, from, s.asked.mint, to, account.address, amountRaw, s.asked.decimals, req!.references))
    return sendTransactions(ixs)
  }

  async function confirm() {
    if (!s || !account) return
    setError(null)
    try {
      if (!direct && quote) {
        setStep('swapping')
        const tx = getTransactionDecoder().decode(toByteArray(quote.order.transaction as string))
        const signed = await signTransaction(tx)
        const res = await api.swapExecute({ signedTransaction: fromByteArray(new Uint8Array(getTransactionEncoder().encode(signed))), requestId: quote.order.requestId })
        if (res.status !== 'Success') throw new Error(res.error ?? `Swap failed with code ${res.code}`)
      }
      setStep('sending')
      const signature = await sendPayment()
      setStep('verifying')
      let verified = false
      if (req!.references.length) {
        for (let i = 0; i < 10 && !verified; i++) {
          const st = await checkPayment(client.rpc, { reference: req!.references[0], recipient: req!.recipient, mint: s.asked.mint === SOL_MINT ? null : s.asked.mint, amountRaw: amountRaw as bigint })
          if (st.state === 'paid') verified = true
          else if (st.state === 'invalid') throw new Error(st.reason)
          else await new Promise((r) => setTimeout(r, 2000))
        }
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setDone({ signature, verified })
      setStep('done')
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      setError(
        step === 'sending' || step === 'verifying'
          ? `${formatError(e)} If the swap went through, the ${askedSymbol} is in your wallet.`
          : formatError(e),
      )
      setStep('review')
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title="Pay" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
        {setup.loading ? (
          <View style={{ padding: GUTTER, gap: 12, alignItems: 'center' }}>
            <Skeleton w={180} h={40} />
            <Skeleton w={120} h={14} />
            <Skeleton w="100%" h={180} r={16} style={{ marginTop: 16 }} />
          </View>
        ) : setup.error ? (
          <ErrorState message={setup.error} onRetry={() => void setup.reload()} />
        ) : s && step === 'done' && done ? (
          <View style={styles.done}>
            <Ionicons name="checkmark-circle" size={88} color={colors.up} />
            <Text style={styles.doneTitle}>Payment sent</Text>
            <Text style={styles.doneText}>
              {fmtAmount(amountNum)} {askedSymbol} to {req.label ?? shortAddress(req.recipient)}
              {done.verified ? '. Confirmed onchain.' : '.'}
            </Text>
            <Button title="View on Solscan" kind="tinted" icon="open-outline" style={styles.doneBtn} onPress={() => void WebBrowser.openBrowserAsync(`https://solscan.io/tx/${done.signature}`)} />
            <Button title="Done" style={styles.doneBtn} onPress={() => router.back()} />
          </View>
        ) : s ? (
          <>
            <View style={styles.head}>
              <Text style={styles.to}>Pay {req.label ?? shortAddress(req.recipient, 5)}</Text>
              {req.amount ? (
                <Text style={styles.big}>
                  {fmtAmount(amountNum)} {askedSymbol}
                </Text>
              ) : (
                <View style={styles.typedRow}>
                  <TextInput
                    value={typed}
                    onChangeText={(t) => /^\d*\.?\d*$/.test(t) && setTyped(t)}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={colors.inkFaint}
                    style={styles.typed}
                    editable={step === 'choose'}
                  />
                  <Text style={styles.typedUnit}>{askedSymbol}</Text>
                </View>
              )}
              {askedUsd !== null ? <Text style={styles.sub}>≈ {usd(askedUsd)}</Text> : null}
              {req.message ? <Text style={styles.message}>“{req.message}”</Text> : null}
            </View>

            {step === 'review' || step === 'swapping' || step === 'sending' || step === 'verifying' ? (
              <>
                <GroupHeader title="Review" />
                <Group>
                  <Row title="You pay with" value={holding?.info?.symbol ?? '—'} />
                  {!direct && quote ? (
                    <Row divider title="Swap" value={`${fmtAmount(Number(quote.order.inAmount ?? 0) / 10 ** (holding?.decimals ?? 0))} ${holding?.info?.symbol} → ${fmtAmount(amountNum)} ${askedSymbol}`} />
                  ) : null}
                  <Row divider title="Recipient gets" value={`${fmtAmount(amountNum)} ${askedSymbol}`} />
                  <Row divider title="To" value={shortAddress(req.recipient, 5)} />
                  <Row divider title="Approvals" value={direct ? '1 in your wallet' : '2 in your wallet'} />
                </Group>
                {!direct && quote ? (
                  <>
                    <View style={{ paddingHorizontal: GUTTER, marginTop: 14 }}>
                      <GateBanner gate={quote.review.gate} />
                    </View>
                    <Group style={{ marginTop: 10 }}>
                      <FindingList findings={quote.review.findings.filter((f) => f.group === 'trade')} />
                    </Group>
                    <GroupFooter text="Step 1 swaps into the exact amount. Step 2 sends it. If step 2 fails, the swapped tokens stay in your wallet." />
                  </>
                ) : null}
                {error ? <Text style={styles.error}>{error}</Text> : null}
                <View style={{ paddingHorizontal: GUTTER, marginTop: 20, gap: 10 }}>
                  {quote?.review.gate === 'block' ? (
                    <Button title="Blocked for your safety" icon="hand-left" disabled onPress={() => undefined} />
                  ) : quote?.review.gate === 'danger' && step === 'review' ? (
                    <HoldButton title="Hold to pay anyway" onConfirm={() => void confirm()} />
                  ) : (
                    <Button
                      title={
                        step === 'swapping' ? 'Approve the swap…' : step === 'sending' ? 'Approve the payment…' : step === 'verifying' ? 'Confirming on Solana…' : 'Confirm and pay'
                      }
                      busy={busy}
                      onPress={() => void confirm()}
                    />
                  )}
                  {step === 'review' ? <Button title="Change token" kind="plain" onPress={() => setStep('choose')} /> : null}
                </View>
              </>
            ) : (
              <>
                <GroupHeader title="Pay with" />
                {s.holdings.length ? (
                  <Group>
                    {s.holdings.map((h, i) => {
                      const on = h.mint === payWith
                      return (
                        <Pressable key={h.mint} onPress={() => setPayWith(h.mint)} style={({ pressed }) => pressed && { backgroundColor: colors.fill }}>
                          {i > 0 ? <Separator inset={GUTTER + 48} /> : null}
                          <View style={styles.coin}>
                            <TokenLogo uri={h.info?.imageUrl} size={36} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.coinSym}>{h.info?.symbol}</Text>
                              <Text style={styles.coinSub}>
                                {fmtAmount(h.amount)} · {usd(h.value)}
                              </Text>
                            </View>
                            <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? colors.accent : colors.silver} />
                          </View>
                        </Pressable>
                      )
                    })}
                  </Group>
                ) : (
                  <GroupFooter text="Your wallet has no priced tokens to pay with." />
                )}
                {directShort ? <Text style={styles.error}>Not enough {askedSymbol} in your wallet. Pick another token to swap from.</Text> : null}
                {error ? <Text style={styles.error}>{error}</Text> : null}
                <View style={{ paddingHorizontal: GUTTER, marginTop: 20 }}>
                  <Button
                    title={step === 'quoting' ? 'Checking the swap…' : 'Continue'}
                    busy={step === 'quoting'}
                    disabled={!payWith || !amountRaw || amountRaw <= 0n || directShort}
                    onPress={() => void getQuote()}
                  />
                </View>
                <GroupFooter text={`Pay with any token you hold. Wose swaps it into exactly ${fmtAmount(amountNum) || 'the'} ${askedSymbol} and sends it, after a safety review.`} />
              </>
            )}
            <Attribution />
          </>
        ) : null}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 12, paddingBottom: 8 },
  to: { ...type.subhead, fontFamily: font.semibold, color: colors.inkSoft },
  big: { fontSize: 40, fontFamily: font.displayHeavy, color: colors.ink, marginTop: 4, textAlign: 'center' },
  typedRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 4 },
  typed: { fontSize: 40, fontFamily: font.displayHeavy, color: colors.ink, minWidth: 80, textAlign: 'right', paddingVertical: 0 },
  typedUnit: { fontSize: 22, fontFamily: font.display, color: colors.inkSoft },
  sub: { ...type.subhead, color: colors.inkSoft, marginTop: 2 },
  message: { ...type.subhead, color: colors.ink, marginTop: 10, textAlign: 'center' },
  coin: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: GUTTER, paddingVertical: 11 },
  coinSym: { ...type.headline, color: colors.ink },
  coinSub: { ...type.footnote, color: colors.inkSoft, marginTop: 2 },
  error: { ...type.footnote, color: colors.down, paddingHorizontal: GUTTER + 4, marginTop: 10 },
  done: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 40 },
  doneTitle: { ...type.title1, color: colors.ink, marginTop: 10 },
  doneText: { ...type.subhead, color: colors.inkSoft, marginTop: 6, textAlign: 'center' },
  doneBtn: { alignSelf: 'stretch', marginTop: 12 },
})
