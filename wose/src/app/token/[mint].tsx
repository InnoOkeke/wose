import { getTransactionDecoder, getTransactionEncoder } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Image, ScrollView, Text, TextInput, View } from 'react-native'
import { fromByteArray, toByteArray } from 'react-native-quick-base64'
import { Attribution, Badge, Button, Card, ErrorText, LEVEL_STYLE, usd } from '../../components/ui'
import { toBaseUnits } from '../../lib/address'
import { api, TokenCheck } from '../../lib/api'
import { SOL_DECIMALS, SOL_MINT } from '../../lib/config'
import { formatError } from '../../utils/format-error'

function signalValue(id: string, v: string | number | null): string {
  if (v === null) return ''
  if (id === 'liquidity') return usd(v)
  if (id === 'pool_age') {
    const h = Number(v)
    return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`
  }
  if (id === 'top10' || id === 'top1' || id === 'sell_pressure') return `${v}%`
  return String(v)
}

export default function TokenScreen() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const { account, connect, signTransaction } = useMobileWallet()
  const [check, setCheck] = useState<TokenCheck | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [buyError, setBuyError] = useState<string | null>(null)
  const [signature, setSignature] = useState<string | null>(null)

  const load = useCallback(async () => {
    setCheck(null)
    setLoadError(null)
    try {
      setCheck(await api.checkToken(mint))
    } catch (e) {
      setLoadError(formatError(e))
    }
  }, [mint])

  useEffect(() => {
    void load()
  }, [load])

  async function buy() {
    if (!check) return
    setBusy(true)
    setBuyError(null)
    setSignature(null)
    try {
      const wallet = account ?? (await connect())
      const lamports = toBaseUnits(amount, SOL_DECIMALS)
      if (lamports === null || lamports <= 0n) throw new Error('Enter a valid SOL amount.')

      const order = await api.swapOrder({
        inputMint: SOL_MINT,
        outputMint: check.mint,
        amount: lamports.toString(),
        taker: wallet.address,
      })
      if (!order.transaction) {
        throw new Error(order.errorMessage ?? 'Jupiter could not build a swap transaction for this token.')
      }

      const tx = getTransactionDecoder().decode(toByteArray(order.transaction))
      const signed = await signTransaction(tx)
      const signedBase64 = fromByteArray(new Uint8Array(getTransactionEncoder().encode(signed)))

      const result = await api.swapExecute({ signedTransaction: signedBase64, requestId: order.requestId })
      if (result.status !== 'Success') {
        throw new Error(result.error ?? `Swap failed with code ${result.code}`)
      }
      setSignature(result.signature)
    } catch (e) {
      setBuyError(formatError(e))
    } finally {
      setBusy(false)
    }
  }

  if (loadError) {
    return (
      <View className="flex-1 p-4">
        <Text className="text-clay-700 mb-4">{loadError}</Text>
        <Button title="Try again" onPress={() => void load()} />
      </View>
    )
  }

  if (!check) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator color="#c4572f" size="large" />
      </View>
    )
  }

  return (
    <ScrollView contentContainerClassName="p-4" keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: check.symbol }} />
      <View className="flex-row items-center mb-4">
        {check.imageUrl ? <Image source={{ uri: check.imageUrl }} className="w-14 h-14 rounded-full mr-3" /> : null}
        <View className="flex-1">
          <Text className="text-ink text-2xl font-extrabold">{check.name}</Text>
          <Text className="text-ink-soft">
            {check.symbol} · {usd(check.priceUsd)}
          </Text>
        </View>
      </View>

      <Card>
        <Badge level={check.verdict} />
        <Text className="text-ink mt-2">
          {check.verdict === 'ok'
            ? 'No major red flags in the data CoinGecko has.'
            : check.verdict === 'warn'
              ? 'Some signals need your attention before you buy.'
              : 'Serious red flags. You could lose everything you put in.'}
        </Text>
      </Card>

      <Card>
        <Text className="text-ink-soft text-xs mb-1">Market cap {usd(check.marketCapUsd)}</Text>
        <Text className="text-ink-soft text-xs mb-1">24h volume {usd(check.volume24hUsd)}</Text>
        <Text className="text-ink-soft text-xs">Liquidity {usd(check.liquidityUsd)}</Text>
      </Card>

      {check.signals.map((s) => (
        <Card key={s.id}>
          <View className="flex-row justify-between items-center mb-1">
            <Text className="text-ink font-semibold">{s.label}</Text>
            <Badge level={s.level} text={signalValue(s.id, s.value) || LEVEL_STYLE[s.level].label} />
          </View>
          <Text className="text-ink-soft">{s.detail}</Text>
        </Card>
      ))}

      <Card>
        <Text className="text-ink font-semibold mb-2">Buy with SOL</Text>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          placeholder="Amount in SOL"
          placeholderTextColor="#7a6454"
          keyboardType="decimal-pad"
          className="bg-sand-100 border border-sand-200 rounded-xl px-4 py-3 text-ink mb-3"
        />
        <Button
          title={account ? (check.verdict === 'danger' ? 'Buy anyway' : 'Buy') : 'Connect wallet and buy'}
          onPress={() => void buy()}
          busy={busy}
          disabled={!amount.trim()}
        />
        <ErrorText message={buyError} />
        {signature ? <Text className="text-emerald-800 mt-3">Swap confirmed. Signature: {signature}</Text> : null}
      </Card>

      <Attribution />
    </ScrollView>
  )
}
