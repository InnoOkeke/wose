import { Ionicons } from '@expo/vector-icons'
import { getTransactionDecoder, getTransactionEncoder } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { Image } from 'expo-image'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useState } from 'react'
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { fromByteArray, toByteArray } from 'react-native-quick-base64'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FindingList, GateBanner, HoldButton } from '../components/guard'
import { Button, ErrorState, GroupFooter, GUTTER, NavBar, Skeleton, TokenLogo } from '../components/primitives'
import { api, Blink, BlinkAction, BlinkTx, TokenInfo } from '../lib/api'
import { SOL_MINT } from '../lib/config'
import { amount, shortAddress } from '../lib/format'
import { useAsync } from '../lib/hooks'
import { colors, radius, type, W } from '../theme'
import { formatError } from '../utils/format-error'

type Review = Extract<BlinkTx, { kind: 'transaction' }>

// Opens a Solana Action (blink), then reviews the exact transaction it returns before signing.
export default function BlinkScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const params = useLocalSearchParams<{ url?: string }>()
  const [input, setInput] = useState(params.url ?? '')
  const [url, setUrl] = useState(params.url ?? '')
  const blink = useAsync(() => api.blink(url), [url], !!url)

  async function paste() {
    const text = (await Clipboard.getStringAsync()).replace(/\s+/g, '')
    if (text) {
      setInput(text)
      setUrl(text)
    }
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior="padding">
      <NavBar top={insets.top} title="Blink" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
        <View style={styles.field}>
          <Ionicons name="flash-outline" size={18} color={colors.inkFaint} />
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Paste a blink or Action link"
            placeholderTextColor={colors.inkFaint}
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            onSubmitEditing={() => setUrl(input.replace(/\s+/g, ''))}
          />
          <Pressable onPress={() => void paste()} hitSlop={8} style={styles.pasteBtn}>
            <Text style={styles.pasteText}>Paste</Text>
          </Pressable>
        </View>

        {!url ? (
          <GroupFooter text="Wose opens the Action, simulates the exact transaction and checks it for wallet drainer tricks before you sign." />
        ) : blink.loading ? (
          <View style={[styles.card, { gap: 12 }]}>
            <Skeleton w="100%" h={180} r={14} />
            <Skeleton w="60%" h={18} />
            <Skeleton w="90%" h={12} />
          </View>
        ) : blink.error ? (
          <ErrorState message={blink.error} onRetry={() => void blink.reload()} />
        ) : blink.data ? (
          <ActionCard b={blink.data} onOpen={(next) => {
            setInput(next)
            setUrl(next)
          }} />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function ActionCard({ b, onOpen }: { b: Blink; onOpen: (url: string) => void }) {
  const [broken, setBroken] = useState(false)
  return (
    <View style={styles.card}>
      {b.icon && !broken ? <Image source={{ uri: b.icon }} style={styles.icon} contentFit="cover" onError={() => setBroken(true)} /> : null}
      <View style={styles.host}>
        <Ionicons name="lock-closed" size={11} color={colors.inkSoft} />
        <Text style={styles.hostText}>{b.host}</Text>
      </View>
      {b.title ? <Text style={styles.title}>{b.title}</Text> : null}
      {b.description ? <Text style={styles.desc}>{b.description}</Text> : null}
      {b.error ? <Text style={styles.error}>{b.error}</Text> : null}
      <View style={{ gap: 10, marginTop: 14 }}>
        {b.actions.map((a, i) => (
          <ActionButton key={`${a.href}-${i}`} b={b} a={a} disabled={b.disabled} onOpen={onOpen} />
        ))}
      </View>
    </View>
  )
}

function ActionButton({ b, a, disabled, onOpen }: { b: Blink; a: BlinkAction; disabled: boolean; onOpen: (url: string) => void }) {
  const { account, connect } = useMobileWallet()
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [review, setReview] = useState<Review | null>(null)
  const missing = a.parameters.some((p) => p.required && !values[p.name]?.trim())

  async function run() {
    setError(null)
    setMessage(null)
    if (a.type === 'external-link') return void WebBrowser.openBrowserAsync(a.href)
    if (a.type === 'inline-link') return onOpen(a.href)
    setBusy(true)
    try {
      const owner = account?.address ?? (await connect()).address
      const res = await api.blinkTransaction({ actionUrl: b.url, href: a.href, account: owner, values })
      if (res.kind === 'message') setMessage(res.message)
      else {
        if (res.gate === 'block') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
        else if (res.gate === 'danger') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
        setReview(res)
      }
    } catch (e) {
      setError(formatError(e))
    } finally {
      setBusy(false)
    }
  }

  if (review) return <ReviewPanel review={review} onCancel={() => setReview(null)} />

  return (
    <View style={{ gap: 8 }}>
      {a.parameters.map((p) =>
        p.options.length ? (
          <View key={p.name} style={styles.options}>
            {p.label ? <Text style={styles.paramLabel}>{p.label}</Text> : null}
            <View style={styles.chips}>
              {p.options.map((o) => {
                const on = values[p.name] === o.value
                return (
                  <Pressable key={o.value} onPress={() => setValues((v) => ({ ...v, [p.name]: o.value }))} style={[styles.chip, on && styles.chipOn]}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
                  </Pressable>
                )
              })}
            </View>
          </View>
        ) : (
          <TextInput
            key={p.name}
            value={values[p.name] ?? ''}
            onChangeText={(t) => setValues((v) => ({ ...v, [p.name]: t }))}
            placeholder={p.label ?? p.name}
            placeholderTextColor={colors.inkFaint}
            keyboardType={p.type === 'number' ? 'decimal-pad' : p.type === 'email' ? 'email-address' : 'default'}
            autoCapitalize="none"
            style={styles.param}
          />
        ),
      )}
      <Button title={a.label} busy={busy} disabled={disabled || missing} kind={a.type === 'external-link' ? 'tinted' : 'filled'} onPress={() => void run()} />
      {a.external ? <Text style={styles.note}>Runs on {new URL(a.href).hostname}</Text> : null}
      {message ? <Text style={styles.message}>{message}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  )
}

function ReviewPanel({ review, onCancel }: { review: Review; onCancel: () => void }) {
  const { signTransaction } = useMobileWallet()
  const [phase, setPhase] = useState<'review' | 'signing' | 'sending' | 'done'>('review')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ signature: string; status: string } | null>(null)
  const mints = review.simulation.changes.map((c) => c.mint)
  const tokens = useAsync(() => api.tokens(mints).then((r) => new Map<string, TokenInfo>(r.tokens.map((t) => [t.address, t]))), [mints.join(',')], mints.length > 0)

  async function confirm() {
    setError(null)
    try {
      setPhase('signing')
      const tx = getTransactionDecoder().decode(toByteArray(review.transaction))
      const signed = await signTransaction(tx)
      setPhase('sending')
      const res = await api.sendSigned(fromByteArray(new Uint8Array(getTransactionEncoder().encode(signed))))
      if (res.status === 'failed') throw new Error(`Transaction failed on Solana: ${res.error}`)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setDone({ signature: res.signature, status: res.status })
      setPhase('done')
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      setError(formatError(e))
      setPhase('review')
    }
  }

  if (phase === 'done' && done) {
    return (
      <View style={styles.done}>
        <Ionicons name="checkmark-circle" size={44} color={colors.up} />
        <Text style={styles.doneTitle}>{done.status === 'confirmed' ? 'Confirmed on Solana' : 'Sent. Waiting for confirmation'}</Text>
        <Button title="View on Solscan" kind="tinted" icon="open-outline" onPress={() => void WebBrowser.openBrowserAsync(`https://solscan.io/tx/${done.signature}`)} style={{ alignSelf: 'stretch', marginTop: 14 }} />
      </View>
    )
  }

  const busy = phase === 'signing' || phase === 'sending'
  return (
    <View style={{ gap: 12 }}>
      <GateBanner gate={review.gate} />
      {review.message ? <Text style={styles.message}>{review.message}</Text> : null}
      {review.simulation.ok ? (
        <View style={styles.box}>
          <Text style={styles.boxLabel}>What changes in your wallet</Text>
          {review.simulation.changes.length ? (
            review.simulation.changes
              .slice()
              .sort((x, y) => x.change - y.change)
              .map((c) => {
                const t = tokens.data?.get(c.mint)
                return (
                  <View key={c.mint} style={styles.changeRow}>
                    <TokenLogo uri={t?.imageUrl} size={22} />
                    <Text style={styles.changeSym}>{c.mint === SOL_MINT ? 'SOL' : (t?.symbol ?? shortAddress(c.mint))}</Text>
                    <Text style={[styles.changeAmt, { color: c.change >= 0 ? colors.up : colors.down }]}>
                      {c.change >= 0 ? '+' : '−'}
                      {amount(Math.abs(c.change))}
                    </Text>
                  </View>
                )
              })
          ) : (
            <Text style={styles.boxNote}>No balance changes.</Text>
          )}
          <Text style={styles.boxNote}>
            From Solana simulating this exact transaction. Built by {review.host}, touches {review.programs.length} program{review.programs.length === 1 ? '' : 's'}.
          </Text>
        </View>
      ) : null}
      <View style={[styles.box, { padding: 0, paddingVertical: 4 }]}>
        <FindingList findings={review.findings} />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {review.gate === 'block' ? (
        <Button title="Blocked for your safety" icon="hand-left" disabled onPress={() => undefined} />
      ) : review.gate === 'danger' && !busy ? (
        <HoldButton title="Hold to sign anyway" onConfirm={() => void confirm()} />
      ) : (
        <Button title={phase === 'signing' ? 'Approve in your wallet…' : phase === 'sending' ? 'Confirming on Solana…' : 'Sign and send'} busy={busy} onPress={() => void confirm()} />
      )}
      {!busy ? <Button title="Cancel" kind="plain" onPress={onCancel} /> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: GUTTER, marginTop: 8, paddingLeft: 14, paddingRight: 6, height: 50, borderRadius: radius.lg, backgroundColor: colors.surface },
  input: { flex: 1, ...type.body, color: colors.ink, paddingVertical: 0 },
  pasteBtn: { backgroundColor: colors.fill, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  pasteText: { ...type.footnote, fontFamily: W['600'], color: colors.accent },
  card: { marginHorizontal: GUTTER, marginTop: 16, padding: GUTTER, borderRadius: radius.xl, backgroundColor: colors.surface },
  icon: { width: '100%', aspectRatio: 1, borderRadius: 14, backgroundColor: colors.fill, marginBottom: 14 },
  host: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', backgroundColor: colors.fill, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  hostText: { ...type.caption, color: colors.inkSoft, fontFamily: W['600'] },
  title: { ...type.title3, color: colors.ink, marginTop: 10 },
  desc: { ...type.subhead, color: colors.inkSoft, marginTop: 4, lineHeight: 20 },
  error: { ...type.footnote, color: colors.down, marginTop: 6 },
  message: { ...type.subhead, color: colors.ink },
  note: { ...type.caption, color: colors.inkSoft, textAlign: 'center' },
  options: { gap: 6 },
  paramLabel: { ...type.footnote, color: colors.inkSoft, fontFamily: W['600'] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: colors.fill },
  chipOn: { backgroundColor: colors.accent },
  chipText: { ...type.subhead, color: colors.ink, fontFamily: W['600'] },
  chipTextOn: { color: colors.onAccent },
  param: { height: 46, borderRadius: radius.md, backgroundColor: colors.fill, paddingHorizontal: 14, ...type.body, color: colors.ink },
  box: { borderRadius: radius.lg, backgroundColor: colors.bg, padding: 12, gap: 8 },
  boxLabel: { ...type.footnote, color: colors.inkSoft, fontFamily: W['600'] },
  boxNote: { ...type.caption, color: colors.inkSoft },
  changeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  changeSym: { ...type.subhead, color: colors.ink, flex: 1 },
  changeAmt: { ...type.subhead, fontFamily: W['600'], fontVariant: ['tabular-nums'] },
  done: { alignItems: 'center', paddingVertical: 12 },
  doneTitle: { ...type.title3, color: colors.ink, marginTop: 8 },
})
