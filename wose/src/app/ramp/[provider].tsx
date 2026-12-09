import { Ionicons } from '@expo/vector-icons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CurrencyPicker } from '../../components/CurrencyPicker'
import { Button, EmptyState, ErrorState, GUTTER, Group, GroupFooter, NavBar, Row, Segmented, Skeleton, TokenLogo } from '../../components/primitives'
import { PickedToken, TokenPicker } from '../../components/TokenPicker'
import { api, RampMode, RampQuote } from '../../lib/api'
import { useCurrency } from '../../lib/currency'
import { shortAddress } from '../../lib/format'
import { useAsync } from '../../lib/hooks'
import { colors, font, radius, type } from '../../theme'
import { formatError } from '../../utils/format-error'

const MODE_LABEL: Record<RampMode, string> = { buy: 'Buy', sell: 'Sell' }

export default function RampProvider() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { provider: id, mode: pMode, asset: pAsset, fiat: pFiat } = useLocalSearchParams<{ provider: string; mode?: string; asset?: string; fiat?: string }>()
  const { account } = useMobileWallet()
  const { currency } = useCurrency()
  const res = useAsync(() => api.rampProviders().then((r) => r.providers.find((p) => p.id === id) ?? null), [id])
  const p = res.data

  const [mode, setMode] = useState<RampMode | null>(pMode === 'buy' || pMode === 'sell' ? pMode : null)
  const [asset, setAsset] = useState<string | null>(pAsset || null)
  const [fiat, setFiat] = useState<string | null>(pFiat || null)
  const [token, setToken] = useState<PickedToken | null>(null)
  const [amount, setAmount] = useState('')
  const [tokenPicker, setTokenPicker] = useState(false)
  const [currencyPicker, setCurrencyPicker] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [quote, setQuote] = useState<RampQuote | null>(null)

  if (res.error) {
    return (
      <Shell top={insets.top} title="Buy / Sell" onBack={() => router.back()}>
        <ErrorState message={res.error} onRetry={() => void res.reload()} />
      </Shell>
    )
  }
  if (!p) {
    return (
      <Shell top={insets.top} title="Buy / Sell" onBack={() => router.back()}>
        {res.loading ? <Skeleton w="90%" h={160} r={14} style={{ margin: GUTTER }} /> : <EmptyState icon="alert-circle-outline" title="Unknown provider" text="This provider is not available." />}
      </Shell>
    )
  }

  const m = mode ?? p.modes[0]
  const isFiatIn = m === 'buy'
  // Providers with a fixed list pick from it; the rest take any token and the user's currency.
  const a = asset ?? p.assets?.[0] ?? token?.symbol ?? null
  const f = fiat ?? p.fiats?.[0] ?? currency?.toUpperCase() ?? null
  const needsToken = !p.assets && !pAsset
  const amountNum = Number(amount)
  const ready = !!account && !!f && !!a && amountNum > 0 && (!needsToken || !!token)

  function reset() {
    setQuote(null)
    setError(null)
  }

  async function getQuote() {
    if (!ready || !f || !a) return
    setBusy(true)
    reset()
    try {
      setQuote(await api.rampQuote({ provider: p!.id, mode: m, fiat: f, asset: a, amount }))
    } catch (e) {
      setError(formatError(e))
    } finally {
      setBusy(false)
    }
  }

  async function start() {
    if (!ready || !f || !a || !account) return
    setBusy(true)
    setError(null)
    try {
      const s = await api.rampSession({ provider: p!.id, mode: m, wallet: account.address, fiat: f, asset: a, mint: token?.mint ?? null, amount })
      await WebBrowser.openBrowserAsync(s.url)
    } catch (e) {
      setError(formatError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell top={insets.top} title={p.name} onBack={() => router.back()}>
      {!p.configured ? (
        <View style={styles.notice}>
          <Ionicons name="information-circle-outline" size={18} color={colors.warn} />
          <Text style={styles.noticeText}>
            {p.name} is not set up yet. The Worker is missing {p.missing.join(', ')}. You can fill in the flow, but orders will not start until it is.
          </Text>
        </View>
      ) : null}

      {p.modes.length > 1 && !pMode ? (
        <Segmented
          style={{ marginHorizontal: GUTTER, marginTop: 16 }}
          options={p.modes.map((k) => ({ key: k, label: MODE_LABEL[k] }))}
          value={m}
          onChange={(k) => {
            setMode(k)
            setAmount('')
            reset()
          }}
        />
      ) : null}

      <Text style={styles.label}>{isFiatIn ? 'You pay' : 'You sell'}</Text>
      <View style={styles.amountRow}>
        <TextInput
          value={amount}
          onChangeText={(t) => {
            if (/^\d*\.?\d{0,8}$/.test(t)) {
              setAmount(t)
              reset()
            }
          }}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={colors.inkFaint}
          style={styles.amountInput}
        />
        <Text style={styles.amountUnit}>{isFiatIn ? (f ?? '') : (a ?? '')}</Text>
      </View>

      <Group style={{ marginTop: 18 }}>
        {p.fiats ? (
          <ChipRow title="Currency" options={p.fiats} value={f} onChange={(v) => { setFiat(v); reset() }} />
        ) : (
          <Row title="Currency" value={currency ? currency.toUpperCase() : 'Choose'} chevron onPress={() => setCurrencyPicker(true)} />
        )}
        {p.assets ? (
          <ChipRow title="Crypto" options={p.assets} value={a} onChange={(v) => { setAsset(v); reset() }} />
        ) : (
          <Row
            divider
            title="Crypto"
            right={
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {token ? <TokenLogo uri={token.imageUrl} size={22} /> : null}
                <Text style={styles.value}>{token ? token.symbol : 'Choose a token'}</Text>
              </View>
            }
            chevron
            onPress={() => setTokenPicker(true)}
          />
        )}
        <Row divider title="Wallet" value={account ? shortAddress(account.address, 5) : 'Not connected'} />
      </Group>
      {!account ? <GroupFooter text="Connect your wallet on the Wallet tab. Crypto is sent to, or taken from, this wallet." /> : null}

      {quote ? (
        <Group style={{ marginTop: 18 }}>
          <Row title="You pay" value={`${quote.payAmount} ${quote.payAsset}`} />
          <Row divider title="You receive" value={`${quote.receiveAmount} ${quote.receiveAsset}`} />
          <Row divider title="Rate" value={quote.rate} />
          <Row divider title="Fee" value={`${quote.fee} ${quote.feeAsset}`} />
        </Group>
      ) : null}
      {quote ? <GroupFooter text="Indicative quote from the provider. The final rate can differ slightly." /> : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <View style={{ paddingHorizontal: GUTTER, marginTop: 22, gap: 10 }}>
        {p.kind === 'form' && !quote ? (
          <Button title="Get quote" icon="pricetag-outline" busy={busy} disabled={!ready} onPress={() => void getQuote()} />
        ) : (
          <Button title={p.kind === 'hosted' ? `Continue to ${p.name}` : 'Continue'} icon="arrow-forward" busy={busy} disabled={!ready} onPress={() => void start()} />
        )}
      </View>

      <TokenPicker visible={tokenPicker} onClose={() => setTokenPicker(false)} onPick={(t) => { setToken(t); setAsset(t.symbol); reset() }} title={isFiatIn ? 'Token to buy' : 'Token to sell'} />
      <CurrencyPicker visible={currencyPicker} current={currency} onClose={() => { setCurrencyPicker(false); setFiat(null); reset() }} />
    </Shell>
  )
}

function Shell({ top, title, onBack, children }: { top: number; title: string; onBack: () => void; children: React.ReactNode }) {
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NavBar top={top} title={title} onBack={onBack} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  )
}

function ChipRow({ title, options, value, onChange }: { title: string; options: string[]; value: string | null; onChange: (v: string) => void }) {
  return (
    <View style={styles.chipRow}>
      <Text style={styles.chipTitle}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: GUTTER }}>
        {options.map((o) => (
          <Pressable key={o} onPress={() => onChange(o)} style={[styles.chip, o === value && styles.chipOn]}>
            <Text style={[styles.chipText, o === value && { color: colors.onAccent }]}>{o}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', gap: 8, marginHorizontal: GUTTER, marginTop: 16, padding: 12, borderRadius: radius.lg, backgroundColor: colors.fill },
  noticeText: { ...type.footnote, color: colors.inkSoft, flex: 1 },
  label: { ...type.footnote, color: colors.inkSoft, textAlign: 'center', marginTop: 24 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 8, marginTop: 6 },
  amountInput: { fontSize: 52, fontFamily: font.displayHeavy, color: colors.ink, textAlign: 'right', minWidth: 80, paddingVertical: 0 },
  amountUnit: { ...type.title2, color: colors.inkSoft },
  value: { ...type.body, color: colors.inkSoft },
  error: { ...type.footnote, color: colors.down, textAlign: 'center', paddingHorizontal: 24, marginTop: 16 },
  chipRow: { paddingLeft: GUTTER, paddingVertical: 12, gap: 8 },
  chipTitle: { ...type.body, color: colors.ink },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.fill },
  chipOn: { backgroundColor: colors.accent },
  chipText: { ...type.subhead, fontFamily: font.semibold, color: colors.ink },
})
