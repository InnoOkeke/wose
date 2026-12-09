// Wallet PnL from CoinGecko's onchain wallet endpoint (Analyst plan and above).
type Cg = <T>(path: string) => Promise<T>

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export async function walletPnl(cg: Cg, network: string, wallet: string) {
  const res = await cg<any>(`/onchain/wallets/${wallet}/pnl?networks=${network}&per_page=300`)
  const a = res.data?.attributes ?? {}
  return {
    wallet,
    realizedUsd: num(a.total_realized_pnl_usd),
    unrealizedUsd: num(a.total_unrealized_pnl_usd),
    tokensTraded: num(a.total_tokens),
    tokens: (a.token_stats ?? []).map((t: any) => ({
      address: t.address,
      symbol: t.symbol ?? null,
      name: t.name ?? null,
      realizedUsd: num(t.realized_pnl_usd),
      unrealizedUsd: num(t.unrealized_pnl_usd),
      avgBuyUsd: num(t.average_buy_price_usd),
      avgSellUsd: num(t.average_sell_price_usd),
      buys: num(t.total_buy_count),
      sells: num(t.total_sell_count),
      boughtUsd: num(t.total_buy_usd),
      soldUsd: num(t.total_sell_usd),
    })),
    attribution: 'Data provided by CoinGecko',
  }
}
