// Sector view from CoinGecko coin categories.
type Cg = <T>(path: string) => Promise<T>

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export async function sectors(cg: Cg, minMcap: number) {
  const res = await cg<any[]>('/coins/categories?order=market_cap_desc')
  const list = res
    .map((c) => ({
      id: c.id as string,
      name: c.name as string,
      marketCapUsd: num(c.market_cap),
      change24h: num(c.market_cap_change_24h),
      volume24h: num(c.volume_24h),
      topImages: (c.top_3_coins ?? []).filter((u: unknown) => typeof u === 'string' && u.startsWith('https://')),
      solana: /solana/i.test(c.id) || /solana/i.test(c.name),
    }))
    // Small or stale categories make noisy movers; keep sectors with real size and a 24h change.
    .filter((c) => c.marketCapUsd !== null && c.marketCapUsd >= minMcap && c.change24h !== null)
  return { sectors: list, minMarketCapUsd: minMcap, attribution: 'Data provided by CoinGecko' }
}

export async function sectorCoins(cg: Cg, id: string) {
  const res = await cg<any[]>(
    `/coins/markets?vs_currency=usd&category=${encodeURIComponent(id)}&order=market_cap_desc&per_page=100&page=1&sparkline=true&price_change_percentage=24h`,
  )
  return {
    id,
    coins: res.map((c) => ({
      id: c.id,
      name: c.name,
      symbol: String(c.symbol).toUpperCase(),
      imageUrl: c.image ?? null,
      priceUsd: num(c.current_price),
      change24h: num(c.price_change_percentage_24h_in_currency),
      marketCapUsd: num(c.market_cap),
      volume24h: num(c.total_volume),
      sparkline: (c.sparkline_in_7d?.price ?? []).filter((x: unknown) => Number.isFinite(x)),
    })),
    attribution: 'Data provided by CoinGecko',
  }
}
