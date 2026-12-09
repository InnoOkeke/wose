import { Ionicons } from '@expo/vector-icons'
import { getTransactionDecoder, getTransactionEncoder } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { fromByteArray, toByteArray } from 'react-native-quick-base64'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { toBaseUnits } from '../lib/address'
import { api, SwapOrder, SwapReview } from '../lib/api'
import { SOL_DECIMALS, SOL_MINT } from '../lib/config'
import { amount as fmtAmount, usd } from '../lib/format'
import { useDebounced } from '../lib/hooks'
import { Balance, Rpc, tokenBalance } from '../lib/wallet'
import { colors, radius, type, font, W } from '../theme'
import { formatError } from '../utils/format-error'
import { FindingList, GateBanner, HoldButton } from './guard'
import { Attribution, Button, GUTTER, HAIRLINE, TokenLogo } from './primitives'

export interface SwapToken {
  mint: string
  symbol: string
  decimals: number
  imageUrl: string | null
  priceUsd: number | null
}

type Phase = 'edit' | 'reviewing' | 'review' | 'signing' | 'sending' | 'done'

function fromBase(raw: string | bigint, decimals: number): number {
  return Number(BigInt(raw)) / 10 ** decimals
}

export function SwapSheet({ visible, onClose, mode, token }: { visible: boolean; onClose: () => void; mode: 'buy' | 'sell'; token: SwapToken }) {
  const insets = useSafeAreaInsets()
  const { account, connect, signTransaction, client } = useMobileWallet()
  const [input, setInput] = useState('')
  const [balance, setBalance] = useState<Balance | null>(null)
  const [balanceError, setBalanceError] = useState<string | null>(null)
  const [solUsd, setSolUsd] = useState<number | null>(null)
  const [solLogo, setSolLogo] = useState<string | null>(null)
  const [quote, setQuote] = useState<SwapOrder | null>(null)
  const [quoting, setQuoting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('edit')
  const [result, setResult] = useState<{ signature: string; out: number | null } | null>(null)
  // The exact order that was simulated. Only this transaction is ever signed.
  const [reviewed, setReviewed] = useState<{ order: SwapOrder; review: SwapReview } | null>(null)
  const slide = useRef(new Animated.Value(0)).current

  const inMint = mode === 'buy' ? SOL_MINT : token.mint
  const outMint = mode === 'buy' ? token.mint : SOL_MINT
  const inDecimals = mode === 'buy' ? SOL_DECIMALS : token.decimals
  const outDecimals = mode === 'buy' ? token.decimals : SOL_DECIMALS
  const inSymbol = mode === 'buy' ? 'SOL' : token.symbol
  const outSymbol = mode === 'buy' ? token.symbol : 'SOL'
  const inLogo = mode === 'buy' ? solLogo : token.imageUrl
  const outLogo = mode === 'buy' ? token.imageUrl : solLogo
  const inUsd = mode === 'buy' ? solUsd : token.priceUsd
  const outUsd = mode === 'buy' ? token.priceUsd : solUsd

  useEffect(() => {
    if (!visible) return
    setInput('')
    setQuote(null)
    setError(null)
    setPhase('edit')
    setResult(null)
    setReviewed(null)
    slide.setValue(0)
    Animated.spring(slide, { toValue: 1, useNativeDriver: true, bounciness: 0, speed: 16 }).start()
    api
      .tokens([SOL_MINT])
      .then((r) => {
        const sol = r.tokens[0]
        setSolUsd(sol?.priceUsd ? Number(sol.priceUsd) : null)
        setSolLogo(sol?.imageUrl ?? null)
      })
      .catch((e) => setError(formatError(e)))
  }, [visible, slide])

  useEffect(() => {
    if (!visible || !account) return
    setBalance(null)
    setBalanceError(null)
    tokenBalance(client.rpc as unknown as Rpc, account.address, inMint)
      .then(setBalance)
      .catch((e) => setBalanceError(formatError(e)))
  }, [visible, account, client, inMint, phase])

  const raw = useMemo(() => toBaseUnits(input || '0', inDecimals), [input, inDecimals])
  const debounced = useDebounced(raw?.toString() ?? '', 450)
  const tooMuch = balance && raw !== null ? raw > balance.raw : false

  useEffect(() => {
    if (!visible || !account || !debounced || debounced === '0' || tooMuch) {
      setQuote(null)
      return
    }
    let alive = true
    setQuoting(true)
    setError(null)
    api
      .swapOrder({ inputMint: inMint, outputMint: outMint, amount: debounced, taker: account.address })
      .then((q) => alive && setQuote(q))
      .catch((e) => alive && setError(formatError(e)))
      .finally(() => alive && setQuoting(false))
    return () => {
      alive = false
    }
  }, [visible, account, debounced, inMint, outMint, tooMuch])

  function press(k: string) {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    setInput((cur) => {
      if (k === 'del') return cur.slice(0, -1)
      if (k === '.') return cur.includes('.') ? cur : (cur || '0') + '.'
      const next = cur === '0' ? k : cur + k
      const [, frac = ''] = next.split('.')
      if (frac.length > inDecimals) return cur
      return next.length > 18 ? cur : next
    })
  }

  function setFraction(f: number) {
    if (!balance) return
    void Haptics.selectionAsync()
    const part = (balance.raw * BigInt(Math.round(f * 100))) / 100n
    const s = part.toString().padStart(inDecimals + 1, '0')
    const whole = s.slice(0, s.length - inDecimals)
    const frac = s.slice(s.length - inDecimals).replace(/0+$/, '')
    setInput(frac ? `${whole}.${frac}` : whole)
  }

  // Step 1: build a fresh order and run it through the guard and a Solana simulation.
  async function startReview() {
    if (!account || !raw || raw <= 0n) return
    setError(null)
    setPhase('reviewing')
    try {
      const order = await api.swapOrder({ inputMint: inMint, outputMint: outMint, amount: raw.toString(), taker: account.address })
      if (!order.transaction) throw new Error(order.errorMessage ?? 'Jupiter could not build this swap.')
      const review = await api.swapReview({
        transaction: order.transaction,
        taker: account.address,
        inputMint: inMint,
        outputMint: outMint,
        side: mode,
        outAmount: order.outAmount,
        priceImpact: order.priceImpact ?? null,
        inUsdValue: order.inUsdValue ?? null,
      })
      if (review.gate === 'block') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      else if (review.gate === 'danger') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
      setReviewed({ order, review })
      setPhase('review')
    } catch (e) {
      setError(formatError(e))
      setPhase('edit')
    }
  }

  // Step 2: sign exactly the reviewed transaction, then execute.
  async function confirm() {
    if (!account || !reviewed || reviewed.review.gate === 'block') return
    const order = reviewed.order
    setError(null)
    try {
      setPhase('signing')
      if (!order.transaction) throw new Error('Reviewed order has no transaction.')
      const tx = getTransactionDecoder().decode(toByteArray(order.transaction))
      const signed = await signTransaction(tx)
      setPhase('sending')
      const signedBase64 = fromByteArray(new Uint8Array(getTransactionEncoder().encode(signed)))
      const res = await api.swapExecute({ signedTransaction: signedBase64, requestId: order.requestId })
      if (res.status !== 'Success') throw new Error(res.error ?? `Swap failed with code ${res.code}`)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setResult({ signature: res.signature, out: res.totalOutputAmount ? fromBase(res.totalOutputAmount, outDecimals) : null })
      setPhase('done')
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      setError(formatError(e))
      setReviewed(null)
      setPhase('edit')
    }
  }

  const symbolFor = (mint: string) => (mint === SOL_MINT ? 'SOL' : mint === token.mint ? token.symbol : `${mint.slice(0, 4)}…`)
  const logoFor = (mint: string) => (mint === SOL_MINT ? solLogo : mint === token.mint ? token.imageUrl : null)

  const inNum = Number(input || 0)
  const outNum = quote?.outAmount ? fromBase(quote.outAmount, outDecimals) : null
  const impact = quote?.priceImpactPct ?? quote?.priceImpact
  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [700, 0] })
  const busy = phase === 'signing' || phase === 'sending' || phase === 'reviewing'

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={busy ? undefined : onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={busy ? undefined : onClose} />
      <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + 14, transform: [{ translateY }] }]}>
        <View style={styles.grabber} />

        {phase === 'done' && result ? (
          <View style={styles.done}>
            <Ionicons name="checkmark-circle" size={64} color={colors.up} />
            <Text style={styles.doneTitle}>{mode === 'buy' ? 'Purchase complete' : 'Sale complete'}</Text>
            <Text style={styles.doneText}>{result.out !== null ? `You received ${fmtAmount(result.out)} ${outSymbol}` : 'Confirmed on Solana.'}</Text>
            <Button
              title="View on Solscan"
              kind="tinted"
              icon="open-outline"
              style={{ alignSelf: 'stretch', marginTop: 24 }}
              onPress={() => void WebBrowser.openBrowserAsync(`https://solscan.io/tx/${result.signature}`)}
            />
            <Button title="Done" style={{ alignSelf: 'stretch', marginTop: 10 }} onPress={onClose} />
          </View>
        ) : (phase === 'review' || phase === 'signing' || phase === 'sending') && reviewed ? (
          <>
            <View style={styles.header}>
              <Pressable onPress={() => setPhase('edit')} disabled={phase !== 'review'} hitSlop={12} style={styles.close}>
                <Ionicons name="chevron-back" size={18} color={colors.inkSoft} />
              </Pressable>
              <Text style={styles.title}>Review {mode === 'buy' ? 'purchase' : 'sale'}</Text>
              <Pressable onPress={onClose} disabled={busy} hitSlop={12} style={styles.close}>
                <Ionicons name="close" size={18} color={colors.inkSoft} />
              </Pressable>
            </View>

            <GateBanner gate={reviewed.review.gate} />

            <ScrollView style={{ maxHeight: 380, marginTop: 12 }} contentContainerStyle={{ gap: 12 }}>
              {reviewed.review.simulation.ok ? (
                <View style={styles.card}>
                  <Text style={styles.cardLabel}>Simulated balance changes</Text>
                  {reviewed.review.simulation.changes
                    .slice()
                    .sort((a, b) => a.change - b.change)
                    .map((c) => (
                      <View key={c.mint} style={styles.changeRow}>
                        <TokenLogo uri={logoFor(c.mint)} size={22} />
                        <Text style={styles.changeSym}>{symbolFor(c.mint)}</Text>
                        <Text style={[styles.changeAmt, { color: c.change >= 0 ? colors.up : colors.ink }]}>
                          {c.change >= 0 ? '+' : '−'}
                          {fmtAmount(Math.abs(c.change))}
                        </Text>
                      </View>
                    ))}
                  <Text style={[styles.cardLabel, { marginTop: 6 }]}>
                    Solana ran this exact transaction without sending it.
                    {reviewed.review.simulation.fee !== null ? ` Network fee ${fmtAmount(reviewed.review.simulation.fee / 1e9)} SOL.` : ''}
                  </Text>
                </View>
              ) : null}
              <View style={[styles.card, { padding: 0, paddingVertical: 4 }]}>
                <FindingList findings={reviewed.review.findings} />
              </View>
            </ScrollView>

            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={{ marginTop: 14 }}>
              {reviewed.review.gate === 'block' ? (
                <Button title="Blocked for your safety" icon="hand-left" disabled onPress={() => undefined} />
              ) : reviewed.review.gate === 'danger' && phase === 'review' ? (
                <HoldButton title={`Hold to ${mode} anyway`} onConfirm={() => void confirm()} />
              ) : (
                <Button
                  title={phase === 'signing' ? 'Approve in your wallet…' : phase === 'sending' ? 'Confirming on Solana…' : `Confirm ${mode}`}
                  busy={phase === 'signing' || phase === 'sending'}
                  onPress={() => void confirm()}
                />
              )}
            </View>
            <Attribution compact />
          </>
        ) : (
          <>
            <View style={styles.header}>
              <Text style={styles.title}>
                {mode === 'buy' ? 'Buy' : 'Sell'} {token.symbol}
              </Text>
              <Pressable onPress={onClose} disabled={busy} hitSlop={12} style={styles.close}>
                <Ionicons name="close" size={18} color={colors.inkSoft} />
              </Pressable>
            </View>

            <View style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.cardLabel}>You pay</Text>
                {account ? (
                  <Text style={styles.cardLabel}>
                    {balance ? `Balance ${fmtAmount(balance.amount)}` : balanceError ? 'Balance unavailable' : 'Loading balance…'}
                  </Text>
                ) : null}
              </View>
              <View style={styles.amountRow}>
                <Text style={[styles.amount, tooMuch && { color: colors.down }]} numberOfLines={1} adjustsFontSizeToFit>
                  {input || '0'}
                </Text>
                <View style={styles.chip}>
                  <TokenLogo uri={inLogo} size={22} />
                  <Text style={styles.chipText}>{inSymbol}</Text>
                </View>
              </View>
              <View style={styles.cardBottom}>
                <Text style={styles.cardLabel}>{inUsd && inNum ? usd(inNum * inUsd) : ' '}</Text>
                {account && balance ? (
                  <View style={styles.fracs}>
                    {(mode === 'sell' ? [0.25, 0.5, 1] : [0.1, 0.25, 0.5]).map((f) => (
                      <Pressable key={f} onPress={() => setFraction(f)} style={styles.frac}>
                        <Text style={styles.fracText}>{f === 1 ? 'Max' : `${f * 100}%`}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>

            <View style={styles.arrowWrap}>
              <View style={styles.arrow}>
                <Ionicons name="arrow-down" size={15} color={colors.inkSoft} />
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardLabel}>You receive</Text>
              <View style={styles.amountRow}>
                <View style={{ flex: 1 }}>
                  {quoting ? (
                    <ActivityIndicator color={colors.inkSoft} style={{ alignSelf: 'flex-start', marginVertical: 9 }} />
                  ) : (
                    <Text style={[styles.amount, { fontSize: 28 }]} numberOfLines={1} adjustsFontSizeToFit>
                      {outNum !== null ? fmtAmount(outNum) : '0'}
                    </Text>
                  )}
                </View>
                <View style={styles.chip}>
                  <TokenLogo uri={outLogo} size={22} />
                  <Text style={styles.chipText}>{outSymbol}</Text>
                </View>
              </View>
              {quote && outNum !== null ? (
                <View style={styles.cardBottom}>
                  <Text style={styles.cardLabel}>{outUsd ? usd(outNum * outUsd) : ' '}</Text>
                  <Text style={styles.cardLabel}>
                    {quote.router}
                    {quote.feeBps !== undefined ? ` · fee ${(quote.feeBps / 100).toFixed(2)}%` : ''}
                    {impact !== undefined && impact !== null && impact !== '' ? ` · impact ${Number(impact).toFixed(2)}%` : ''}
                  </Text>
                </View>
              ) : null}
            </View>

            <Attribution compact />
            {tooMuch ? <Text style={styles.error}>Amount is more than your balance.</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.pad}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'].map((k) => (
                <Pressable key={k} onPress={() => press(k)} style={({ pressed }) => [styles.key, pressed && styles.keyOn]}>
                  {k === 'del' ? <Ionicons name="backspace-outline" size={22} color={colors.ink} /> : <Text style={styles.keyText}>{k}</Text>}
                </Pressable>
              ))}
            </View>

            {account ? (
              <Button
                title={phase === 'reviewing' ? 'Checking safety…' : `Review ${mode === 'buy' ? 'purchase' : 'sale'}`}
                icon="shield-checkmark-outline"
                busy={phase === 'reviewing'}
                disabled={!quote?.transaction || !!tooMuch || quoting}
                onPress={() => void startReview()}
              />
            ) : (
              <Button title="Connect wallet" icon="wallet-outline" onPress={() => void connect().catch((e) => setError(formatError(e)))} />
            )}
          </>
        )}
      </Animated.View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim, opacity: 0.4 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: GUTTER,
    paddingTop: 8,
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.fillStrong, marginBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  title: { ...type.title3, color: colors.ink },
  close: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.fill, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 14 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between' },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, minHeight: 26 },
  cardLabel: { ...type.footnote, color: colors.inkSoft },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  amount: { flex: 1, fontSize: 36, fontFamily: font.display, color: colors.ink, letterSpacing: -1, fontVariant: ['tabular-nums'] },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.fill, paddingLeft: 4, paddingRight: 10, paddingVertical: 4, borderRadius: 999 },
  chipText: { ...type.headline, color: colors.ink },
  fracs: { flexDirection: 'row', gap: 6 },
  frac: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: colors.fill },
  fracText: { ...type.caption, fontFamily: W['700'], color: colors.ink },
  arrowWrap: { alignItems: 'center', marginVertical: -11, zIndex: 2 },
  arrow: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surface,
    borderWidth: 3,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: { color: colors.down, ...type.footnote, fontFamily: W['600'], marginTop: 4, textAlign: 'center' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', marginVertical: 6, borderTopWidth: HAIRLINE, borderTopColor: colors.separator, paddingTop: 6 },
  key: { width: '33.33%', height: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  keyOn: { backgroundColor: colors.fill },
  keyText: { fontSize: 24, fontFamily: W['500'], color: colors.ink },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  changeSym: { ...type.headline, color: colors.ink, flex: 1 },
  changeAmt: { ...type.headline, fontVariant: ['tabular-nums'] },
  done: { alignItems: 'center', paddingVertical: 18 },
  doneTitle: { ...type.title2, color: colors.ink, marginTop: 12 },
  doneText: { ...type.subhead, color: colors.inkSoft, marginTop: 6 },
})
