import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { api, tokensBatched, TokenInfo } from './api'
import { SOL_MINT } from './config'
import { shortAddress } from './format'
import { useAsync } from './hooks'
import { movers, Mover } from './movers'
import { allBalances, Balance, Rpc, scanInputs } from './wallet'

export interface Holding extends Balance {
  info: TokenInfo | null
  value: number | null
  change: number | null
}

// Live holdings of the connected wallet, priced with CoinGecko. Null owner means no wallet.
export function useHoldings() {
  const { account, client } = useMobileWallet()
  const owner = account?.address
  return useAsync(async () => (owner ? loadHoldings(client.rpc as unknown as Rpc, owner) : null), [owner, client], !!owner)
}

// Holdings of any wallet, priced with CoinGecko. Also used by the home-screen widget.
export async function loadHoldings(rpc: Rpc, owner: string): Promise<Holding[]> {
  const [balances, sol] = await Promise.all([allBalances(rpc, owner as never), api.sol()])
  const infos = await tokensBatched(balances.map((b) => b.mint))
  const holdings: Holding[] = balances.map((b) => {
    const info = infos.get(b.mint) ?? null
    const p = info?.priceUsd ? Number(info.priceUsd) : null
    return { ...b, info, value: p !== null ? b.amount * p : null, change: b.mint === SOL_MINT ? sol.change24h : (info?.change24h ?? null) }
  })
  holdings.sort((a, b) => (b.value ?? -1) - (a.value ?? -1))
  return holdings
}

export interface Summary {
  priced: Holding[]
  unpriced: Holding[]
  total: number
  change: number | null
  changeUsd: number | null
  moved: Mover[]
}

// Totals and today's change, from holdings that have a price and a 24h change.
export function summarize(holdings: Holding[]): Summary {
  const priced = holdings.filter((h) => h.value !== null)
  const unpriced = holdings.filter((h) => h.value === null)
  const total = priced.reduce((s, h) => s + (h.value as number), 0)
  const withChange = priced.filter((h) => h.change !== null)
  const prevTotal = withChange.reduce((s, h) => s + (h.value as number) / (1 + (h.change as number) / 100), 0)
  const nowTotal = withChange.reduce((s, h) => s + (h.value as number), 0)
  return {
    priced,
    unpriced,
    total,
    change: prevTotal > 0 ? ((nowTotal - prevTotal) / prevTotal) * 100 : null,
    changeUsd: prevTotal > 0 ? nowTotal - prevTotal : null,
    moved: movers(priced.map((h) => ({ mint: h.mint, symbol: h.info?.symbol ?? shortAddress(h.mint), value: h.value, change: h.change }))),
  }
}

// Wallet security scan: approvals, risky and frozen tokens, and rent that can be reclaimed.
export function useHealth() {
  const { account, client } = useMobileWallet()
  return useAsync(
    async () => {
      if (!account) return null
      const inputs = await scanInputs(client.rpc, account.address)
      return api.health({ owner: account.address, accounts: inputs.accounts, mints: inputs.mints })
    },
    [account?.address, client],
    !!account,
  )
}