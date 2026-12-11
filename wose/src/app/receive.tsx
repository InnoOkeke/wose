import { Ionicons } from '@expo/vector-icons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useEffect, useRef, useState } from 'react'
import { AppState, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CurrencyPicker } from '../components/CurrencyPicker'
import { Attribution, Button, EmptyState, ErrorState, GUTTER, Group, GroupFooter, NavBar, Row, Segmented, Tap, TokenLogo } from '../components/primitives'
import { PickedToken, TokenPicker } from '../components/TokenPicker'
import { toBaseUnits } from '../lib/address'
import { api } from '../lib/api'
import { API_URL, SOL_MINT } from '../lib/config'
import { money, useCurrency } from '../lib/currency'
import { amount as fmtAmount, shortAddress } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { isHceSupported, nfcStatus, onHceRead, openNfcSettings, startHceShare, stopHceShare, writeLinkToTag } from '../lib/nfc'
import { checkPayment, PayStatus } from '../lib/payVerify'
import { useProfile } from '../lib/profile'
import { blinkQr, blinkWebLink, buildPayBlinkUrl, buildPayUrl, newReference } from '../lib/solanaPay'
import { colors, font, radius, type } from '../theme'
import { formatError } from '../utils/format-error'

interface Request {
  url: string
  reference: string
  fiatValue: number | null
  currency: string | null
  amount: string
  raw: bigint
  decimals: number
  token: PickedToken
  blinkUrl: string
}

const POLL_MS = 3000

export default function Receive() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account, client } = useMobileWallet()
  const { profile } = useProfile()
  const { currency } = useCurrency()
  const [picker, setPicker] = useState(false)
  const [token, setToken] = useState<PickedToken | null>(null)
  const [tokenPicker, setTokenPicker] = useState(false)
  const [amountText, setAmountText] = useState('')
  const [qrKind, setQrKind] = useState<'pay' | 'blink'>('pay')
  const [note, setNote] = useState('')
  const [req, setReq] = useState<Request | null>(null)
  const [status, setStatus] = useState<PayStatus>({ state: 'waiting' })
  const [pollError, setPollError] = useState<string | null>(null)
  const [nfc, setNfc] = useState<'idle' | 'writing' | 'done' | string>('idle')
  const [hceState, setHceState] = useState<'idle' | 'active' | 'tapped' | 'off' | 'unsupported'>('idle')
  const [resumeTick, setResumeTick] = useState(0)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  const rate = useAsync(() => api.usdcIn(currency as string), [currency], !!currency)
  const meta = useAsync(async () => (await api.tokens([token!.mint])).tokens[0] ?? null, [token?.mint], !!token)

  // Re-check NFC state when returning from Android settings.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') setResumeTick((t) => t + 1)
    })
    return () => sub.remove()
  }, [])

  // Broadcast the active payment link via Android HCE so tapping another phone transfers it directly.
  const shareUrl = req ? (qrKind === 'pay' ? req.url : blinkQr(req.blinkUrl)) : null
  useEffect(() => {
    if (!shareUrl || status.state !== 'waiting' || nfc === 'writing') {
      setHceState('idle')
      void stopHceShare()
      return
    }
    let active = true
    let unsub: (() => void) | null = null
    void (async () => {
      if (!(await isHceSupported())) {
        if (active) setHceState('unsupported')
        return
      }
      if ((await nfcStatus()) !== 'ready') {
        if (active) setHceState('off')
        return
      }
      const ok = await startHceShare(shareUrl)
      if (!active) {
        if (ok) void stopHceShare()
        return
      }
      if (!ok) {
        setHceState('off')
        return
      }
      setHceState('active')
      unsub = onHceRead(() => {
        if (!active) return
        setHceState('tapped')
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      })
    })()
    return () => {
      active = false
      unsub?.()
      void stopHceShare()
    }
  }, [shareUrl, status.state, nfc, resumeTick])

  // Watch the chain for this request's reference until it's paid.
  useEffect(() => {
    if (!req || !account) return
    const run = async () => {
      try {
        const s = await checkPayment(client.rpc, { reference: req.reference, recipient: account.address, mint: req.token.mint === SOL_MINT ? null : req.token.mint, amountRaw: req.raw })
        setPollError(null)
        if (s.state !== 'waiting') {
          setStatus(s)
          if (timer.current) clearInterval(timer.current)
          void Haptics.notificationAsync(s.state === 'paid' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error)
        }
      } catch (e) {
        setPollError(formatError(e))
      }
    }
    timer.current = setInterval(() => void run(), POLL_MS)
    void run()
    return () => {
      if (timer.current) clearInterval(timer.current)
    }
  }, [req, account, client])

  if (!account) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <NavBar top={insets.top} title="Receive" onBack={() => router.back()} />
        <EmptyState icon="wallet-outline" title="Connect a wallet" text="Connect your wallet on the Wallet tab to receive payments." />
      </View>
    )
  }

  const decimals = meta.data?.decimals ?? null
  const priceUsd = meta.data?.priceUsd ? Number(meta.data.priceUsd) : null
  const raw = decimals !== null && amountText ? toBaseUnits(amountText, decimals) : null
  const amountNum = Number(amountText)
  const fiatValue = priceUsd !== null && rate.data && amountNum > 0 ? amountNum * priceUsd * rate.data.perUsdc : null

  function create() {
    if (!token || decimals === null || raw === null || raw <= 0n) return
    const reference = newReference()
    const label = profile.name ? `${profile.name} via Wose` : 'Wose'
    const message = note.trim() || null
    const url = buildPayUrl({ recipient: account!.address, amount: amountText, splToken: token.mint === SOL_MINT ? null : token.mint, reference, label, message })
    const blinkUrl = buildPayBlinkUrl(API_URL, { recipient: account!.address, amount: amountText, mint: token.mint, reference, label, message })
    setStatus({ state: 'waiting' })
    setQrKind('pay')
    setReq({ url, reference, fiatValue, currency, amount: amountText, raw, decimals, token, blinkUrl })
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={insets.top} title="Receive" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
        {req ? (
          <>
            <View style={styles.qrWrap}>
              {status.state === 'paid' ? (
                <View style={styles.paid}>
                  <Ionicons name="checkmark-circle" size={88} color={colors.up} />
                  <Text style={styles.paidTitle}>Paid</Text>
                  <Text style={styles.paidText}>
                    {fmtAmount(Number(status.receivedRaw) / 10 ** req.decimals)} {req.token.symbol} arrived in your wallet.
                  </Text>
                </View>
              ) : (
                <View style={styles.qrCard}>
                  <QRCode value={qrKind === 'pay' ? req.url : blinkQr(req.blinkUrl)} size={232} color={colors.black} backgroundColor={colors.white} />
                </View>
              )}
              <Text style={styles.big}>{fmtAmount(Number(req.amount))} {req.token.symbol}</Text>
              {req.fiatValue !== null && req.currency ? <Text style={styles.sub}>≈ {money(req.fiatValue, req.currency)}</Text> : null}
              {status.state === 'waiting' ? <Segmented style={{ marginTop: 14, alignSelf: 'stretch', marginHorizontal: GUTTER }} options={[{ key: 'pay', label: 'Solana Pay' }, { key: 'blink', label: 'Blink' }]} value={qrKind} onChange={setQrKind} /> : null}
              {status.state === 'waiting' ? (
                <View style={styles.waiting}>
                  <View style={styles.dot} />
                  <Text style={styles.waitingText}>Waiting for payment…</Text>
                </View>
              ) : status.state === 'invalid' ? (
                <Text style={[styles.waitingText, { color: colors.down, marginTop: 12 }]}>{status.reason}</Text>
              ) : null}
              {status.state === 'waiting' && hceState === 'active' ? (
                <View style={styles.nfcPill}>
                  <Ionicons name="radio-outline" size={15} color={colors.inkSoft} />
                  <Text style={styles.nfcPillText}>Tap another phone to pay</Text>
                </View>
              ) : status.state === 'waiting' && hceState === 'tapped' ? (
                <View style={[styles.nfcPill, { backgroundColor: colors.upSoft }]}>
                  <Ionicons name="checkmark-circle" size={15} color={colors.up} />
                  <Text style={[styles.nfcPillText, { color: colors.up }]}>Tapped! Waiting for payment…</Text>
                </View>
              ) : status.state === 'waiting' && hceState === 'off' ? (
                <Tap onPress={() => void openNfcSettings()} style={styles.nfcPill}>
                  <Ionicons name="radio-outline" size={15} color={colors.accent} />
                  <Text style={[styles.nfcPillText, { color: colors.accent }]}>NFC is off · Turn on to tap-to-pay</Text>
                </Tap>
              ) : null}
              {pollError ? <Text style={styles.error}>{pollError}</Text> : null}
            </View>

            <Group>
              <Row title="To" value={shortAddress(account.address, 5)} />
              {note.trim() ? <Row divider title="Note" value={note.trim()} /> : null}
              {status.state !== 'waiting' ? (
                <Row divider title="View on Solscan" chevron onPress={() => void WebBrowser.openBrowserAsync(`https://solscan.io/tx/${status.signature}`)} />
              ) : null}
            </Group>
            {status.state === 'waiting' ? (
              <View style={{ paddingHorizontal: GUTTER, marginBottom: 8 }}>
                <Button
                  title={nfc === 'writing' ? 'Hold an NFC tag to your phone…' : nfc === 'done' ? 'Written. Tap the tag to pay' : 'Write to NFC tag'}
                  kind="tinted"
                  icon="radio-outline"
                  busy={nfc === 'writing'}
                  onPress={() => {
                    setNfc('writing')
                    void stopHceShare()
                      .then(() => writeLinkToTag(shareUrl ?? req.url))
                      .then(() => {
                        setNfc('done')
                        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
                      })
                      .catch((e) => setNfc(formatError(e)))
                  }}
                />
                {nfc !== 'idle' && nfc !== 'writing' && nfc !== 'done' ? <Text style={styles.error}>{nfc}</Text> : null}
              </View>
            ) : null}
            <GroupFooter text={`Anyone can scan this with Wose and pay with any token they hold. It arrives here as ${req.token.symbol}. Other Solana Pay wallets pay ${req.token.symbol} directly. The Blink works in any blink-enabled wallet or link.`} />

            <View style={styles.actions}>
              <Button title="Share" kind="tinted" icon="share-outline" style={{ flex: 1 }} onPress={() => void Share.share({ message: qrKind === 'pay' ? req.url : blinkWebLink(req.blinkUrl) })} />
              <Button
                title={status.state === 'paid' ? 'New request' : 'Cancel'}
                kind={status.state === 'paid' ? 'filled' : 'tinted'}
                style={{ flex: 1 }}
                onPress={() => {
                  setReq(null)
                  setNfc('idle')
                  setAmountText('')
                  setNote('')
                }}
              />
            </View>
          </>
        ) : (
          <>
            <Pressable onPress={() => setTokenPicker(true)} style={styles.currency}>
              {token ? <TokenLogo uri={token.imageUrl} size={22} /> : null}
              <Text style={styles.currencyText}>{token ? token.symbol : 'Choose a token'}</Text>
              <Ionicons name="chevron-down" size={15} color={colors.inkSoft} />
            </Pressable>

            <View style={styles.amountBox}>
              <TextInput
                value={amountText}
                onChangeText={(t) => {
                  const re = new RegExp(`^\\d*\\.?\\d{0,${decimals ?? 6}}$`)
                  if (re.test(t)) setAmountText(t)
                }}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.inkFaint}
                style={styles.amountInput}
                editable={!!token && decimals !== null}
              />
            </View>
            {meta.error ? (
              <ErrorState message={meta.error} onRetry={() => void meta.reload()} />
            ) : (
              <Pressable onPress={() => setPicker(true)}>
                <Text style={styles.convert}>
                  {!token
                    ? 'Pick the token you want to be paid in'
                    : fiatValue !== null && currency
                      ? `≈ ${money(fiatValue, currency)}`
                      : currency
                        ? priceUsd === null && meta.data
                          ? 'CoinGecko has no price for this token'
                          : ' '
                        : 'Choose a currency to see the value'}
                </Text>
              </Pressable>
            )}
            <Group style={{ marginTop: 22 }}>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="Add a note (optional)"
                placeholderTextColor={colors.inkFaint}
                style={styles.note}
                maxLength={80}
              />
            </Group>

            <View style={{ paddingHorizontal: GUTTER, marginTop: 24 }}>
              <Button title="Create payment request" icon="qr-code-outline" disabled={!raw || raw <= 0n} onPress={create} />
            </View>
            <Attribution />
          </>
        )}
      </ScrollView>
      <TokenPicker visible={tokenPicker} onClose={() => setTokenPicker(false)} onPick={(t) => { setToken(t); setAmountText('') }} title="Get paid in" />
      <CurrencyPicker visible={picker} current={currency} onClose={() => setPicker(false)} />
    </View>
  )
}

const styles = StyleSheet.create({
  currency: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'center', backgroundColor: colors.fill, paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.pill, marginTop: 20 },
  currencyText: { ...type.headline, color: colors.ink },
  amountBox: { alignItems: 'center', marginTop: 18 },
  amountInput: { fontSize: 56, fontFamily: font.displayHeavy, color: colors.ink, textAlign: 'center', minWidth: 120, paddingVertical: 0 },
  convert: { ...type.body, color: colors.inkSoft, textAlign: 'center', marginTop: 6 },
  note: { ...type.body, color: colors.ink, paddingHorizontal: GUTTER, height: 50 },
  qrWrap: { alignItems: 'center', paddingTop: 16, paddingBottom: 22 },
  qrCard: { padding: 18, backgroundColor: colors.white, borderRadius: radius.xl },
  big: { fontSize: 34, fontFamily: font.displayHeavy, color: colors.ink, marginTop: 18 },
  sub: { ...type.subhead, color: colors.inkSoft, marginTop: 2 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.warn },
  waitingText: { ...type.subhead, fontFamily: font.semibold, color: colors.inkSoft, textAlign: 'center', paddingHorizontal: 24 },
  nfcPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.fill, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, marginTop: 10 },
  nfcPillText: { ...type.footnote, fontFamily: font.semibold, color: colors.inkSoft },
  error: { ...type.footnote, color: colors.down, marginTop: 8, paddingHorizontal: 24, textAlign: 'center' },
  paid: { alignItems: 'center', paddingVertical: 20 },
  paidTitle: { ...type.title1, color: colors.ink, marginTop: 8 },
  paidText: { ...type.subhead, color: colors.inkSoft, marginTop: 4 },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: GUTTER, marginTop: 22 },
})
