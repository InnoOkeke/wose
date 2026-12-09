// Market data endpoints: trending/new pools, search, charts, tokenized stocks.
// Every value comes from CoinGecko. Missing values are returned as null, never guessed.

export interface MarketToken {
  address: string
  name: string | null
  symbol: string
  imageUrl: string | null
}

export interface MarketRow {
  poolAddress: string
  poolName: string
  dex: string | null
  token: MarketToken
  priceUsd: number | null
  change1h: number | null
  change24h: number | null
  volume24h: number | null
  liquidityUsd: number | null
  marketCapUsd: number | null
  fdvUsd: number | null
  txns24h: number | null
  createdAt: string | null
}

export function n(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const x = Number(v)
  return Number.isFinite(x) ? x : null
}

// Turns a CoinGecko pools response (with include=base_token,dex) into rows keyed on the base token.
export function poolsToRows(res: any): MarketRow[] {
  const included = new Map<string, any>()
  for (const inc of res.included ?? []) included.set(`${inc.type}:${inc.id}`, inc)

  const seen = new Set<string>()
  const rows: MarketRow[] = []
  for (const p of res.data ?? []) {
    const a = p.attributes ?? {}
    const baseId = p.relationships?.base_token?.data?.id
    const base = included.get(`token:${baseId}`)?.attributes
    // Only rows where CoinGecko returned the token itself. Nothing is guessed from the pool name.
    if (!base?.address || !base.symbol || seen.has(base.address)) continue
    seen.add(base.address)

    const dexId = p.relationships?.dex?.data?.id
    const dex = included.get(`dex:${dexId}`)?.attributes?.name ?? null
    const tx = a.transactions?.h24
    rows.push({
      poolAddress: a.address,
      poolName: a.name,
      dex,
      token: {
        address: base.address,
        name: base.name ?? null,
        symbol: base.symbol,
        imageUrl: base.image_url && base.image_url !== 'missing.png' ? base.image_url : null,
      },
      priceUsd: n(a.base_token_price_usd),
      change1h: n(a.price_change_percentage?.h1),
      change24h: n(a.price_change_percentage?.h24),
      volume24h: n(a.volume_usd?.h24),
      liquidityUsd: n(a.reserve_in_usd),
      marketCapUsd: n(a.market_cap_usd),
      fdvUsd: n(a.fdv_usd),
      txns24h: n(tx?.buys) !== null && n(tx?.sells) !== null ? (n(tx.buys) as number) + (n(tx.sells) as number) : null,
      createdAt: a.pool_created_at ?? null,
    })
  }
  return rows
}

// Chart timeframes. Each maps to a CoinGecko OHLCV timeframe, aggregate and candle count.
export const TIMEFRAMES: Record<string, { timeframe: 'minute' | 'hour' | 'day'; aggregate: number; limit: number }> = {
  '1H': { timeframe: 'minute', aggregate: 1, limit: 60 },
  '1D': { timeframe: 'minute', aggregate: 15, limit: 96 },
  '1W': { timeframe: 'hour', aggregate: 4, limit: 42 },
  '1M': { timeframe: 'day', aggregate: 1, limit: 30 },
  '1Y': { timeframe: 'day', aggregate: 1, limit: 365 },
}

export function ohlcvToSeries(res: any): { t: number; o: number; h: number; l: number; c: number; v: number }[] {
  const list: number[][] = res.data?.attributes?.ohlcv_list ?? []
  return list
    .map(([t, o, h, l, c, v]) => ({ t: t * 1000, o, h, l, c, v }))
    .filter((p) => Number.isFinite(p.c))
    .sort((a, b) => a.t - b.t)
}
