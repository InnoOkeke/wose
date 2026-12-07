import { address } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Image, RefreshControl, ScrollView, Text, View } from 'react-native'
import { Attribution, Button, Card, ErrorText, usd } from '../../components/ui'
import { api, TokenInfo } from '../../lib/api'
import { SOL_DECIMALS, SOL_MINT } from '../../lib/config'
import { formatError } from '../../utils/format-error'

const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'

interface Holding {
  mint: string
  amount: number
  info: TokenInfo | null
}

export default function Portfolio() {
  const { account, connect, disconnect, client } = useMobileWallet()
  const [holdings, setHoldings] = useState<Holding[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    setError(null)
    try {
      const owner = account.address
      const rpc = client.rpc
      const balances = new Map<string, number>()

      const sol = await rpc.getBalance(owner).send()
      balances.set(SOL_MINT, Number(sol.value) / 10 ** SOL_DECIMALS)

      for (const programId of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
        const res = await rpc
          .getTokenAccountsByOwner(owner, { programId: address(programId) }, { encoding: 'jsonParsed' })
          .send()
        for (const a of res.value) {
          const info = (a.account.data as any).parsed.info
          const ui = Number(info.tokenAmount.uiAmountString)
          if (ui > 0) balances.set(info.mint, (balances.get(info.mint) ?? 0) + ui)
        }
      }

      const mints = [...balances.keys()]
      const infos = new Map<string, TokenInfo>()
      for (let i = 0; i < mints.length; i += 30) {
        const res = await api.tokens(mints.slice(i, i + 30))
        res.tokens.forEach((t) => infos.set(t.address, t))
      }

      setHoldings(mints.map((m) => ({ mint: m, amount: balances.get(m) ?? 0, info: infos.get(m) ?? null })))
    } catch (e) {
      setError(formatError(e))
    } finally {
      setLoading(false)
    }
  }, [account, client])

  useEffect(() => {
    if (account) void load()
    else setHoldings(null)
  }, [account, load])

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(formatError(e))
    } finally {
      setBusy(false)
    }
  }

  if (!account) {
    return (
      <View className="flex-1 items-center justify-center px-8">
        <Text className="text-clay-500 text-5xl font-extrabold mb-2">Wose</Text>
        <Text className="text-ink-soft text-center mb-8">Connect your wallet to see your holdings.</Text>
        <Button title="Connect wallet" onPress={() => void run(connect)} busy={busy} />
        <ErrorText message={error} />
      </View>
    )
  }

  const rows = (holdings ?? [])
    .map((h) => ({ ...h, value: h.info?.priceUsd ? h.amount * Number(h.info.priceUsd) : null }))
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1))
  const total = rows.reduce((sum, r) => sum + (r.value ?? 0), 0)

  return (
    <ScrollView
      contentContainerClassName="p-4"
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor="#c4572f" />}
    >
      <Text className="text-ink-soft">Total value</Text>
      <Text className="text-ink text-4xl font-extrabold mb-1">{holdings ? usd(total) : '...'}</Text>
      <Text className="text-ink-soft text-xs mb-4">{account.address.toString()}</Text>

      {loading && !holdings ? <ActivityIndicator color="#c4572f" /> : null}
      <ErrorText message={error} />

      {rows.map((r) => (
        <Card key={r.mint}>
          <View className="flex-row items-center">
            {r.info?.imageUrl ? <Image source={{ uri: r.info.imageUrl }} className="w-10 h-10 rounded-full mr-3" /> : <View className="w-10 h-10 rounded-full bg-sand-300 mr-3" />}
            <View className="flex-1">
              <Text className="text-ink font-semibold">{r.info?.symbol ?? `${r.mint.slice(0, 4)}...${r.mint.slice(-4)}`}</Text>
              <Text className="text-ink-soft text-xs">
                {r.amount.toLocaleString('en-US', { maximumFractionDigits: 6 })}
                {r.info?.name ? ` · ${r.info.name}` : ' · not priced by CoinGecko'}
              </Text>
            </View>
            <Text className="text-ink font-semibold">{usd(r.value)}</Text>
          </View>
        </Card>
      ))}
      {holdings && rows.length === 0 ? <Text className="text-ink-soft">This wallet holds no tokens.</Text> : null}

      <View className="mt-4">
        <Button title="Disconnect" variant="secondary" onPress={() => void run(disconnect)} busy={busy} />
      </View>
      <Attribution />
    </ScrollView>
  )
}
